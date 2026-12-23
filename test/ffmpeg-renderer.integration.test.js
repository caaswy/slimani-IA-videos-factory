'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { checkFfmpeg, renderVideo } = require('../src/engines/ffmpeg-renderer');

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-4000); });
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolve() : reject(new Error(stderr || command + ' exit ' + code)));
  });
}

test('real FFmpeg integration creates a playable MP4 from a new image and narration track', async t => {
  const availability = await checkFfmpeg();
  if (!availability.available) {
    t.skip(availability.reason);
    return;
  }

  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'slimani-ffmpeg-integration-'));
  try {
    const imagePath = path.join(root, 'generated-scene.png');
    const audioPath = path.join(root, 'generated-narration.mp3');
    const outputPath = path.join(root, 'final.mp4');

    // A tiny generated fixture image; no source-video frames are used.
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/pZ8AAAAASUVORK5CYII=',
      'base64'
    );
    await fs.writeFile(imagePath, png);
    await run(process.env.FFMPEG_PATH || 'ffmpeg', [
      '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000',
      '-t', '1.2', '-q:a', '9', '-acodec', 'libmp3lame', '-y', audioPath
    ]);

    const rendered = await renderVideo({
      scenes: [{ imagePath, durationSeconds: 1.2 }],
      audioPath,
      outputPath,
      width: 320,
      height: 240,
      fps: 12
    });

    assert.ok(rendered.size > 1000, 'MP4 should contain encoded audio/video data');
    assert.equal(rendered.sceneCount, 1);
    await run(process.env.FFPROBE_PATH || 'ffprobe', [
      '-v', 'error', '-show_entries', 'stream=codec_type,codec_name',
      '-of', 'csv=p=0', outputPath
    ]);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
