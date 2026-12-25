'use strict';

// Catalog only: these adapters are not connected to production yet.
const engines = [
  { id: 'gemini', name: 'Google Gemini', tasks: ['analysis', 'research', 'script'], tier: 'free-tier', execution: 'cloud-api', requiresSetup: true, status: 'planned' },
  { id: 'huggingface', name: 'Hugging Face models', tasks: ['analysis', 'script', 'image'], tier: 'free-tier', execution: 'cloud-api-or-hosted', requiresSetup: true, status: 'planned' },
  { id: 'ollama-local', name: 'Ollama local vision and script engine', tasks: ['analysis', 'script'], tier: 'free-software', execution: 'self-hosted', requiresSetup: true, status: 'adapter-ready' },
  { id: 'comfyui-local', name: 'ComfyUI image adapter', tasks: ['image'], tier: 'free-software', execution: 'self-hosted-gpu', requiresSetup: true, status: 'adapter-ready' },
  { id: 'kokoro-local', name: 'Kokoro TTS speech adapter', tasks: ['voice'], tier: 'free-software', execution: 'self-hosted', requiresSetup: true, status: 'adapter-ready' },
  { id: 'ffmpeg-local', name: 'FFmpeg local renderer', tasks: ['editing', 'render'], tier: 'free-software', execution: 'server-process', requiresSetup: true, status: 'adapter-ready' },
  { id: 'veo', name: 'Google Veo', tasks: ['video'], tier: 'paid', execution: 'cloud-api', requiresSetup: true, status: 'locked' },
  { id: 'runway', name: 'Runway', tasks: ['video'], tier: 'paid', execution: 'cloud-api', requiresSetup: true, status: 'locked' },
  { id: 'kling', name: 'Kling', tasks: ['video'], tier: 'paid', execution: 'cloud-api', requiresSetup: true, status: 'locked' },
  { id: 'elevenlabs', name: 'ElevenLabs', tasks: ['voice'], tier: 'paid', execution: 'cloud-api', requiresSetup: true, status: 'locked' },
  { id: 'openai', name: 'OpenAI API', tasks: ['analysis', 'script', 'image', 'video', 'voice'], tier: 'paid', execution: 'cloud-api', requiresSetup: true, status: 'locked' }
];

function listEngines() {
  return engines.map(engine => ({ ...engine, tasks: [...engine.tasks] }));
}

module.exports = { listEngines };
