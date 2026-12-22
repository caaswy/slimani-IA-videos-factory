const fileInput = document.getElementById('videoFile');
const fileName = document.getElementById('fileName');
const uploadBtn = document.getElementById('uploadBtn');
const statusEl = document.getElementById('status');
const playerArea = document.getElementById('playerArea');
const downloadLink = document.getElementById('downloadLink');

const MAX_FILE_SIZE = 500 * 1024 * 1024;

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

  playerArea.textContent = 'Your video has not been processed yet.';

  downloadLink.href = '#';
  downloadLink.classList.add('disabled');
  downloadLink.setAttribute('aria-disabled', 'true');

  try {
    const response = await fetch('/api/jobs', {
      method: 'POST',
      body: formData
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Upload failed.');
    }

    statusEl.textContent =
      'Upload successful. Checking your project…';

    const checkResponse = await fetch(
      '/api/jobs/' + encodeURIComponent(data.id)
    );

    const job = await checkResponse.json();

    if (!checkResponse.ok) {
      throw new Error(job.error || 'Could not verify the uploaded project.');
    }

    statusEl.textContent =
      'Video uploaded successfully. Project ID: ' + job.id +
      '. Status: ' + job.status + '.';

    playerArea.textContent =
      'Your source video is saved. AI production is not connected yet, so no finished video is available.';

  } catch (error) {
    statusEl.textContent = error.message || 'Something went wrong.';
  } finally {
    uploadBtn.disabled = false;
    uploadBtn.textContent = 'Upload video';
  }
});
