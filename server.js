const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const crypto = require('crypto');
const { getEnginePolicy } = require('./src/engines/config');

const app = express();
const PORT = process.env.PORT === undefined ? 3000 : Number(process.env.PORT);
const HOST = process.env.HOST || '127.0.0.1';
const MAX_FILE_SIZE = 500 * 1024 * 1024;

// Tests and hosted deployments can isolate persistent files outside the source tree.
const ISOLATED_DATA_DIR = process.env.FACTORY_DATA_DIR
  ? path.resolve(process.env.FACTORY_DATA_DIR)
  : null;
const DATA_DIR = ISOLATED_DATA_DIR || path.join(__dirname, 'data');
const UPLOAD_DIR = ISOLATED_DATA_DIR
  ? path.join(DATA_DIR, 'uploads')
  : path.join(__dirname, 'uploads');
const OUTPUT_DIR = ISOLATED_DATA_DIR
  ? path.join(DATA_DIR, 'outputs')
  : path.join(__dirname, 'outputs');
const JOBS_FILE = path.join(DATA_DIR, 'jobs.json');

for (const dir of [DATA_DIR, UPLOAD_DIR, OUTPUT_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json({ limit: '32kb' }));

// Basic upload rate limit
const uploadAttempts = new Map();

app.use('/api/jobs', (req, res, next) => {
  if (req.method !== 'POST') return next();

  const now = Date.now();
  const key = req.ip || req.socket.remoteAddress || 'unknown';

  const recent = (uploadAttempts.get(key) || [])
    .filter(time => now - time < 15 * 60 * 1000);

  if (recent.length >= 10) {
    return res.status(429).json({
      error: 'Too many uploads. Please try again later.'
    });
  }

  recent.push(now);
  uploadAttempts.set(key, recent);
  next();
});

let jobs = new Map();
let saveQueue = Promise.resolve();

async function loadJobs() {
  try {
    const raw = await fsp.readFile(JOBS_FILE, 'utf8');
    const saved = JSON.parse(raw);

    if (Array.isArray(saved)) {
      jobs = new Map(
        saved
          .filter(job => job && typeof job.id === 'string')
          .map(job => [job.id, job])
      );
    }
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('Could not load saved jobs:', error.message);
    }
  }
}

function saveJobs() {
  const snapshot = JSON.stringify([...jobs.values()], null, 2);

  saveQueue = saveQueue.then(async () => {
    const tempFile = JOBS_FILE + '.' + crypto.randomUUID() + '.tmp';

    await fsp.writeFile(tempFile, snapshot, {
      mode: 0o600
    });

    await fsp.rename(tempFile, JOBS_FILE);
  });

  return saveQueue;
}

async function detectVideo(filePath) {
  const handle = await fsp.open(filePath, 'r');

  try {
    const buffer = Buffer.alloc(16);

    const result = await handle.read(
      buffer,
      0,
      buffer.length,
      0
    );

    const header = buffer.subarray(0, result.bytesRead);

    if (
      header.length >= 12 &&
      header.toString('ascii', 4, 8) === 'ftyp'
    ) {
      return '.mp4';
    }

    if (
      header.length >= 4 &&
      header.subarray(0, 4).equals(
        Buffer.from([0x1a, 0x45, 0xdf, 0xa3])
      )
    ) {
      return '.mkv';
    }

    if (
      header.length >= 12 &&
      header.toString('ascii', 0, 4) === 'RIFF' &&
      header.toString('ascii', 8, 12) === 'AVI '
    ) {
      return '.avi';
    }

    return null;
  } finally {
    await handle.close();
  }
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOAD_DIR);
  },

  filename: (_req, _file, cb) => {
    cb(null, crypto.randomUUID() + '.upload');
  }
});

const upload = multer({
  storage,

  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1,
    fields: 0,
    parts: 1
  },

  fileFilter: (_req, file, cb) => {
    if (!file.mimetype || !file.mimetype.startsWith('video/')) {
      return cb(new Error('Please select a video file.'));
    }

    cb(null, true);
  }
});

