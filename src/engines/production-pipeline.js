'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { generateImage } = require('./comfyui-client');
const { generateSpeech } = require('./kokoro-client');
const { renderVideo } = require('./ffmpeg-renderer');

/**
 * Runs the media-production stage from an already approved English script
 * and storyboard. Source-video understanding and script generation are
 * intentionally separate stages and are not claimed by this module.
 */
async function produceFromStoryboard({
  jobDirectory,
  storyboard,
  narrationText,
  comfyWorkflow,
  outputPath,
  voice,
  imageGenerator = generateImage,
  speechGenerator = generateSpeech,
  renderer = renderVideo
} = {}) {
  if (typeof jobDirectory !== 'string' || !jobDirectory.trim()) {
    throw new TypeError('jobDirectory is required.');
  }
  if (!Array.isArray(storyboard) || storyboard.length < 1 || storyboard.length > 12) {
    throw new TypeError('storyboard must contain between 1 and 12 scenes.');
  }
  if (typeof narrationText !== 'string' || !narrationText.trim()) {
    throw new TypeError('narrationText is required.');
  }
  if (!comfyWorkflow || typeof comfyWorkflow !== 'object') {
    throw new TypeError('comfyWorkflow is required.');
  }
  if (typeof outputPath !== 'string' || !outputPath.trim()) {
    throw new TypeError('outputPath is required.');
  }

  for (const [index, scene] of storyboard.entries()) {
    if (!scene || typeof scene.imagePrompt !== 'string' || !scene.imagePrompt.trim()) {
      throw new TypeError('Scene ' + index + ' needs an imagePrompt.');
    }
    if (!Number.isFinite(scene.durationSeconds) || scene.durationSeconds <= 0 || scene.durationSeconds > 30) {
      throw new TypeError('Scene ' + index + ' durationSeconds must be between 0 and 30.');
    }
  }

  const root = path.resolve(jobDirectory);
  const scenesDirectory = path.join(root, 'scenes');
  await fs.mkdir(scenesDirectory, { recursive: true });

  const generatedScenes = [];
  for (let index = 0; index < storyboard.length; index += 1) {
    const scene = storyboard[index];
    const imagePath = path.join(scenesDirectory, 'scene-' + String(index + 1).padStart(2, '0') + '.png');
    await imageGenerator({
      workflow: comfyWorkflow,
      prompt: scene.imagePrompt,
      outputPath: imagePath
    });
    await fs.access(imagePath);
    generatedScenes.push({
      imagePath,
      durationSeconds: scene.durationSeconds
    });
  }

  const audioPath = path.join(root, 'narration.mp3');
  await speechGenerator({
    text: narrationText,
    outputPath: audioPath,
    ...(voice ? { voice } : {})
  });
  await fs.access(audioPath);

  const rendered = await renderer({
    scenes: generatedScenes,
    audioPath,
    outputPath
  });
  await fs.access(outputPath);

  return {
    outputPath: path.resolve(outputPath),
    sceneCount: generatedScenes.length,
    narrationPath: audioPath,
    fileSize: rendered.size
  };
}

module.exports = { produceFromStoryboard };
