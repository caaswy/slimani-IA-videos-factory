# Independent Android and Windows products

## Product decision

Slimani AI Videos Factory will be delivered as two independent products. Neither product may require the other device, its local server, its storage, or its network connection.

- **Android product:** an Android-first application with its own app lifecycle, settings, project database, media storage, and processing service. It must work when no Windows PC is available.
- **Windows product:** a Windows desktop application with its own local API/worker, settings, project database, media storage, and processing engines. It must work when no Android device is available.

They may share documented media/job formats and optional export/import files, but there is no required live synchronization.

## Important engineering constraint

A full generative video pipeline is compute-intensive. Android devices vary widely in RAM, GPU/NPU support, storage, and thermal limits. The Android product must therefore have an Android-owned processing path:
1. On-device processing for supported lightweight steps.
2. An independently hosted Android cloud worker for heavy generation when configured.
3. Clear capability checks and honest unavailable/queued states when neither path is available.

The Android cloud worker must never be the Windows computer. It has separate deployment, credentials, storage, queue, and billing controls. A genuinely free, always-on cloud GPU cannot be promised; the initial Android version must disclose free-tier limits and offer a local/on-device test mode.

## Windows product

Windows runs locally and independently:
- Windows desktop shell / installable app.
- Local Node API and worker.
- FFmpeg/FFprobe.
- Optional Ollama and local models.
- Optional ComfyUI and local TTS after hardware checks.
- Local persistent project and media folders.

The Windows product must not need Android, a phone browser, a LAN connection, or a cloud account for its local workflow.

## Shared product requirements

Both products must:
- Accept a source video for topic understanding only.
- Create new visual scenes; do not reuse source-video footage in the final output.
- Generate an engaging English narration.
- Provide project progress, preview, and MP4 export/download.
- Never publish automatically to YouTube or other platforms.
- Keep paid engines disabled unless explicitly configured by the user.
- Store secrets outside source control.
- Show which steps are actually supported by installed engines; do not mark planned engines as connected.

## Separation rules

- No Android-to-Windows API dependency.
- No Windows-to-Android API dependency.
- Separate app configuration and environment variables.
- Separate storage roots and job databases.
- Separate release artifacts and versioning.
- Optional manual project export/import may be added later; it is not required for operation.

## Delivery order

1. Keep the current repository branch as a shared engine/API prototype only; do not label it as a finished app.
2. Build and test the Windows local product independently.
3. Build the Android product and its independent processing backend/on-device capability path.
4. Run separate acceptance tests on real Android and Windows devices.
5. Only then package signed Android APK/AAB and Windows installer.

## Acceptance tests

### Android
- Install and launch without Windows installed or running.
- Import/upload a video from Android storage.
- Complete a supported analysis/production path without contacting a Windows host.
- Preview and save the resulting MP4 on Android.
- Restart the app and confirm projects persist.

### Windows
- Install and launch without an Android device.
- Import a video from local disk.
- Complete a supported local analysis/production path without contacting Android.
- Preview and export the MP4 to a Windows folder.
- Restart the app and confirm projects persist.

## Current status

This document records the approved architecture only. It does not claim that either native application, cloud worker, installer, or end-to-end production pipeline has already been built or tested.
