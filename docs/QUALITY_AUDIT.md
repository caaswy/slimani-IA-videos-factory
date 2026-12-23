# Code quality audit — 23 December 2026

## Scope

Reviewed the repository tree and the Android application, Windows Electron shell, Express API, browser UI, media-engine adapters, CI workflow, build configuration, documentation, and automated tests on branch `feature/independent-android-windows-products`.

This is a source review plus CI-backed verification. It is not a security certification, a physical-device test, or proof of a successful real-model video render.

## Corrections made during this audit

1. **Android source metadata was always saved as zero.** The production-plan button passed placeholder facts even after a real video had been imported. Import now reads duration, dimensions, and rotation on the IO dispatcher and the plan uses those values when available.
2. **Android imports had no size guard and could leave partial files.** Imports now enforce a 500 MB limit while streaming, reject empty files, and delete a partial copy on failure. Document providers that omit a display-name column are handled safely.
3. **Android topics had no upper bound.** Production-plan creation now rejects topics longer than 200 characters.
4. **Browser analysis failures could leave the page polling forever.** The UI now provides a retry action and stops polling when analysis is complete but a vision model is not configured.
5. **Engine diagnostics omitted Ollama.** The readiness endpoint now checks the configured Ollama `/api/tags` endpoint.
6. **Long narration could be cut off by short scene timings.** The FFmpeg renderer now uses FFprobe to read narration duration and extends the final generated still-image scene when the storyboard is shorter. A unit test covers both longer and shorter narration timing.
7. **FFprobe was an implicit dependency.** It now has its own readiness check and appears in engine diagnostics.
8. **AI script fields could exceed provider limits.** Script validation now rejects narration longer than 12,000 characters and image prompts longer than 4,000 characters before the production pipeline starts.

## Important remaining limitations and risks

### Android
- This is still a functional starter, not the complete AI video factory.
- It creates a local JSON plan, a template narration using the phone's TTS engine, and an MP4 from designed graphic title cards. It does not yet perform semantic AI understanding, AI-written narration, AI image generation, or AI motion generation.
- Project files are stored privately, but there is no project-library/recovery screen after app restart.
- Emulator smoke tests do not replace testing on the user's physical Android device, including low-storage and large-video cases.

### Windows
- The desktop shell and local API are independent of Android.
- Production requires separately installed and configured FFmpeg/FFprobe, Ollama/model, ComfyUI with a valid API workflow and node IDs, and a compatible Kokoro speech server.
- The image pipeline currently creates still-image scenes, not AI-generated motion video.
- CI installation/launch/health checks do not prove that real local AI engines can produce a complete video on a clean Windows PC.

### API and operational security
- The default server bind address is loopback. Do not expose this prototype directly to the public internet.
- Upload, analysis, and job-status endpoints do not implement per-user authentication. The worker callback and production trigger have token/local-origin checks, but that does not make the whole API suitable for multi-user hosting.
- Upload throttling is in-memory and process-local. Persistent storage quotas, old-job cleanup, concurrent-job limits, cancellation, and durable background-job recovery are not yet implemented.
- Keep Ollama, ComfyUI, and Kokoro on loopback or a private authenticated network. Never publish their unauthenticated APIs to the internet.

### Verification quality
- Unit and integration tests use fake media-engine responses in several adapter tests; those tests validate request/response handling, not model quality.
- FFmpeg integration tests create a technical MP4 from generated test assets, not from a full real AI production run.
- The Android emulator UI test specifically checks that the production-plan button saves a JSON file and that the source video is marked as excluded from final rendering.
- A successful build does not imply the full production workflow is configured.

## CI status at time of audit

The previously observed workflow run `51248521955` had passed:
- Server and engine tests.
- Windows NSIS installer build, installation, packaged-app launch, and local health probe.
- Android debug APK build.

Its Android emulator UI smoke test was still running when last inspected. Subsequent code changes from this audit triggered new workflow runs. The workflow for the latest branch head at the time of this update (`75b4e98d2db627dc27257be67e6279f37e443ada`, run `51249677369`) was queued, so these changes cannot yet be called CI-verified.

## Recommended next work

1. Wait for the latest push workflow to finish; fix any failing job based on its logs.
2. Add API authentication and storage quotas before any hosted/public deployment.
3. Add durable project recovery and a project list to Android and Windows.
4. Validate the complete ComfyUI → Kokoro → FFmpeg path with actual configured engines and review the resulting MP4.
5. Perform physical Android and clean Windows machine acceptance tests, then sign release builds.
