#!/usr/bin/env python3
import json, os, subprocess, tempfile, shutil, sys, traceback
from datetime import datetime, timezone
from pathlib import Path
from uuid import UUID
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
    try:
        response.raise_for_status()
    except requests.HTTPError:
        # Include the Supabase/PostgREST response body so schema and constraint
        # errors are diagnosable from the GitHub Actions log without exposing keys.
        detail = (response.text or "").strip()[:4000]
        print(
            "SUPABASE_API_ERROR "
            + json.dumps({
                "method": method,
                "path": path,
                "status": response.status_code,
                "body": detail
            }, sort_keys=True)
        )
        raise
    return response

def main():
    # Never consume an arbitrary queued item: require the exact project title
    # supplied by the manual test workflow, and refuse ambiguous matches.
    project_title = os.environ.get("ANALYSIS_PROJECT_TITLE", "").strip()
    if not project_title or len(project_title) > 120:
        raise RuntimeError("ANALYSIS_PROJECT_TITLE_REQUIRED")
    encoded_title = requests.utils.quote(project_title, safe="")
    projects = api(
        "GET",
        f"/rest/v1/projects?select=id,title,owner_id&title=eq.{encoded_title}&limit=2"
    ).json()
    if len(projects) != 1:
        raise RuntimeError(
            "ANALYSIS_PROJECT_NOT_FOUND" if not projects else "ANALYSIS_PROJECT_TITLE_AMBIGUOUS"
        )
    project = projects[0]
    project_id = project["id"]
    print(
        "ANALYSIS_TARGET_PROJECT "
        + json.dumps({"title": project_title, "project_id": project_id}, sort_keys=True)
    )

    target_source_video_id = os.environ.get("ANALYSIS_SOURCE_VIDEO_ID", "").strip()
    if target_source_video_id:
        try:
            target_source_video_id = str(UUID(target_source_video_id))
        except ValueError:
            raise RuntimeError("ANALYSIS_SOURCE_VIDEO_ID_INVALID")
        queue_filter = f"&source_video_id=eq.{target_source_video_id}"
    else:
        queue_filter = ""
    queue_path = (
        "/rest/v1/video_analyses?select=*&status=eq.queued"
        f"&project_id=eq.{project_id}{queue_filter}&order=created_at.asc&limit=1"
    )

    jobs = api("GET", queue_path).json()
    if not jobs:
        print("ANALYSIS_QUEUE_EMPTY_FOR_PROJECT")
        return
    job = jobs[0]
    if job.get("project_id") != project_id:
        raise RuntimeError("ANALYSIS_TARGET_PROJECT_MISMATCH")
    if target_source_video_id and job.get("source_video_id") != target_source_video_id:
        raise RuntimeError("ANALYSIS_TARGET_SOURCE_VIDEO_MISMATCH")
    print(
        "ANALYSIS_SELECTED_JOB "
        + json.dumps({
            "analysis_id": job["id"],
            "source_video_id": job["source_video_id"],
            "project_id": job["project_id"]
        }, sort_keys=True)
    )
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
            probe = subprocess.run(
                ["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type,codec_name",
                 "-of", "json", str(video_path)],
                capture_output=True, text=True, timeout=30
            )
            if probe.returncode != 0:
                detail = (probe.stderr or probe.stdout or "no ffprobe diagnostic").strip()[-2000:]
                print("ANALYSIS_FFPROBE_DIAGNOSTIC " + detail)
                raise RuntimeError("ANALYSIS_VIDEO_PROBE_FAILED")
            try:
                probe_data = json.loads(probe.stdout or "{}")
                duration = float(probe_data.get("format", {}).get("duration") or 0)
                stream_types = [item.get("codec_type") for item in probe_data.get("streams", [])]
            except (ValueError, TypeError, json.JSONDecodeError):
                print("ANALYSIS_FFPROBE_DIAGNOSTIC invalid ffprobe JSON")
                raise RuntimeError("ANALYSIS_VIDEO_PROBE_INVALID_OUTPUT")
            print(
                "ANALYSIS_MEDIA_INFO "
                + json.dumps({"duration_seconds": duration, "stream_types": stream_types}, sort_keys=True)
            )
            if duration <= 0 or duration > 900:
                raise RuntimeError("ANALYSIS_VIDEO_DURATION_OUT_OF_RANGE")
            if "audio" not in stream_types:
                raise RuntimeError("ANALYSIS_SOURCE_HAS_NO_AUDIO_STREAM")
            audio = subprocess.run(
                ["ffmpeg", "-nostdin", "-y", "-i", str(video_path), "-map", "0:a:0",
                 "-vn", "-ac", "1", "-ar", "16000", "-t", "900", str(audio_path)],
                capture_output=True, text=True, timeout=180
            )
            if audio.returncode != 0 or not audio_path.exists() or audio_path.stat().st_size < 1000:
                detail = (audio.stderr or audio.stdout or "no ffmpeg diagnostic").strip()[-4000:]
                print("ANALYSIS_FFMPEG_DIAGNOSTIC " + detail)
                raise RuntimeError("ANALYSIS_AUDIO_EXTRACTION_FAILED")

            whisper = WhisperModel("tiny", device="cpu", compute_type="int8")
            whisper_segments, info = whisper.transcribe(str(audio_path), beam_size=1, vad_filter=True)
            whisper_segments = list(whisper_segments)
            transcript_parts = [segment.text.strip() for segment in whisper_segments if segment.text.strip()]
            transcript = " ".join(transcript_parts).strip()
            if len(transcript) < 20:
                raise RuntimeError("ANALYSIS_SPEECH_NOT_DETECTED")

            # Preserve sentence timestamps. Speaker labels are only assigned when
            # optional local pyannote diarization is configured and succeeds.
            dialogue_segments = [
                {
                    "segmentIndex": index,
                    "speakerId": None,
                    "speakerType": "unknown",
                    "reviewRequired": True,
                    "text": segment.text.strip(),
                    "startSeconds": round(float(segment.start), 3),
                    "endSeconds": round(float(segment.end), 3)
                }
                for index, segment in enumerate(whisper_segments, start=1)
                if segment.text.strip() and float(segment.end) > float(segment.start)
            ]
            speakers = []
            diarization_status = "needs_setup"
            hf_token = os.environ.get("HF_TOKEN") or os.environ.get("HUGGINGFACE_TOKEN")
            if hf_token and dialogue_segments:
                try:
                    from pyannote.audio import Pipeline
                    # pyannote.audio 4.1.1 fixes Lightning 2.6+ checkpoint loading
                    # by explicitly handling weights_only=False for its own
                    # trusted model checkpoints. Use the 4.x token API; do not
                    # maintain a fragile, incomplete list of pickle safe globals.
                    diarizer = Pipeline.from_pretrained(
                        "pyannote/speaker-diarization-3.1",
                        token=hf_token
                    )
                    diarization = diarizer(str(audio_path))
                    # pyannote.audio 3.x returns an Annotation directly;
                    # newer releases may wrap it in a diarization result.
                    diarization_tracks = getattr(
                        diarization, "speaker_diarization", diarization
                    )
                    if not hasattr(diarization_tracks, "itertracks"):
                        raise RuntimeError("PYANNOTE_INVALID_DIARIZATION_RESULT")
                    diarization_turns = [
                        (float(turn.start), float(turn.end), str(label))
                        for turn, _, label in diarization_tracks.itertracks(yield_label=True)
                    ]
                    speaker_ids = {}
                    for item in dialogue_segments:
                        midpoint = (item["startSeconds"] + item["endSeconds"]) / 2
                        matches = [
                            (end - start, label)
                            for start, end, label in diarization_turns
                            if start <= midpoint <= end
                        ]
                        if matches:
                            _, raw_label = max(matches)
                            if raw_label not in speaker_ids:
                                speaker_ids[raw_label] = f"speaker-{len(speaker_ids) + 1}"
                            item["speakerId"] = speaker_ids[raw_label]
                    speakers = [
                        {
                            "id": speaker_id,
                            "type": "unknown",
                            "reviewRequired": True
                        }
                        for speaker_id in speaker_ids.values()
                    ]
                    diarization_status = "available" if speakers else "failed"
                    print(
                        "SPEAKER_DIARIZATION_COMPLETED "
                        + json.dumps({
                            "speaker_count": len(speakers),
                            "diarization_turn_count": len(diarization_turns),
                            "assigned_dialogue_segments": sum(
                                1 for item in dialogue_segments if item["speakerId"] is not None
                            )
                        }, sort_keys=True)
                    )
                except Exception as diarization_error:
                    # Do not fail the whole video analysis if optional diarization
                    # is not installed, model access is not approved, or inference fails.
                    print("SPEAKER_DIARIZATION_UNAVAILABLE " + type(diarization_error).__name__ + ": " + str(diarization_error)[:1500])
                    traceback.print_exc()
                    diarization_status = "needs_setup"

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
                "dialogue_segments":dialogue_segments[:2000],
                "speakers":speakers[:100],
                "diarization_status":diarization_status,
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
