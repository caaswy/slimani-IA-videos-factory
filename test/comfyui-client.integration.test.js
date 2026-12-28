'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { generateImage } = require('../src/engines/comfyui-client');

async function withServer(handler, run) {
  const server = http.createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  try { await run('http://127.0.0.1:' + address.port); }
  finally { await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
}

test('ComfyUI client submits prompt, polls history and saves generated image bytes', async () => {
  let submittedWorkflow;
  let historyCalls = 0;
  const imageBytes = Buffer.from('fake-png-image-bytes');
  await withServer((req, res) => {
    if (req.method === 'POST' && req.url === '/prompt') {
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', () => {
        submittedWorkflow = JSON.parse(body).prompt;
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ prompt_id: 'prompt-123' }));
      });
      return;
    }
    if (req.url === '/history/prompt-123') {
      historyCalls += 1;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(historyCalls < 2 ? {} : {
        'prompt-123': { outputs: { '9': { images: [{ filename: 'scene.png', subfolder: '', type: 'output' }] } } }
      }));
      return;
    }
    if (req.url.startsWith('/view?')) {
      res.writeHead(200, { 'content-type': 'image/png' });
      res.end(imageBytes);
      return;
    }
    res.writeHead(404); res.end();
  }, async baseUrl => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'slimani-comfy-test-'));
    try {
      const outputPath = path.join(root, 'scene.png');
      const result = await generateImage({
        baseUrl,
        workflow: { '6': { class_type: 'CLIPTextEncode', inputs: { text: '' } } },
        positiveNodeId: '6',
        prompt: 'A newly generated cinematic landscape',
        outputPath,
        timeoutMs: 3000,
        pollIntervalMs: 5
      });
      assert.equal(submittedWorkflow['6'].inputs.text, 'A newly generated cinematic landscape');
      assert.ok(historyCalls >= 2);
      assert.equal(result.size, imageBytes.length);
      assert.deepEqual(await fs.readFile(outputPath), imageBytes);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});
