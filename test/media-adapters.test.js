'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { generateImage } = require('../src/engines/comfyui-client');
const { generateSpeech } = require('../src/engines/kokoro-client');

test('ComfyUI adapter submits prompt, polls history and saves returned image', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'comfy-adapter-'));
  const outputPath = path.join(directory, 'scene.png');
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith('/prompt')) {
      const body = JSON.parse(options.body);
      assert.equal(body.prompt['6'].inputs.text, 'A cinematic city at dawn');
      return new Response(JSON.stringify({ prompt_id: 'job-123' }), { status: 200 });
    }
    if (String(url).endsWith('/history/job-123')) {
      return new Response(JSON.stringify({
        'job-123': { outputs: { '9': { images: [{ filename: 'scene.png', subfolder: '', type: 'output' }] } } }
      }), { status: 200 });
    }
    if (String(url).includes('/view?')) {
      return new Response(Buffer.from('fake-png-bytes'), { status: 200 });
    }
    throw new Error('Unexpected ComfyUI URL: ' + url);
  };

  try {
    const result = await generateImage({
      baseUrl: 'http://comfy.test:8188',
      workflow: { '6': { class_type: 'CLIPTextEncode', inputs: { text: 'old prompt' } } },
      positiveNodeId: '6',
      prompt: 'A cinematic city at dawn',
      outputPath,
      pollIntervalMs: 1,
      fetchImpl
    });
    assert.equal(result.promptId, 'job-123');
    assert.equal((await fs.readFile(outputPath)).toString(), 'fake-png-bytes');
    assert.equal(calls.length, 3);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('ComfyUI adapter validates workflow and prompt node before network calls', async () => {
  await assert.rejects(generateImage({
    workflow: { '1': { inputs: {} } },
    positiveNodeId: '1',
    prompt: 'Test',
    outputPath: '/tmp/image.png',
    fetchImpl: async () => { throw new Error('must not call network'); }
  }), /Positive prompt node/);
});

test('Kokoro adapter posts OpenAI-compatible speech request and saves MP3 bytes', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'kokoro-adapter-'));
  const outputPath = path.join(directory, 'voice.mp3');
  let request;
  try {
    const result = await generateSpeech({
      baseUrl: 'http://kokoro.test:7860',
      text: 'Hello, welcome to our video.',
      outputPath,
      voice: 'af_heart',
      fetchImpl: async (url, options) => {
        request = { url: String(url), options };
        return new Response(Buffer.alloc(512, 7), { status: 200 });
      }
    });
    assert.equal(request.url, 'http://kokoro.test:7860/v1/audio/speech');
    const payload = JSON.parse(request.options.body);
    assert.equal(payload.input, 'Hello, welcome to our video.');
    assert.equal(payload.voice, 'af_heart');
    assert.equal(payload.response_format, 'mp3');
    assert.equal(result.format, 'mp3');
    assert.equal((await fs.stat(outputPath)).size, 512);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('Kokoro adapter rejects invalid text and short audio responses', async () => {
  await assert.rejects(generateSpeech({ text: ' ', outputPath: '/tmp/x.mp3' }), /text must contain/);
  await assert.rejects(generateSpeech({
    text: 'Hello',
    outputPath: '/tmp/x.mp3',
    fetchImpl: async () => new Response(Buffer.from('short'), { status: 200 })
  }), /empty or invalid audio/);
});
