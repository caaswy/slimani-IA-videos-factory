'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { produceFromStoryboard } = require('../src/engines/production-pipeline');

test('production pipeline generates all scenes, narration and a final MP4 in order', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'slimani-pipeline-'));
  const outputPath = path.join(root, 'final.mp4');
  const calls = [];
  const workflow = { '6': { inputs: { text: '' } } };
  try {
    const result = await produceFromStoryboard({
      jobDirectory: path.join(root, 'job'),
      storyboard: [
        { imagePrompt: 'Aerial view of a green valley', durationSeconds: 3 },
        { imagePrompt: 'Close-up of a flowing river', durationSeconds: 4 }
      ],
      narrationText: 'Welcome to this beautiful valley.',
      comfyWorkflow: workflow,
      outputPath,
      voice: 'af_heart',
      imageGenerator: async ({ outputPath: imagePath, prompt }) => {
        calls.push('image:' + prompt);
        await fs.writeFile(imagePath, Buffer.from('generated image'));
      },
      speechGenerator: async ({ outputPath: audioPath, text }) => {
        calls.push('speech:' + text);
        await fs.writeFile(audioPath, Buffer.from('generated audio'));
      },
      renderer: async ({ scenes, audioPath: narration, outputPath: finalPath }) => {
        calls.push('render:' + scenes.length);
        assert.equal(scenes.length, 2);
        await fs.access(narration);
        await fs.writeFile(finalPath, Buffer.from('fake mp4 output'));
        return { size: 14 };
      }
    });
    assert.deepEqual(calls, [
      'image:Aerial view of a green valley',
      'image:Close-up of a flowing river',
      'speech:Welcome to this beautiful valley.',
      'render:2'
    ]);
    assert.equal(result.sceneCount, 2);
    assert.equal(result.fileSize, 14);
    assert.equal(await fs.readFile(outputPath, 'utf8'), 'fake mp4 output');
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('production pipeline rejects invalid storyboard before generating assets', async () => {
  await assert.rejects(produceFromStoryboard({
    jobDirectory: '/tmp/pipeline-invalid',
    storyboard: [{ imagePrompt: '', durationSeconds: 4 }],
    narrationText: 'Hello',
    comfyWorkflow: { '6': { inputs: { text: '' } } },
    outputPath: '/tmp/final.mp4'
  }), /imagePrompt/);
});