app.post(
  '/api/jobs',
  upload.single('sourceVideo'),
  async (req, res, next) => {
    let tempPath = req.file ? req.file.path : null;
    let finalPath = null;

    try {
      if (!req.file) {
        return res.status(400).json({
          error: 'Please choose a video.'
        });
      }

      const extension = await detectVideo(tempPath);

      if (!extension) {
        await fsp.unlink(tempPath).catch(() => {});
        tempPath = null;

        return res.status(415).json({
          error: 'The file does not appear to be a supported video.'
        });
      }

      const id = crypto.randomUUID();
      const filename = id + extension;

      finalPath = path.join(UPLOAD_DIR, filename);

      await fsp.rename(tempPath, finalPath);
      tempPath = null;

      const safeOriginalName = path
        .basename(req.file.originalname || 'video')
        .replace(/[\u0000-\u001f\u007f]/g, '')
        .slice(0, 180) || 'video';

      const job = {
        id,
        status: 'uploaded',
        sourceName: safeOriginalName,
        sourceSize: req.file.size,
        sourceFile: filename,
        message: 'Video uploaded and validated. AI processing is not connected yet.',
        createdAt: new Date().toISOString(),
        resultUrl: null
      };

      jobs.set(id, job);

      try {
        await saveJobs();
      } catch (saveError) {
        jobs.delete(id);
        await fsp.unlink(finalPath).catch(() => {});
        finalPath = null;
        throw saveError;
      }

      res.status(201).json({
        id: job.id,
        status: job.status,
        sourceName: job.sourceName,
        sourceSize: job.sourceSize,
        message: job.message,
        createdAt: job.createdAt,
        resultUrl: null
      });

    } catch (error) {
      if (tempPath) {
        await fsp.unlink(tempPath).catch(() => {});
      }

      if (finalPath) {
        await fsp.unlink(finalPath).catch(() => {});
      }

      next(error);
    }
  }
);


// Extract technical metadata and representative frames from an uploaded source video.
app.post('/api/jobs/:id/analyze', async (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: 'Job not found.' });
  if (job.status !== 'uploaded') return res.status(409).json({ error: 'Only uploaded jobs can be analyzed.' });
  try {
    const { analyzeVideo } = require('./src/engines/video-analyzer');
    const analysisDirectory = path.join(DATA_DIR, 'analysis', job.id);
    const analysis = await analyzeVideo({ inputPath: path.join(UPLOAD_DIR, path.basename(job.sourceFile)), outputDirectory: analysisDirectory, maxFrames: 6 });
    if (process.env.OLLAMA_URL) {
      const { analyzeFramesWithOllama } = require('./src/engines/ollama-vision-client');
      const vision = await analyzeFramesWithOllama({
        frames: analysis.frames.map(frame => ({ ...frame, path: path.join(analysisDirectory, path.basename(frame.file)) })),
        model: process.env.OLLAMA_VISION_MODEL || 'moondream',
        baseUrl: process.env.OLLAMA_URL
      });
      analysis.semanticAnalysis = 'completed';
      analysis.ai = vision;
    }
    job.analysis = analysis;
    if (analysis.semanticAnalysis === 'completed' && analysis.ai) {
      const { buildProductionScript } = require('./src/engines/script-builder');
      job.productionScript = buildProductionScript(analysis.ai);
    }
    job.message = job.productionScript
      ? 'Video analysis and English storyboard are ready for review.'
      : 'Technical analysis completed. Configure a local vision model to create the English script.';
    job.updatedAt = new Date().toISOString();
    await saveJobs();
    res.json({ id: job.id, analysis, productionScript: job.productionScript || null });
  } catch (error) {
    res.status(503).json({ error: 'Video analysis unavailable: ' + (error.message || 'unknown error') });
  }
});

app.get('/api/jobs/:id', (req, res) => {
  const job = jobs.get(req.params.id);

  if (!job) {
    return res.status(404).json({
      error: 'Job not found.'
    });
  }

  res.json({
    id: job.id,
    status: job.status,
    sourceName: job.sourceName,
    sourceSize: job.sourceSize,
    message: job.message,
    createdAt: job.createdAt,
    resultUrl: job.resultUrl,
    analysis: job.analysis || null,
    productionScript: job.productionScript || null
  });
});

