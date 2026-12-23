'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

async function generateSpeech({
  baseUrl = process.env.KOKORO_URL || 'http://127.0.0.1:7860',
  text,
  outputPath,
  voice = process.env.KOKORO_VOICE || 'af_heart',
  model = 'kokoro',
  speed = 1,
  apiKey = process.env.KOKORO_API_KEY,
  timeoutMs = 120000,
  fetchImpl = fetch
} = {}) {
  if (typeof text !== 'string' || !text.trim() || text.length > 12000) {
    throw new TypeError('text must contain 1 to 12000 characters.');
  }
  if (typeof outputPath !== 'string' || !outputPath.trim()) {
    throw new TypeError('outputPath is required.');
  }
  if (!Number.isFinite(speed) || speed < 0.25 || speed > 4) {
    throw new TypeError('speed must be between 0.25 and 4.');
  }

  const url = new URL('/v1/audio/speech', baseUrl);
  const headers = { 'content-type': 'application/json' };
  if (apiKey) headers.authorization = 'Bearer ' + apiKey;

  const response = await fetchImpl(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      input: text,
      voice,
      speed,
      response_format: 'mp3'
    }),
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 1000);
    throw new Error('Kokoro speech generation failed: HTTP ' + response.status + (detail ? ' - ' + detail : ''));
  }

  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length < 128) throw new Error('Kokoro returned an empty or invalid audio response.');
  const destination = path.resolve(outputPath);
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(destination, bytes);
  return { outputPath: destination, size: bytes.length, voice, format: 'mp3' };
}

module.exports = { generateSpeech };
