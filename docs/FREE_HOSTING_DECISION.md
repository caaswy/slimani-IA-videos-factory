# Free hosting and independent product decision

## Decision

Slimani AI Videos Factory will be two independent products, not one Windows server with an Android browser client:

- **Android:** a standalone Android app with its own storage, settings, project lifecycle, and processing path. It must work without a Windows PC.
- **Windows:** a standalone Windows desktop app with its own local API/worker, storage, settings, and processing engines. It must work without an Android device.

See [INDEPENDENT_ANDROID_WINDOWS_ARCHITECTURE.md](INDEPENDENT_ANDROID_WINDOWS_ARCHITECTURE.md) for the full contract and acceptance tests.

## Free-tier reality

A zero-budget prototype is the target, but free, permanent GPU compute cannot be promised. Hosted free tiers can sleep, terminate sessions, limit storage, or disallow long-running workers. Open-source models are not compute-free.

### Windows

The first practical free path is local processing on the Windows computer:
- FFmpeg/FFprobe for media operations.
- Optional Ollama with a small vision model for analysis.
- Optional ComfyUI and local TTS after hardware and disk checks.
- All project data and output files remain in Windows-owned storage.

This does not depend on Android or a cloud worker.

### Android

Android has its own product and processing path:
- Start with Android-native media import, project management, playback, and export.
- Run lightweight supported operations on-device where hardware permits.
- Heavy generation may use an independently deployed Android cloud worker, but it must not use the user's Windows computer.
- A free always-on GPU worker is not guaranteed. The app must disclose quotas, sleep limits, and unavailable capabilities rather than implying that heavy generation is free or already working.

## Shared rules

The products may share source code for schemas, job contracts, and tests. This is development-time reuse only; it must not create a runtime dependency between Android and Windows.

Both products must use the uploaded source video only to understand its subject, create new visual scenes rather than reuse its footage, provide engaging English narration, allow preview and MP4 export, and never publish automatically to YouTube or another platform. Paid engines stay disabled unless the user explicitly configures them.

## Security and reliability

- Keep credentials and worker tokens out of Git.
- Use private authenticated transport for any independently hosted Android worker.
- Enforce upload limits, job timeouts, storage quotas, retries, and cleanup before public release.
- Do not expose local model endpoints such as Ollama directly to the public internet.

## Status

This is the product and hosting decision, not proof of completed applications. The current Node/Express repository is a prototype foundation. Native Android code, Windows desktop packaging, independent processing paths, signed installers, and real-device end-to-end tests remain to be built and verified.
