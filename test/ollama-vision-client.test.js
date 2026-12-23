'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { analyzeFramesWithOllama } = require('../src/engines/ollama-vision-client');

test('Ollama vision client sends extracted frames and validates script JSON', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'slimani-vision-'));
  const framePath = path.join(root, 'frame.jpg');
  await fs.writeFile(framePath, Buffer.from('fake-jpeg'));
  let sent;
  try {
    const result = await analyzeFramesWithOllama({ frames: [{ path: framePath, timestampSeconds: 2 }], model: 'llava:test', fetchImpl: async (url, options) => {
      sent = JSON.parse(options.body);
      return { ok: true, json: async () => ({ message: { content: JSON.stringify({ summary: 'A river flows through a valley.', scenes: [{ timestampSeconds: 2, visualDescription: 'River and valley', imagePrompt: 'An original cinematic river valley landscape' }], narrationText: 'Discover a beautiful valley.' }) } }) };
    }});
    assert.equal(sent.model, 'llava:test');
    assert.equal(sent.messages[0].images[0], Buffer.from('fake-jpeg').toString('base64'));
    assert.equal(result.scenes.length, 1);
    assert.equal(result.provider, 'ollama-local');
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('Ollama vision client rejects malformed model output', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'slimani-vision-'));
  const framePath = path.join(root, 'frame.jpg');
  await fs.writeFile(framePath, 'image');
  try {
    await assert.rejects(analyzeFramesWithOllama({ frames: [{ path: framePath }], fetchImpl: async () => ({ ok: true, json: async () => ({ message: { content: 'not json' } }) }) }), /invalid JSON/);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
