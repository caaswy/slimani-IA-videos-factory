#!/usr/bin/env python3
import json, os, subprocess, tempfile, shutil, sys
from datetime import datetime, timezone
from pathlib import Path
import requests

# faster-whisper currently calls av.open(metadata_errors=...), an API removed in PyAV 19.
# Keep the worker compatible by pinning PyAV to the last supported major line before import.
subprocess.run([sys.executable, "-m", "pip", "install", "--disable-pip-version-check", "av<19"], check=True)
from faster_whisper import WhisperModel
from PIL import Image
from transformers import BlipProcessor, BlipForConditionalGeneration
import torch

BASE = os.environ["SUPABASE_URL"].rstrip("/")
KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
HEADERS = {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json", "Prefer": "return=representation"}
MAX_VIDEO_BYTES = 50 * 1024 * 1024
TIMEOUT = 90

def api(method, path, **kwargs):
    response = requests.request(method, BASE + path, headers=HEADERS, timeout=TIMEOUT, **kwargs)
    response.raise_for_status()
    return response

def main():
    jobs = api("GET", "/rest/v1/video_analyses?select=*&status=eq.queued&order=created_at.asc&limit=1").json()
    if not jobs:
        print("ANALYSIS_QUEUE_EMPTY")
        return
    job = jobs[0]
    job_id = job["id"]
    claimed = api("PATCH", f"/rest/v1/video_analyses?id=eq.{job_id}&status=eq.queued",
                  json={"status":"processing","started_at":datetime.now(timezone.utc).isoformat()}).json()
    if len(claimed) != 1:
        raise RuntimeError("ANALYSIS_JOB_CLAIM_FAILED")
    try:
        sources = api("GET", f"/rest/v1/source_videos?select=storage_path,size_bytes,mime_type&id=eq.{job['source_video_id']}&project_id=eq.{job['project_id']}&owner_id=eq.{job['owner_id']}").json()
        if len(sources) != 1:
            raise RuntimeError("ANALYSIS_SOURCE_VIDEO_NOT_FOUND")
        source = sources[0]
        if int(source["size_bytes"]) > MAX_VIDEO_BYTES:
            raise RuntimeError("ANALYSIS_SOURCE_VIDEO_TOO_LARGE")
        storage_path = "/".join(requests.utils.quote(part, safe="") for part in source["storage_path"].split("/"))
        video = api("GET", f"/storage/v1/object/source-videos/{storage_path}")
        if len(video.content) < 128 or len(video.content) > MAX_VIDEO_BYTES:
            raise RuntimeError("ANALYSIS_INVALID_VIDEO_BYTES")
        with tempfile.TemporaryDirectory(prefix="slimani-analysis-") as tmp:
            root = Path(tmp)
            video_path = root / "source-video"
            audio_path = root / "source-audio.wav"
            video_path.write_bytes(video.content)
            probe = subprocess.run(["ffprobe","-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1",str(video_path)],capture_output=True,text=True,timeout=30)
            if probe.returncode != 0:
                raise RuntimeError("ANALYSIS_VIDEO_PROBE_FAILED")
            duration = float(probe.stdout.strip())
            if duration <= 0 or duration > 900:
                raise RuntimeError("ANALYSIS_VIDEO_DURATION_OUT_OF_RANGE")
            audio = subprocess.run(["ffmpeg","-nostdin","-y","-i",str(video_path),"-vn","-ac","1","-ar","16000","-t","900",str(audio_path)],capture_output=True,text=True,timeout=180)
            if audio.returncode != 0 or not audio_path.exists() or audio_path.stat().st_size < 1000:
                raise RuntimeError("ANALYSIS_AUDIO_EXTRACTION_FAILED")

            whisper = WhisperModel("small", device="cpu", compute_type="int8")
            segments, info = whisper.transcribe(
                str(audio_path),
                language="ar",
                beam_size=5,
                vad_filter=True,
            )
            transcript_parts = [segment.text.strip() for segment in segments if segment.text.strip()]
            transcript = " ".join(transcript_parts).strip()
            if len(transcript) < 20:
                raise RuntimeError("ANALYSIS_SPEECH_NOT_DETECTED")

            # Sample the whole video at regular intervals so the storyboard can follow
            # its visual progression instead of relying on only six distant snapshots.
            sample_count = min(18, max(6, int((duration + 9) // 10)))
            timestamps = [
                round(min(duration - 0.2, max(0.2, duration * (i + 0.5) / sample_count)), 2)
                for i in range(sample_count)
            ]
            frames_dir = root / "frames"
            frames_dir.mkdir()
            frame_paths = []
            for i, stamp in enumerate(timestamps):
                frame_path = frames_dir / f"frame-{i}.jpg"
                result = subprocess.run(["ffmpeg","-nostdin","-y","-ss",str(stamp),"-i",str(video_path),"-frames:v","1","-vf","scale='min(768,iw)':-2",str(frame_path)],capture_output=True,timeout=45)
                if result.returncode == 0 and frame_path.exists() and frame_path.stat().st_size > 1000:
                    frame_paths.append((stamp, frame_path))
            if len(frame_paths) < 2:
                raise RuntimeError("ANALYSIS_VIDEO_FRAMES_NOT_EXTRACTED")

            processor = BlipProcessor.from_pretrained("Salesforce/blip-image-captioning-base")
            model = BlipForConditionalGeneration.from_pretrained("Salesforce/blip-image-captioning-base")
            model.eval()
            frame_results = []
            for scene_index, (stamp, frame_path) in enumerate(frame_paths, start=1):
                image = Image.open(frame_path).convert("RGB")
                inputs = processor(images=image, return_tensors="pt")
                with torch.no_grad():
                    output = model.generate(**inputs, max_new_tokens=40)
                caption = processor.decode(output[0], skip_special_tokens=True).strip()
                if caption:
                    frame_results.append({
                        "sceneIndex": scene_index,
                        "timestampSeconds": round(stamp, 1),
                        "caption": caption,
                        "matchingGuidance": "Create a new original shot that preserves this frame's subject, action, setting and visual mood; do not copy the source frame."
                    })
            if len(frame_results) < 2:
                raise RuntimeError("ANALYSIS_VISUAL_CAPTIONS_MISSING")
            visual_summary = " ".join(item["caption"] for item in frame_results)
            payload = {
                "status":"completed",
                "transcript":transcript[:50000],
                "detected_language":getattr(info,"language",None),
                "visual_summary":visual_summary[:12000],
                "frames":frame_results,
                "error_code":None,
                "completed_at":datetime.now(timezone.utc).isoformat()
            }
            api("PATCH", f"/rest/v1/video_analyses?id=eq.{job_id}&status=eq.processing", json=payload)
            print(f"ANALYSIS_COMPLETED id={job_id} scene_reference_frames={len(frame_results)} transcript_chars={len(transcript)}")
    except Exception as error:
        code = str(error) if str(error).isupper() and len(str(error)) <= 100 else "SOURCE_VIDEO_ANALYSIS_FAILED"
        api("PATCH", f"/rest/v1/video_analyses?id=eq.{job_id}&status=eq.processing",
            json={"status":"failed","error_code":code,"completed_at":datetime.now(timezone.utc).isoformat()})
        print(code)
        raise

if __name__ == "__main__":
    main()
