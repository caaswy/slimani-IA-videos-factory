const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const net = require('node:net');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

async function getFreePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

test('server health, engine policy, auth, upload and job status', async () => {
  const port = await getFreePort();
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'slimani-factory-'));
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      PORT: String(port),
      ENGINE_MODE: 'free',
      ALLOW_PAID_ENGINES: 'false',
      FACTORY_DATA_DIR: dataDir,
      FACTORY_WORKER_TOKEN: 'smoke-test-secret'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let logs = '';
  child.stdout.on('data', chunk => { logs += chunk.toString(); });
  child.stderr.on('data', chunk => { logs += chunk.toString(); });

  async function requestUntilReady() {
    const deadline = Date.now() + 15000;
    let lastError;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) {
        throw new Error(`Server exited early (code ${child.exitCode}). ${logs}`);
      }
      try {
        const response = await fetch(baseUrl + '/api/health');
        if (response.ok) return response;
      } catch (error) {
        lastError = error;
      }
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    throw new Error(`Server did not become ready. ${lastError || ''} ${logs}`);
  }

  try {
    const healthResponse = await requestUntilReady();
    const health = await healthResponse.json();
    assert.equal(health.ok, true);
    assert.equal(health.app, 'Slimani IA Videos Factory');

    const enginesResponse = await fetch(baseUrl + '/api/engines');
    assert.equal(enginesResponse.status, 200);
    const engines = await enginesResponse.json();
    assert.equal(engines.mode, 'free');
    assert.equal(engines.allowPaidEngines, false);
    assert.ok(engines.engines.length > 0);
    assert.ok(engines.engines.filter(engine => engine.tier === 'paid').every(engine => !engine.enabled));

    const unauthProduce = await fetch(baseUrl + '/api/jobs/not-a-real-job/produce', {\n      method: 'POST',\n      headers: { 'content-type': 'application/json' },\n      body: JSON.stringify({ storyboard: [{ imagePrompt: 'test', durationSeconds: 2 }], narrationText: 'test' })\n    });\n    assert.equal(unauthProduce.status, 401);\n\n    const unauthorized = await fetch(baseUrl + '/api/jobs/not-a-real-job/worker-update', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'processing' })
    });
    assert.equal(unauthorized.status, 401);

    const invalidUpload = new FormData();
    invalidUpload.append('sourceVideo', new Blob(['not a video file'], { type: 'video/mp4' }), 'bad.mp4');
    const invalidResponse = await fetch(baseUrl + '/api/jobs', { method: 'POST', body: invalidUpload });
    assert.equal(invalidResponse.status, 415);

    const mp4Header = Buffer.alloc(16);
    mp4Header.writeUInt32BE(16, 0);
    mp4Header.write('ftyp', 4, 'ascii');
    mp4Header.write('isom', 8, 'ascii');
    const form = new FormData();
    form.append('sourceVideo', new Blob([mp4Header], { type: 'video/mp4' }), 'smoke-test.mp4');

    const uploadResponse = await fetch(baseUrl + '/api/jobs', { method: 'POST', body: form });
    assert.equal(uploadResponse.status, 201);
    const job = await uploadResponse.json();
    assert.ok(job.id);
    assert.equal(job.status, 'uploaded');
    assert.equal(job.resultUrl, null);

    const jobResponse = await fetch(baseUrl + '/api/jobs/' + encodeURIComponent(job.id));
    assert.equal(jobResponse.status, 200);
    const savedJob = await jobResponse.json();
    assert.equal(savedJob.id, job.id);
    assert.equal(savedJob.status, 'uploaded');

    const videoResponse = await fetch(baseUrl + '/api/jobs/' + encodeURIComponent(job.id) + '/video');
    assert.equal(videoResponse.status, 404);

    const downloadResponse = await fetch(baseUrl + '/api/jobs/' + encodeURIComponent(job.id) + '/download');
    assert.equal(downloadResponse.status, 404);

    const uploadFiles = await fs.readdir(path.join(dataDir, 'uploads'));
    assert.equal(uploadFiles.length, 1);
  } finally {
    child.kill('SIGTERM');
    await Promise.race([
      new Promise(resolve => child.once('exit', resolve)),
      new Promise(resolve => setTimeout(resolve, 3000))
    ]);
    if (child.exitCode === null) child.kill('SIGKILL');
    await fs.rm(dataDir, { recursive: true, force: true });
  }
});
