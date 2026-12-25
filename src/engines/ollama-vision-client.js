'use strict';

const fs = require('node:fs/promises');

async function analyzeFramesWithOllama({ frames, model = process.env.OLLAMA_VISION_MODEL || 'moondream', baseUrl = process.env.OLLAMA_URL || 'http://127.0.0.1:11434', fetchImpl = fetch } = {}) {
  if (!Array.isArray(frames) || frames.length < 1 || frames.length > 12) throw new TypeError('frames must contain 1–12 extracted frames.');
  const images = [];
  for (const frame of frames) images.push((await fs.readFile(frame.path)).toString('base64'));
  const prompt = 'Analyze these representative frames from one source video in timestamp order. Do not invent facts that are not visible. Return ONLY valid JSON with keys: title (short), summary (2-4 sentences), topics (array of up to 6 strings), scenes (array with one item per image, each containing timestampSeconds, visualDescription, imagePrompt for a NEW original scene that does not copy the source frame), narrationText (engaging English voiceover, factual and suitable for a short video), and uncertainty (array of caveats). The final video must use newly generated visuals, not these source frames. Keep narration concise and do not add claims unsupported by the frames.';
  const response = await fetchImpl(new URL('/api/chat', baseUrl), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model, stream: false, format: 'json', messages: [{ role: 'user', content: prompt, images }] }),
    signal: AbortSignal.timeout(180000)
  });
  if (!response.ok) throw new Error('Ollama request failed with HTTP ' + response.status + '.');
  const payload = await response.json();
  const raw = payload && payload.message && payload.message.content;
  if (typeof raw !== 'string' || !raw.trim()) throw new Error('Ollama returned an empty analysis.');
  let result;
  try { result = JSON.parse(raw); } catch { throw new Error('Ollama returned invalid JSON.'); }
  if (typeof result.summary !== 'string' || !Array.isArray(result.scenes) || typeof result.narrationText !== 'string') throw new Error('Ollama response is missing required script fields.');
  return { ...result, model, provider: 'ollama-local' };
}

module.exports = { analyzeFramesWithOllama };
