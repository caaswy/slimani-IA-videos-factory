'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs/promises');
const { spawnSync } = require('node:child_process');
const { checkFfmpeg, checkFfprobe, fitSceneDurations, renderVideo } = require('../src/engines/ffmpeg-renderer');

function makeSilentWav(seconds = 2, sampleRate = 8000) {
  const samples = seconds * sampleRate;
  const dataSize = samples * 2;
  const wav = Buffer.alloc(44 + dataSize);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + dataSize, 4);
  wav.write('WAVE', 8);
  wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(dataSize, 40);
  return wav;
}

test('scene timing extends the final original scene to cover longer narration', () => {
  const scenes = [
    { imagePath: 'one.png', durationSeconds: 3 },
    { imagePath: 'two.png', durationSeconds: 4 }
  ];
  const aligned = fitSceneDurations(scenes, 12);
  assert.deepEqual(aligned.map(scene => scene.durationSeconds), [3, 9]);
  assert.deepEqual(scenes.map(scene => scene.durationSeconds), [3, 4]);
});

test('scene timing never shortens a storyboard when narration is shorter', () => {
  const aligned = fitSceneDurations([
    { imagePath: 'one.png', durationSeconds: 3 },
    { imagePath: 'two.png', durationSeconds: 4 }
  ], 5);
  assert.deepEqual(aligned.map(scene => scene.durationSeconds), [3, 4]);
});

test('FFmpeg availability check returns a safe unavailable result for a missing executable', async () => {
  const result = await checkFfmpeg(path.join(os.tmpdir(), 'slimani-no-such-ffmpeg'));
  assert.equal(result.available, false);
  assert.match(result.reason, /not found/i);
});

test('FFprobe availability check returns a safe unavailable result for a missing executable', async () => {
  const result = await checkFfprobe(path.join(os.tmpdir(), 'slimani-no-such-ffprobe'));
  assert.equal(result.available, false);
  assert.match(result.reason, /FFprobe executable was not found/i);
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

test('FFmpeg renders a real MP4 from a generated image and silent narration track', async t => {
  const availability = await checkFfmpeg();
  if (!availability.available) {
    t.skip('FFmpeg is not installed in this environment.');
    return;
  }

  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'slimani-real-render-'));
  const imagePath = path.join(directory, 'scene.png');
  const audioPath = path.join(directory, 'voice.wav');
  const outputPath = path.join(directory, 'rendered.mp4');

  // A valid 1x1 PNG test fixture; production images will come from the image adapter.
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=',
    'base64'
  );

  try {
    await fs.writeFile(imagePath, png);
    await fs.writeFile(audioPath, makeSilentWav(2));

    const result = await renderVideo({
      scenes: [{ imagePath, durationSeconds: 2 }],
      audioPath,
      outputPath,
      width: 320,
      height: 180,
      fps: 12
    });

    assert.equal(result.sceneCount, 1);
    assert.ok(result.size > 1000);
    assert.equal(path.resolve(result.outputPath), outputPath);

    const probe = spawnSync('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=format_name,duration',
      '-of', 'default=noprint_wrappers=1',
      outputPath
    ], { encoding: 'utf8' });

    assert.equal(probe.status, 0, probe.stderr);
    assert.match(probe.stdout, /format_name=.*mp4/);
    assert.match(probe.stdout, /duration=/);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});
