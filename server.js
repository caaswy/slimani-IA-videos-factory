const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;

const uploadDir = path.join(__dirname, 'uploads');
const outputDir = path.join(__dirname, 'outputs');

fs.mkdirSync(uploadDir, { recursive: true });
fs.mkdirSync(outputDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${Date.now()}-${crypto.randomUUID()}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith('video/')) {
      return cb(null, true);
    }
    cb(new Error('Please upload a video file.'));
  }
});

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

const jobs = new Map();

app.post('/api/jobs', upload.single('sourceVideo'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Please choose a video.' });
  }

  const job = {
    id: crypto.randomUUID(),
    status: 'uploaded',
    sourceName: req.file.originalname,
    message: 'Video uploaded successfully. AI processing is not connected yet.',
    createdAt: new Date().toISOString(),
    resultUrl: null
  };

  jobs.set(job.id, job);
  res.status(201).json(job);
});

app.get('/api/jobs/:id', (req, res) => {
  const job = jobs.get(req.params.id);

  if (!job) {
    return res.status(404).json({ error: 'Job not found.' });
  }

  res.json(job);
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    app: 'Slimani IA Videos Factory'
  });
});

app.use((err, _req, res, _next) => {
  res.status(400).json({
    error: err.message || 'Upload failed.'
  });
});

app.listen(PORT, () => {
  console.log(`Slimani IA Videos Factory running on port ${PORT}`);
});
