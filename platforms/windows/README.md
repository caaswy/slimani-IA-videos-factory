# Slimani AI Factory — Windows product

This folder is reserved for the independent Windows desktop application.

## Independence contract
- Must install and launch without an Android device.
- Own local API/worker, settings, project database, storage, and logs.
- Run FFmpeg/FFprobe locally; optionally use Ollama and other local engines after hardware checks.
- Must not require Android or a phone browser for upload, processing, preview, or export.
- Must not auto-publish content.

## Build status
Architecture scaffold only. Windows desktop shell, installer, service lifecycle, and end-to-end tests are not yet implemented. Do not distribute this folder as an installable app.
