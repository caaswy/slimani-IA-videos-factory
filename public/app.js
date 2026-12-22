const fileInput = document.getElementById('videoFile');
const fileName = document.getElementById('fileName');
const uploadBtn = document.getElementById('uploadBtn');
const statusEl = document.getElementById('status');
const playerArea = document.getElementById('playerArea');

fileInput.addEventListener('change', () => {
const file = fileInput.files[0];

fileName.textContent = file
? `${file.name} · ${(file.size / 1024 / 1024).toFixed(1)} MB`
: 'MP4, MOV or other video formats';
});

uploadBtn.addEventListener('click', async () => {
const file = fileInput.files[0];

if (!file) {
statusEl.textContent = 'Please choose a video first.';
return;
}

const form = new FormData();
form.append('sourceVideo', file);

uploadBtn.disabled = true;
statusEl.textContent = 'Uploading video…';

try {
const response = await fetch('/api/jobs', {
method: 'POST',
body: form
});

const data = await response.json();

if (!response.ok) {
  throw new Error(data.error || 'Upload failed.');
}

statusEl.textContent =
  `Upload received. Job ID: ${data.id}`;

playerArea.textContent =
  'Upload successful. AI processing is not connected yet.';

} catch (error) {
statusEl.textContent = error.message;
} finally {
uploadBtn.disabled = false;
}
});
