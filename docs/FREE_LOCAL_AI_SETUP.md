# Free local AI runtime (Ollama)

This project can use Ollama for local visual analysis and English script drafting. Ollama and its models are open-source/local software; compute, electricity, storage, and any hosting may still cost money.

## Recommended starter model

Use `moondream` as the small vision model. The Ollama quickstart lists Moondream 2 at about 829 MB; model size is not the same as total RAM needed. A larger model such as `llava:7b` needs substantially more memory.

## Start Ollama with Docker Compose

On a Linux server or computer with Docker Compose installed:

1. From the repository root, run `docker compose -f docker-compose.ollama.yml up -d`.
2. Pull the vision model: `docker exec slimani-ollama ollama pull moondream`.
3. Confirm it is installed: `docker exec slimani-ollama ollama list`.
4. Set the Node application environment:
   - `OLLAMA_URL=http://127.0.0.1:11434` when the Node app runs on the same host.
   - `OLLAMA_VISION_MODEL=moondream`.
5. Restart the Node application and submit an uploaded video to `POST /api/jobs/:id/analyze`.

If Node itself runs inside another Docker container, `127.0.0.1` points to that Node container, not the Ollama container. Put both services on the same private Docker network and use `http://ollama:11434` instead.

## Security and device notes

- The Compose file binds Ollama only to loopback (127.0.0.1). Do not publish port 11434 directly to the public internet; use a private network or authenticated tunnel if remote access is required.
- The Android phone is only the control/upload device. Run FFmpeg, Ollama, ComfyUI, and Kokoro on a separate computer/server.
- A free permanent GPU server is not guaranteed. CPU inference may be slow; free hosting plans can sleep, impose quotas, or lack enough RAM.
- This setup only enables source-frame understanding and script drafting. It does not yet provide automatic original image generation, speech synthesis, or final video assembly as one verified end-to-end operation.
- The analysis endpoint extracts representative frames from the uploaded source. Those frames are inputs for understanding only; the final video pipeline must use newly generated visuals.

## Official references

- Ollama Docker image and setup: https://github.com/ollama/ollama
- Ollama model quickstart and model sizes: https://ollama.readthedocs.io/en/quickstart/
