const fileInput = document.getElementById('videoFile');
const fileName = document.getElementById('fileName');
const uploadBtn = document.getElementById('uploadBtn');
const statusEl = document.getElementById('status');
const playerArea = document.getElementById('playerArea');
const downloadLink = document.getElementById('downloadLink');

const MAX_FILE_SIZE = 500 * 1024 * 1024;
const POLL_INTERVAL_MS = 5000;
let activeJobId = null;
let polling = false;

function setDownloadUnavailable() {
  downloadLink.href = '#';
  downloadLink.classList.add('disabled');
  downloadLink.setAttribute('aria-disabled', 'true');
  downloadLink.removeAttribute('download');
}

function updateProductionSteps(status) {
  const steps = [
    document.getElementById('stepAnalysis'),
    document.getElementById('stepScript'),
    document.getElementById('stepScenes'),
    document.getElementById('stepVoice')
  ];
  const completedByStatus = {
    uploaded: 0,
    processing: 2,
    completed: 4,
    failed: 0
  };
  const completed = completedByStatus[status] ?? 0;
  steps.forEach((step, index) => {
    if (!step) return;
    step.classList.toggle('complete', index < completed);
    step.classList.toggle('active', index === Math.min(completed, steps.length - 1) && status !== 'completed');
    const marker = step.querySelector('span');
    if (marker) marker.textContent = index < completed ? '✓' : String(index + 1);
  });
}

function showCompletedVideo(job) {
  const video = document.createElement('video');
  video.controls = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.style.width = '100%';
  video.style.maxHeight = '70vh';

  const source = document.createElement('source');
  source.src = job.resultUrl || '/api/jobs/' + encodeURIComponent(job.id) + '/video';
  source.type = 'video/mp4';
  video.appendChild(source);

  playerArea.replaceChildren(video);

  downloadLink.href = '/api/jobs/' + encodeURIComponent(job.id) + '/download';
  downloadLink.classList.remove('disabled');
  downloadLink.setAttribute('aria-disabled', 'false');
  downloadLink.setAttribute('download', 'slimani-ai-video.mp4');
}

async function analyzeUploadedJob(jobId) {
  statusEl.textContent = 'Upload complete. Extracting video metadata and representative frames…';
  const response = await fetch('/api/jobs/' + encodeURIComponent(jobId) + '/analyze', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({})
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Video analysis failed.');
  const script = data.productionScript;
  if (script) {
    const summary = document.createElement('p');
    summary.textContent = 'AI analysis ready: ' + script.title + '. ' +
      script.storyboard.length + ' original scene prompts and English narration are ready for review.';
    const approval = document.createElement('button');
    approval.id = 'produceBtn';
    approval.className = 'primary';
    approval.type = 'button';
    approval.textContent = 'Approve script and create video';
    approval.addEventListener('click', () => startLocalProduction(jobId));
    playerArea.replaceChildren(summary, approval);
    statusEl.textContent = 'AI analysis and English storyboard completed. Review the plan, then approve production.';
  } else {
    const note = document.createElement('p');
    note.textContent = 'Technical video analysis completed. To understand the content and write the English script, configure Ollama and a compatible vision model on this device.';
    playerArea.replaceChildren(note);
    statusEl.textContent = 'Video metadata and frames extracted; semantic AI script generation is not configured yet.';
    showAnalysisRetry(jobId, 'Technical analysis is complete, but Ollama semantic analysis is not configured. Start Ollama with a compatible vision model, then retry.');
  }
  return data;
}

function showAnalysisRetry(jobId, detail) {
  statusEl.textContent = 'The video is saved. ' +
    (detail || 'AI analysis is not ready.') + ' Retry when the local analysis engine is available.';
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'primary';
  retry.textContent = 'Retry video analysis';
  retry.addEventListener('click', async () => {
    retry.disabled = true;
    retry.textContent = 'Retrying analysis…';
    try {
      const result = await analyzeUploadedJob(jobId);
      if (result.productionScript) await monitorJob(jobId);
    } catch (error) {
      showAnalysisRetry(jobId, error.message || 'unknown error');
    }
  });
  playerArea.replaceChildren(retry);
}

async function startLocalProduction(jobId) {
  const button = document.getElementById('produceBtn');
  if (button) { button.disabled = true; button.textContent = 'Starting production…'; }
  statusEl.textContent = 'Requesting local image, voice and FFmpeg engines…';
  try {
    const response = await fetch('/api/jobs/' + encodeURIComponent(jobId) + '/produce', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({})
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not start production.');
    statusEl.textContent = data.message || 'Production started.';
    await monitorJob(jobId);
  } catch (error) {
    statusEl.textContent = error.message || 'Production could not start.';
    if (button) { button.disabled = false; button.textContent = 'Approve script and create video'; }
  }
}

async function checkLocalEngines() {
  try {
    const response = await fetch('/api/engines/health', { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Engine diagnostics failed.');
    const rows = Object.entries(data.checks || {}).map(([name, result]) => {
      const line = document.createElement('p');
      line.textContent = name.toUpperCase() + ': ' +
        (result.available ? 'AVAILABLE' : 'NOT READY') +
        (result.reason ? ' — ' + result.reason : '') +
        (result.status ? ' (HTTP ' + result.status + ')' : '');
      return line;
    });
    const panel = document.createElement('section');
    const heading = document.createElement('h3');
    heading.textContent = 'Local engine readiness';
    panel.append(heading, ...rows);
    playerArea.append(panel);
  } catch (error) {
    statusEl.textContent = 'Could not check local engines: ' + error.message;
  }
}

async function getJob(jobId) {
  const response = await fetch('/api/jobs/' + encodeURIComponent(jobId), {
    cache: 'no-store'
  });
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || 'Could not check the project status.');
  }

  return data;
}

async function monitorJob(jobId) {
  if (polling) return;
  polling = true;
  activeJobId = jobId;

  try {
    while (activeJobId === jobId) {
      const job = await getJob(jobId);

      updateProductionSteps(job.status);

      if (job.status === 'completed') {
        statusEl.textContent = 'Your video is ready. You can watch it below or download it.';
        showCompletedVideo(job);
        return;
      }

      if (job.status === 'failed') {
        statusEl.textContent = job.message || 'Video production failed.';
        playerArea.textContent = 'The video could not be completed.';
        return;
      }

      if (job.status === 'processing') {
        statusEl.textContent = job.message || 'Your video is being produced. This page will update automatically.';
        playerArea.textContent = 'Video production is in progress. This area will show your finished video when it is ready.';
      } else if (job.status === 'uploaded' && job.productionScript) {
        statusEl.textContent = 'Your English script is ready. Review it and approve production when you are ready.';
        // Preserve the approval button while the job remains in the review state.
      } else if (job.status === 'uploaded' && job.analysis && !job.productionScript) {
        showAnalysisRetry(jobId, job.message || 'Technical analysis is complete, but a vision model is not configured. Start Ollama with a compatible vision model, then retry.');
        return;
      } else if (job.status === 'uploaded' && !job.analysis) {
        showAnalysisRetry(jobId, job.message || 'Analysis has not completed.');
        return;
      }

      await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS));
    }
  } catch (error) {
    statusEl.textContent = (error.message || 'Could not check project status.') +
      ' Your upload is saved; refresh this page and upload status can be checked again using the project ID.';
  } finally {
    polling = false;
  }
}

