# Free hosting decision for Slimani IA Videos Factory

## Decision

For the zero-budget prototype, use a self-hosted worker on a computer you control and keep the Android phone as the browser/control client. Do not promise a permanently available free cloud GPU: current free tiers do not provide that reliably.

The repository can be deployed to a free static/frontend host separately, but the actual video worker (FFmpeg, Ollama, ComfyUI, Kokoro) needs persistent storage and long-running compute. Keep uploaded source videos, extracted analysis frames, generated assets, and final MP4s on a private persistent volume.

## Provider reality check (checked 23 Dec 2026)

- Hugging Face Spaces: CPU Basic has 2 vCPU, 16 GB RAM and 50 GB disk described as non-persistent; Spaces running compute (Gradio/Docker) require a paid plan under the current overview. Free hardware may sleep after inactivity. This is not a reliable free always-on worker.
- Google Colab Free: interactive notebook sessions have variable limits, can terminate, and are not intended as a remote web-UI backend or persistent worker. Google explicitly says remote control / bypassing notebook UI to interact primarily through a web UI and distributed workers are disallowed on free managed runtimes.
- Therefore neither service should be used as the permanent production backend for this app.

## Zero-cost prototype architecture

1. Frontend: static web app, deployed independently if desired.
2. API + worker: run on a computer you own/control, with Docker Compose and persistent volumes.
3. Vision: Ollama with the small `moondream` model for an initial CPU test; expect slow inference without a GPU.
4. Video: FFmpeg/FFprobe in the worker.
5. Image generation and TTS: keep ComfyUI and Kokoro optional until their model weights and hardware are installed. Their open-source status does not make compute free.
6. Phone: upload, monitor progress, preview, and download; do not run heavy models on Android.

## Start the local vision service

From the repository root on the host computer:

```bash
docker compose -f docker-compose.ollama.yml up -d
docker exec slimani-ollama ollama pull moondream
docker exec slimani-ollama ollama list
```

Set the Node server environment to `OLLAMA_URL=http://127.0.0.1:11434` and `OLLAMA_VISION_MODEL=moondream` when Node runs directly on the same host. If Node is in another container, use a private shared Docker network and the service name `http://ollama:11434`.

## Important security and reliability requirements

- Never expose Ollama port 11434 directly to the public internet.
- Do not store API keys or worker tokens in Git.
- Use authenticated HTTPS for the public API and a private network/VPN or authenticated tunnel between API and worker.
- Use persistent storage for jobs and media; a free ephemeral disk is not suitable.
- Add queue retry, job timeout, disk quota, upload size limits, and cleanup policies before public launch.
- A computer must remain powered on and connected for this self-hosted option to be available. This is not an always-on cloud service.

## Official provider documentation

- Hugging Face Spaces overview: https://huggingface.co/docs/hub/spaces-overview
- Hugging Face GPU and sleep/billing details: https://huggingface.co/docs/hub/spaces-gpus
- Google Colab FAQ and restrictions: https://research.google.com/colaboratory/faq.html

## Status

This is an architecture decision and setup guide, not a claim that a server has been provisioned. Actual deployment requires a host machine or a hosting account and explicit setup there. No paid service is enabled by this guide.
