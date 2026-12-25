# Slimani AI Factory — Windows desktop product

## Implemented starter
- Electron desktop shell launches the Node/Express engine as its own local child process.
- The API binds to loopback on a dynamically assigned local port.
- The UI runs inside a desktop window; no Android device, phone browser, LAN connection, or remote Windows host is required.
- Renderer Node integration is disabled; context isolation and sandboxing are enabled.
- Project files are stored under the per-user application data directory.
- Paid engines are disabled by default.
- The local pipeline has adapters for technical video analysis, optional Ollama vision analysis, ComfyUI still-image generation, Kokoro speech synthesis, and FFmpeg MP4 rendering.

## Build on Windows
Requirements: Windows 10/11 x64, Node.js 20+, npm.

From repository root:
```powershell
npm install
npm run desktop:dev
npm run desktop:dist:win
```

The NSIS installer is written to `release/windows`. GitHub Actions builds the installer, installs it, launches the packaged app, and probes its local health API. This automated smoke test is not a substitute for testing on a clean physical Windows machine. FFmpeg/FFprobe, Ollama and its model, ComfyUI with an API-format workflow, and a compatible Kokoro server are separate prerequisites.

## Not implemented / release limitations
- AI-generated motion video; the current server renderer combines generated still images with narration.
- Automatic engine installation and hardware suitability checks.
- Signed installer and clean-machine release validation.
- Project recovery/library UI, storage quotas, retention/cleanup, and authenticated multi-user access.
- A real end-to-end render with actual local models must be completed and reviewed before release.
