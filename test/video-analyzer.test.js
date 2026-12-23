'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { analyzeVideo } = require('../src/engines/video-analyzer');

test('analyzer extracts metadata and representative frames', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'slimani-analyzer-'));
  const inputPath = path.join(root, 'input.mp4');
  await fs.writeFile(inputPath, 'placeholder');
  const calls = [];
  try {
    const result = await analyzeVideo({ inputPath, outputDirectory: path.join(root, 'frames'), maxFrames: 3, runner: async (command, args) => {
      calls.push(command);
      if (command === 'ffprobe') return { stdout: JSON.stringify({ format: { duration: '60', format_name: 'mov,mp4' }, streams: [{ codec_type: 'video', codec_name: 'h264', width: 1280, height: 720, avg_frame_rate: '30/1' }, { codec_type: 'audio', codec_name: 'aac' }] }) };
      await fs.writeFile(args[args.length - 1], 'jpeg');
      return { stdout: '' };
    }});
    assert.equal(result.durationSeconds, 60);
    assert.equal(result.video.width, 1280);
    assert.equal(result.hasAudio, true);
    assert.equal(result.frames.length, 2);
    assert.deepEqual(calls, ['ffprobe', 'ffmpeg', 'ffmpeg']);
    assert.equal(result.semanticAnalysis, 'not-configured');
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('analyzer rejects media without a video stream', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'slimani-analyzer-'));
  const inputPath = path.join(root, 'input.mp4');
  await fs.writeFile(inputPath, 'placeholder');
  try {
    await assert.rejects(analyzeVideo({ inputPath, outputDirectory: path.join(root, 'frames'), runner: async () => ({ stdout: JSON.stringify({ format: { duration: '3' }, streams: [] }) }) }), /No video stream/);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
