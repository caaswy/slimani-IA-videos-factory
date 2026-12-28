'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { produceFromStoryboard } = require('../src/engines/production-pipeline');

test('production pipeline generates every new scene, narration, then renders MP4', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'slimani-pipeline-'));
  const calls = [];
  const outputPath = path.join(root, 'output', 'final.mp4');
  try {
    const result = await produceFromStoryboard({
      jobDirectory: path.join(root, 'job'),
      storyboard: [
        { imagePrompt: 'A newly generated cinematic mountain landscape', durationSeconds: 4 },
        { imagePrompt: 'A newly generated close-up of a river', durationSeconds: 5 }
      ],
      narrationText: 'Discover the beauty of this landscape.',
      comfyWorkflow: { '1': { class_type: 'CLIPTextEncode', inputs: { text: '' } } },
      outputPath,
      imageGenerator: async ({ prompt, outputPath: imagePath }) => {
        calls.push(['image', prompt]);
        await fs.mkdir(path.dirname(imagePath), { recursive: true });
        await fs.writeFile(imagePath, Buffer.from('generated-image'));
      },
      speechGenerator: async ({ text, outputPath: audioPath }) => {
        calls.push(['speech', text]);
        await fs.writeFile(audioPath, Buffer.from('generated-audio'));
      },
      renderer: async ({ scenes, audioPath, outputPath: finalPath }) => {
        calls.push(['render', scenes.length]);
        assert.equal(scenes.length, 2);
        await fs.access(audioPath);
        await fs.mkdir(path.dirname(finalPath), { recursive: true });
        await fs.writeFile(finalPath, Buffer.from('mp4-test-output'));
        return { size: 15 };
      }
    });

    assert.deepEqual(calls.map(call => call[0]), ['image', 'image', 'speech', 'render']);
    assert.equal(result.sceneCount, 2);
    assert.equal(result.fileSize, 15);
    assert.equal(result.outputPath, outputPath);
    await fs.access(outputPath);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('production pipeline rejects incomplete storyboard before calling engines', async () => {
  await assert.rejects(() => produceFromStoryboard({
    jobDirectory: '/tmp/slimani-invalid',
    storyboard: [{ imagePrompt: '', durationSeconds: 5 }],
    narrationText: 'Narration',
    comfyWorkflow: { nodes: {} },
    outputPath: '/tmp/slimani-invalid.mp4'
  }), /imagePrompt/);
});
