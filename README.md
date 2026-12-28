# Slimani IA Videos Factory

A free-first prototype for creating a new video from a source video's subject. The source video is used for understanding only; the final render must use newly generated visuals and must never reuse the source footage. The application does not publish automatically.

## Two independent products

### Android
- Native Kotlin and Jetpack Compose application.
- Imports a video into private app storage and reads basic media metadata.
- Saves a local production-plan JSON file.
- Can create a template English narration with the phone's installed text-to-speech engine.
- Can export a simple MP4 made from original graphic title cards and that narration.
- The Android build does **not** yet run semantic AI analysis, AI image generation, or cinematic motion generation. Its narration is a template, not an AI-written script.

Build instructions: [platforms/android/README.md](platforms/android/README.md).

### Windows
- Standalone Electron desktop shell with a local Node/Express service bound to loopback.
- Uploads and technically analyzes source videos using FFmpeg/FFprobe.
- Optional Ollama vision analysis can produce an English script and original scene prompts.
- Optional ComfyUI, Kokoro TTS, and FFmpeg adapters can generate new still images, narration, and an MP4.
- The Windows pipeline requires those local engines and a valid ComfyUI API workflow to be installed and configured. It currently renders still-image scenes; it is not an AI motion-video generator.

Build instructions: [platforms/windows/README.md](platforms/windows/README.md).

## Free-first setup

Paid engines remain locked unless explicitly enabled by server configuration. See [docs/FREE_LOCAL_AI_SETUP.md](docs/FREE_LOCAL_AI_SETUP.md) for local setup and hardware requirements. Open-source software is free to use, but compute, storage, electricity, and suitable hardware may still have costs.

## Current project status

This repository is a development prototype, not a finished commercial release. CI builds the Windows installer and Android debug APK and runs automated checks. Passing CI does not replace real-device acceptance testing, a verified real AI render, release signing, or storage/recovery work.

- [Independent product architecture](docs/INDEPENDENT_ANDROID_WINDOWS_ARCHITECTURE.md)
- [Quality audit and known limitations](docs/QUALITY_AUDIT.md)