// Start the local free-engine production pipeline for an uploaded job.
// Requires a trusted caller token and a server-side ComfyUI workflow JSON file.
app.post('/api/jobs/:id/produce', async (req, res) => {
  const configuredToken = process.env.FACTORY_WORKER_TOKEN;
  const suppliedToken = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const expected = Buffer.from(configuredToken || '');
  const supplied = Buffer.from(suppliedToken || '');
  const validWorkerToken = Boolean(configuredToken && suppliedToken &&
    expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied));
  const remoteAddress = String(req.ip || req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  const isLoopback = remoteAddress === '127.0.0.1' || remoteAddress === '::1';
  let sameOriginLocal = false;
  const origin = req.get('origin');
  if (origin) {
    try {
      const originUrl = new URL(origin);
      sameOriginLocal = ['127.0.0.1', 'localhost', '[::1]'].includes(originUrl.hostname) &&
        originUrl.host === req.get('host');
    } catch { /* malformed Origin is not trusted */ }
  }
  const trustedLocalApproval = isLoopback && sameOriginLocal;
  if (!validWorkerToken && !trustedLocalApproval) {
    return res.status(401).json({ error: 'Production requires a worker token or same-origin local desktop approval.' });
  }

  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: 'Job not found.' });
  if (job.status !== 'uploaded') {
    return res.status(409).json({ error: 'Only uploaded jobs can start production.' });
  }

  const approvedScript = trustedLocalApproval ? job.productionScript : null;
  const requestBody = req.body || {};
  const storyboard = approvedScript ? approvedScript.storyboard : requestBody.storyboard;
  const narrationText = approvedScript ? approvedScript.narrationText : requestBody.narrationText;
  const voice = requestBody.voice;
  if (!Array.isArray(storyboard) || storyboard.length < 1 || storyboard.length > 12 ||
      typeof narrationText !== 'string' || !narrationText.trim()) {
    return res.status(400).json({ error: 'An approved AI storyboard and English narration are required.' });
  }

  const workflowPath = process.env.COMFYUI_WORKFLOW_FILE;
  if (!workflowPath) {
    return res.status(503).json({ error: 'ComfyUI is not configured. Set COMFYUI_WORKFLOW_FILE on the server.' });
  }

  let workflow;
  try {
    workflow = JSON.parse(await fsp.readFile(path.resolve(workflowPath), 'utf8'));
  } catch (error) {
    return res.status(503).json({ error: 'Could not load the ComfyUI workflow: ' + error.message });
  }

  job.status = 'processing';
  job.message = 'Generating original scenes, English narration and final MP4.';
  job.updatedAt = new Date().toISOString();
  await saveJobs();
  res.status(202).json({ id: job.id, status: job.status, message: job.message });

  setImmediate(async () => {
    try {
      const { produceFromStoryboard } = require('./src/engines/production-pipeline');
      const outputPath = path.join(OUTPUT_DIR, job.id + '.mp4');
      const result = await produceFromStoryboard({
        jobDirectory: path.join(DATA_DIR, 'work', job.id),
        storyboard,
        narrationText,
        comfyWorkflow: workflow,
        outputPath,
        ...(typeof voice === 'string' && voice ? { voice } : {})
      });
      job.status = 'completed';
      job.resultFile = path.basename(result.outputPath);
      job.resultUrl = '/api/jobs/' + job.id + '/video';
      job.message = 'Video production completed.';
      job.updatedAt = new Date().toISOString();
      await saveJobs();
    } catch (error) {
      job.status = 'failed';
      job.message = (error.message || 'Video production failed.').slice(0, 500);
      job.updatedAt = new Date().toISOString();
      await saveJobs().catch(saveError => console.error('Could not save failed job:', saveError.message));
      console.error('Production failed for job ' + job.id + ':', error.message);
    }
  });
});

// Secure callback for the external video worker.
// Set FACTORY_WORKER_TOKEN in the hosting environment before using this route.
app.post('/api/jobs/:id/worker-update', async (req, res, next) => {
  try {
    const configuredToken = process.env.FACTORY_WORKER_TOKEN;
    const suppliedToken = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');

    if (!configuredToken || !suppliedToken) {
      return res.status(401).json({ error: 'Worker authentication required.' });
    }

    const expected = Buffer.from(configuredToken);
    const supplied = Buffer.from(suppliedToken);

    if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) {
      return res.status(401).json({ error: 'Invalid worker token.' });
    }

    const job = jobs.get(req.params.id);
    if (!job) {
      return res.status(404).json({ error: 'Job not found.' });
    }

    const { status, message } = req.body || {};
    if (!['processing', 'completed', 'failed'].includes(status)) {
      return res.status(400).json({ error: 'Invalid job status.' });
    }

    if (status === 'completed') {
      const filename = job.id + '.mp4';
      const outputPath = path.resolve(OUTPUT_DIR, filename);
      await fsp.access(outputPath);
      job.resultFile = filename;
      job.resultUrl = '/api/jobs/' + job.id + '/video';
    }

    job.status = status;
    job.message = typeof message === 'string'
      ? message.slice(0, 500)
      : status === 'completed'
        ? 'Video production completed.'
        : status === 'failed'
          ? 'Video production failed.'
          : 'Video production is in progress.';
    job.updatedAt = new Date().toISOString();

    await saveJobs();

    res.json({
      id: job.id,
      status: job.status,
      message: job.message,
      resultUrl: job.resultUrl
    });
  } catch (error) {
    if (error.code === 'ENOENT') {
      return res.status(409).json({ error: 'The completed MP4 output is missing.' });
    }
    next(error);
  }
});

