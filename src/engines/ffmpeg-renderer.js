'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');

function positiveNumber(value, name) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new TypeError(name + ' must be a positive number.');
  }
  return value;
}

function runProcess(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(command, args, {
        stdio: ['ignore', 'ignore', 'pipe'],
        windowsHide: true,
        ...options
      });
    } catch (error) {
      reject(error);
      return;
    }

    let stderr = '';
    child.stderr?.on('data', chunk => {
      stderr = (stderr + chunk.toString()).slice(-12000);
    });
    child.once('error', reject);
    child.once('close', code => {
      if (code === 0) return resolve();
      reject(new Error('FFmpeg exited with code ' + code + (stderr ? ': ' + stderr : '')));
    });
  });
}

async function checkFfmpeg(ffmpegPath = process.env.FFMPEG_PATH || 'ffmpeg') {
  try {
    await runProcess(ffmpegPath, ['-version']);
    return { available: true, executable: ffmpegPath };
  } catch (error) {
    return {
      available: false,
      executable: ffmpegPath,
      reason: error.code === 'ENOENT'
        ? 'FFmpeg executable was not found. Install FFmpeg or set FFMPEG_PATH.'
        : error.message
    };
  }
}

/**
 * Combines newly generated still-image scenes and a narration track into MP4.
 * This renderer does not generate images or speech; those are separate providers.
 */
async function renderVideo({
  scenes,
  audioPath,
  outputPath,
  ffmpegPath = process.env.FFMPEG_PATH || 'ffmpeg',
  width = 1280,
  height = 720,
  fps = 30
} = {}) {
  if (!Array.isArray(scenes) || scenes.length < 1 || scenes.length > 30) {
    throw new TypeError('scenes must contain between 1 and 30 scene objects.');
  }
  if (typeof audioPath !== 'string' || !audioPath.trim()) {
    throw new TypeError('audioPath is required.');
  }
  if (typeof outputPath !== 'string' || !outputPath.trim()) {
    throw new TypeError('outputPath is required.');
  }

  positiveNumber(width, 'width');
  positiveNumber(height, 'height');
  positiveNumber(fps, 'fps');

  for (const [index, scene] of scenes.entries()) {
    if (!scene || typeof scene.imagePath !== 'string' || !scene.imagePath.trim()) {
      throw new TypeError('Scene ' + index + ' must have an imagePath.');
    }
    positiveNumber(scene.durationSeconds, 'Scene ' + index + ' durationSeconds');
    await fs.access(scene.imagePath);
  }
  await fs.access(audioPath);

  const destination = path.resolve(outputPath);
  await fs.mkdir(path.dirname(destination), { recursive: true });

  const args = [];
  for (const scene of scenes) {
    args.push('-loop', '1', '-framerate', String(fps), '-t',
      String(scene.durationSeconds), '-i', path.resolve(scene.imagePath));
  }
  args.push('-i', path.resolve(audioPath));

  const filters = scenes.map((_, index) =>
    '[' + index + ':v]scale=' + width + ':' + height +
    ':force_original_aspect_ratio=increase,crop=' + width + ':' + height +
    ',fps=' + fps + ',format=yuv420p,setpts=PTS-STARTPTS[v' + index + ']'
  );
  const joined = scenes.map((_, index) => '[v' + index + ']').join('');
  filters.push(joined + 'concat=n=' + scenes.length + ':v=1:a=0[vout]');
  filters.push('[' + scenes.length + ':a]aresample=48000,asetpts=PTS-STARTPTS[aout]');

  args.push(
    '-filter_complex', filters.join(';'),
    '-map', '[vout]',
    '-map', '[aout]',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '23',
    '-c:a', 'aac',
    '-b:a', '128k',
    '-shortest',
    '-movflags', '+faststart',
    '-y',
    destination
  );

  await runProcess(ffmpegPath, args);
  const result = await fs.stat(destination);
  if (!result.isFile() || result.size === 0) {
    throw new Error('FFmpeg did not create a valid output file.');
  }

  return {
    outputPath: destination,
    size: result.size,
    sceneCount: scenes.length,
    width,
    height,
    fps
  };
}

module.exports = { checkFfmpeg, renderVideo };