fileInput.addEventListener('change', () => {
  const file = fileInput.files[0];

  fileName.textContent = file
    ? `${file.name} · ${(file.size / 1024 / 1024).toFixed(1)} MB`
    : 'MP4, MOV or other video formats';

  if (file && file.size > MAX_FILE_SIZE) {
    statusEl.textContent = 'This video is larger than the 500 MB limit.';
  } else {
    statusEl.textContent = file
      ? 'Video selected. Ready to upload.'
      : 'No video uploaded yet.';
  }
});

uploadBtn.addEventListener('click', async () => {
  const file = fileInput.files[0];

  if (!file) {
    statusEl.textContent = 'Please choose a video first.';
    return;
  }

  if (file.size > MAX_FILE_SIZE) {
    statusEl.textContent = 'This video is larger than the 500 MB limit.';
    return;
  }

  if (!file.type || !file.type.startsWith('video/')) {
    statusEl.textContent = 'Please choose a valid video file.';
    return;
  }

  const formData = new FormData();
  formData.append('sourceVideo', file);

  uploadBtn.disabled = true;
  uploadBtn.textContent = 'Uploading…';
  statusEl.textContent = 'Uploading your video securely…';
  activeJobId = null;
  playerArea.textContent = 'Your video has not been processed yet.';
  setDownloadUnavailable();

  try {
    const response = await fetch('/api/jobs', {
      method: 'POST',
      body: formData
    });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Upload failed.');
    }

    statusEl.textContent = 'Upload successful. Checking local engines…';
    await checkLocalEngines();
    statusEl.textContent = 'Upload successful. Starting video analysis…';
    try {
      const analysis = await analyzeUploadedJob(data.id);
      if (analysis.productionScript) await monitorJob(data.id);
    } catch (analysisError) {
      showAnalysisRetry(data.id, analysisError.message || 'unknown error');
    }
  } catch (error) {
    statusEl.textContent = error.message || 'Something went wrong.';
  } finally {
    uploadBtn.disabled = false;
    uploadBtn.textContent = 'Upload video';
  }
});

setDownloadUnavailable();


// Display the server-side engine policy. This is informational only;
// selecting a catalog entry does not invoke an AI provider.
async function loadEngineCatalog() {
  const modeEl = document.getElementById('engineMode');
  const listEl = document.getElementById('engineList');
  if (!modeEl || !listEl) return;

  try {
    const response = await fetch('/api/engines', { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not load engine catalog.');

    modeEl.textContent = 'Current mode: ' + String(data.mode || 'free').toUpperCase() +
      ' · Paid engines: ' + (data.allowPaidEngines ? 'enabled by server configuration' : 'locked');

    const fragment = document.createDocumentFragment();
    (Array.isArray(data.engines) ? data.engines : []).forEach(engine => {
      const item = document.createElement('div');
      item.className = 'engine-item';
      const heading = document.createElement('strong');
      heading.textContent = engine.name;
      const detail = document.createElement('small');
      detail.textContent = (engine.tier === 'paid' ? 'PAID' : 'FREE / OPEN') +
        ' · ' + (engine.enabled ? 'Policy enabled' : 'Locked') +
        ' · ' + (engine.status || 'planned');
      item.append(heading, detail);
      fragment.appendChild(item);
    });
    listEl.replaceChildren(fragment);
  } catch (error) {
    modeEl.textContent = 'Engine catalog unavailable.';
    listEl.textContent = error.message || 'Could not load engine catalog.';
  }
}

loadEngineCatalog();
