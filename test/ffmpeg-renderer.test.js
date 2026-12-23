'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs/promises');
const { checkFfmpeg, renderVideo } = require('../src/engines/ffmpeg-renderer');

test('FFmpeg availability check returns a safe unavailable result for a missing executable', async () => {
  const result = await checkFfmpeg(path.join(os.tmpdir(), 'slimani-no-such-ffmpeg'));
  assert.equal(result.available, false);
  assert.match(result.reason, /not found/i);
});

test('renderer rejects missing scenes and audio before starting FFmpeg', async () => {
  await assert.rejects(
    renderVideo({ scenes: [], audioPath: '/missing/audio.wav', outputPath: '/tmp/out.mp4' }),
    /between 1 and 30/
  );
  await assert.rejects(
    renderVideo({
      scenes: [{ imagePath: '/missing/scene.png', durationSeconds: 2 }],
      audioPath: '/missing/audio.wav',
      outputPath: '/tmp/out.mp4'
    }),
    /ENOENT/
  );
});

test('renderer validates scene duration and output configuration', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'slimani-render-test-'));
  const imagePath = path.join(directory, 'scene.png');
  const audioPath = path.join(directory, 'voice.wav');
  try {
    await fs.writeFile(imagePath, 'placeholder image');
    await fs.writeFile(audioPath, 'placeholder audio');
    await assert.rejects(
      renderVideo({
        scenes: [{ imagePath, durationSeconds: 0 }],
        audioPath,
        outputPath: path.join(directory, 'out.mp4')
      }),
      /durationSeconds must be a positive number/
    );
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});
