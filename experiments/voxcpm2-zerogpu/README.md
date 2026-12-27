---
title: Slimani VoxCPM2 Voice Test
emoji: 🎙️
colorFrom: blue
colorTo: indigo
sdk: gradio
sdk_version: 6.0.0
app_file: app.py
python_version: "3.10"
license: apache-2.0
---
# Slimani VoxCPM2 ZeroGPU experiment

Isolated manual test only. This Space is not connected to the Slimani production worker.

- Model: `openbmb/VoxCPM2`
- Intended hardware: Hugging Face ZeroGPU
- No voice cloning or reference-audio upload; voice design only.
- Keep test text short. The first request downloads model weights and may take time.
- This is not a production endpoint and has no uptime guarantee.

The model card lists Apache-2.0, Arabic and English support, and approximately 8 GB VRAM. ZeroGPU is Gradio-only and uses queued, dynamically allocated GPU time. Actual compatibility and free quota must be verified after Space creation.
