'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

function endpoint(baseUrl, route) {
  return new URL(route, baseUrl.endsWith('/') ? baseUrl : baseUrl + '/');
}

async function generateImage({
  baseUrl = process.env.COMFYUI_URL || 'http://127.0.0.1:8188',
  workflow,
  prompt,
  outputPath,
  positiveNodeId = process.env.COMFYUI_POSITIVE_NODE_ID,
  seedNodeId = process.env.COMFYUI_SEED_NODE_ID,
  timeoutMs = 180000,
  pollIntervalMs = 1000,
  fetchImpl = fetch
} = {}) {
  if (!workflow || typeof workflow !== 'object' || Array.isArray(workflow)) {
    throw new TypeError('A ComfyUI API workflow object is required.');
  }
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 4000) {
    throw new TypeError('prompt must contain 1 to 4000 characters.');
  }
  if (typeof outputPath !== 'string' || !outputPath.trim()) {
    throw new TypeError('outputPath is required.');
  }
  if (!positiveNodeId) {
    throw new TypeError('COMFYUI_POSITIVE_NODE_ID must identify the positive CLIPTextEncode node.');
  }

  const graph = structuredClone(workflow);
  const positive = graph[positiveNodeId];
  if (!positive?.inputs || !Object.hasOwn(positive.inputs, 'text')) {
    throw new Error('Positive prompt node was not found in the workflow.');
  }
  positive.inputs.text = prompt;

  if (seedNodeId && graph[seedNodeId]?.inputs) {
    const seedInput = Object.hasOwn(graph[seedNodeId].inputs, 'noise_seed')
      ? 'noise_seed'
      : Object.hasOwn(graph[seedNodeId].inputs, 'seed') ? 'seed' : null;
    if (seedInput) graph[seedNodeId].inputs[seedInput] = Math.floor(Math.random() * 2147483647);
  }

  const submit = await fetchImpl(endpoint(baseUrl, '/prompt'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt: graph })
  });
  if (!submit.ok) throw new Error('ComfyUI prompt submission failed: HTTP ' + submit.status);
  const submitted = await submit.json();
  if (!submitted.prompt_id) throw new Error('ComfyUI did not return a prompt_id.');

  const deadline = Date.now() + timeoutMs;
  let history;
  while (Date.now() < deadline) {
    const response = await fetchImpl(endpoint(baseUrl, '/history/' + encodeURIComponent(submitted.prompt_id)));
    if (response.ok) {
      const data = await response.json();
      history = data[submitted.prompt_id];
      const outputs = history?.outputs;
      if (outputs) {
        const images = Object.values(outputs).flatMap(output => output.images || []);
        if (images.length) {
          const selected = images[0];
          const imageResponse = await fetchImpl(endpoint(baseUrl,
            '/view?filename=' + encodeURIComponent(selected.filename) +
            '&subfolder=' + encodeURIComponent(selected.subfolder || '') +
            '&type=' + encodeURIComponent(selected.type || 'output')));
          if (!imageResponse.ok) throw new Error('ComfyUI image download failed: HTTP ' + imageResponse.status);
          const bytes = Buffer.from(await imageResponse.arrayBuffer());
          if (!bytes.length) throw new Error('ComfyUI returned an empty image.');
          const destination = path.resolve(outputPath);
          await fs.mkdir(path.dirname(destination), { recursive: true });
          await fs.writeFile(destination, bytes);
          return { outputPath: destination, size: bytes.length, promptId: submitted.prompt_id };
        }
      }
      if (history?.status?.status_str === 'error') {
        throw new Error('ComfyUI reported an image generation error.');
      }
    }
    await new Promise(resolve => setTimeout(resolve, pollIntervalMs));
  }
  throw new Error('ComfyUI image generation timed out.');
}

module.exports = { generateImage };