// Watch the completed video
app.get('/api/jobs/:id/video', async (req, res) => {
  const job = jobs.get(req.params.id);

  if (!job || job.status !== 'completed' || !job.resultFile) {
    return res.status(404).json({
      error: 'Finished video is not available yet.'
    });
  }

  const filename = path.basename(job.resultFile);
  const videoPath = path.resolve(OUTPUT_DIR, filename);

  if (!videoPath.startsWith(OUTPUT_DIR + path.sep)) {
    return res.status(400).json({
      error: 'Invalid video path.'
    });
  }

  try {
    await fsp.access(videoPath);
    res.type('mp4');
    res.sendFile(videoPath);
  } catch {
    res.status(404).json({
      error: 'Finished video file not found.'
    });
  }
});

// Download the completed video
app.get('/api/jobs/:id/download', async (req, res) => {
  const job = jobs.get(req.params.id);

  if (!job || job.status !== 'completed' || !job.resultFile) {
    return res.status(404).json({
      error: 'Finished video is not available yet.'
    });
  }

  const filename = path.basename(job.resultFile);
  const videoPath = path.resolve(OUTPUT_DIR, filename);

  if (!videoPath.startsWith(OUTPUT_DIR + path.sep)) {
    return res.status(400).json({
      error: 'Invalid video path.'
    });
  }

  try {
    await fsp.access(videoPath);

    res.download(videoPath, 'slimani-ai-video.mp4');
  } catch {
    res.status(404).json({
      error: 'Finished video file not found.'
    });
  }
});
app.get('/api/engines/health', async (_req, res) => {
  const checks = {};
  const { checkFfmpeg, checkFfprobe } = require('./src/engines/ffmpeg-renderer');
  checks.ffmpeg = await checkFfmpeg();
  checks.ffprobe = await checkFfprobe();
  const ollamaBaseUrl = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  const probes = [
    ['ollama', ollamaBaseUrl + '/api/tags'],
    ['comfyui', process.env.COMFYUI_URL || 'http://127.0.0.1:8188/system_stats'],
    ['kokoro', process.env.KOKORO_URL || 'http://127.0.0.1:7860/health']
  ];
  for (const [name, url] of probes) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2500) });
      checks[name] = { available: response.ok, status: response.status, endpoint: new URL(url).origin };
    } catch (error) {
      checks[name] = { available: false, reason: error.name === 'TimeoutError' ? 'Connection timed out' : 'Service unavailable', endpoint: new URL(url).origin };
    }
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json({ mode: 'free', checks });
});

app.get('/api/engines', (_req, res) => {
  const policy = getEnginePolicy();
  res.setHeader('Cache-Control', 'no-store');
  res.json({ mode: policy.mode, allowPaidEngines: policy.allowPaidEngines, engines: policy.engines });
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    app: 'Slimani IA Videos Factory'
  });
});

app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;

    return res.status(status).json({
      error: err.code === 'LIMIT_FILE_SIZE'
        ? 'Video is larger than the 500 MB limit.'
        : 'Upload request is invalid.'
    });
  }

  console.error('Request failed:', err.message);

  res.status(400).json({
    error: err.message || 'Upload failed.'
  });
});

loadJobs()
  .then(() => {
    const server = app.listen(PORT, HOST, () => {
      console.log('Slimani IA Videos Factory running on port ' + server.address().port);
    });
  })
  .catch(error => {
    console.error('Startup failed:', error);
    process.exit(1);
  });
