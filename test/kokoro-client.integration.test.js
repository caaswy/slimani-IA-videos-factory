'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { generateSpeech } = require('../src/engines/kokoro-client');

test('Kokoro client sends OpenAI-compatible request and saves returned audio', async () => {
  let requestBody;
  let authorization;
  const audioBytes = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(256, 7)]);
  const server = http.createServer((req, res) => {
    if (req.method !== 'POST' || req.url !== '/v1/audio/speech') {
      res.writeHead(404); res.end(); return;
    }
    authorization = req.headers.authorization;
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      requestBody = JSON.parse(body);
      res.writeHead(200, { 'content-type': 'audio/mpeg' });
      res.end(audioBytes);
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'slimani-kokoro-test-'));
  try {
    const outputPath = path.join(root, 'narration.mp3');
    const result = await generateSpeech({
      baseUrl: 'http://127.0.0.1:' + server.address().port,
      text: 'Welcome to this remarkable story.',
      outputPath,
      voice: 'af_heart',
      apiKey: 'test-only-token'
    });
    assert.equal(requestBody.input, 'Welcome to this remarkable story.');
    assert.equal(requestBody.voice, 'af_heart');
    assert.equal(requestBody.response_format, 'mp3');
    assert.equal(authorization, 'Bearer test-only-token');
    assert.equal(result.size, audioBytes.length);
    assert.deepEqual(await fs.readFile(outputPath), audioBytes);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
