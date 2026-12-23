# Slimani AI Factory — Windows desktop product

## Implemented starter
- Electron desktop shell launches the Node/Express engine as its own local child process.
- API binds to loopback only and uses a dynamic local port.
- The UI runs inside a desktop window; no Android device, phone browser, LAN connection, or remote Windows host is required.
- Renderer Node integration is disabled; context isolation and sandboxing are enabled.
- Project files are stored under the per-user application data directory.
- Paid engines are disabled by default.

## Build on Windows
Requirements: Windows 10/11 x64, Node.js 20+, npm.

From repository root:
```powershell
npm install
npm run desktop:dev
npm run desktop:dist:win
```

The NSIS installer should be written to `release/windows`. This command has not yet been run on a Windows machine, so no installer is claimed ready. FFmpeg and optional Ollama/model installations are separate prerequisites.

## Not implemented yet
Complete original scene generation, English voice-over/TTS, final MP4 rendering, Windows installer smoke tests, code signing, and real Windows hardware validation.
