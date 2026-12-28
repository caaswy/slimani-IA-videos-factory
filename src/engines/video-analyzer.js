'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const run = promisify(execFile);

// Extracts objective media metadata and representative frames. It does not claim semantic AI understanding.
async function analyzeVideo({ inputPath, outputDirectory, runner = run, maxFrames = 6 } = {}) {
  if (typeof inputPath !== 'string' || !inputPath.trim()) throw new TypeError('inputPath is required.');
  if (typeof outputDirectory !== 'string' || !outputDirectory.trim()) throw new TypeError('outputDirectory is required.');
  if (!Number.isInteger(maxFrames) || maxFrames < 1 || maxFrames > 12) throw new RangeError('maxFrames must be 1–12.');
  const source = path.resolve(inputPath);
  const output = path.resolve(outputDirectory);
  await fs.access(source);
  await fs.mkdir(output, { recursive: true });
  const probeResult = await runner('ffprobe', ['-v','error','-show_entries','format=duration,format_name:stream=codec_type,codec_name,width,height,avg_frame_rate','-of','json',source], { maxBuffer: 2097152, timeout: 30000 });
  let probe;
  try { probe = JSON.parse(probeResult.stdout); } catch { throw new Error('ffprobe returned invalid JSON.'); }
  const duration = Number(probe.format && probe.format.duration);
  if (!Number.isFinite(duration) || duration <= 0) throw new Error('Video duration could not be determined.');
  const streams = probe.streams || [];
  const video = streams.find(item => item.codec_type === 'video');
  if (!video) throw new Error('No video stream was found.');
  const frameCount = Math.min(maxFrames, Math.max(1, Math.ceil(duration / 30)));
  const frames = [];
  for (let i = 0; i < frameCount; i += 1) {
    const timestamp = Math.min(Math.max(0, duration - 0.1), duration * ((i + 0.5) / frameCount));
    const filename = 'frame-' + String(i + 1).padStart(2, '0') + '.jpg';
    const framePath = path.join(output, filename);
    await runner('ffmpeg', ['-hide_banner','-loglevel','error','-ss',timestamp.toFixed(3),'-i',source,'-frames:v','1','-q:v','3','-y',framePath], { timeout: 60000, maxBuffer: 1048576 });
    await fs.access(framePath);
    frames.push({ file: filename, timestampSeconds: Number(timestamp.toFixed(2)) });
  }
  return { durationSeconds: Number(duration.toFixed(2)), format: (probe.format && probe.format.format_name) || 'unknown', video: { codec: video.codec_name || 'unknown', width: Number(video.width) || null, height: Number(video.height) || null, frameRate: video.avg_frame_rate || null }, hasAudio: streams.some(item => item.codec_type === 'audio'), frames, semanticAnalysis: 'not-configured', nextStep: 'A local vision-language model and speech-to-text engine are still required for content understanding and script generation.' };
}

module.exports = { analyzeVideo };
