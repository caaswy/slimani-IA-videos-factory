FROM node:22-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg python3 python3-venv ca-certificates \
    && python3 -m venv /opt/edge-tts-venv \
    && /opt/edge-tts-venv/bin/pip install --no-cache-dir edge-tts \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json ./
COPY services ./services
COPY packages ./packages
COPY public ./public

ENV NODE_ENV=production
ENV EDGE_TTS_PYTHON=/opt/edge-tts-venv/bin/python
ENV EDGE_TTS_VOICE=en-US-ChristopherNeural
CMD ["npm", "run", "worker"]
