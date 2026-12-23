# Slimani AI Factory — Android product

This folder is reserved for the independent Android application.

## Independence contract
- Must install and launch without a Windows PC.
- Own app settings, local project metadata, media permissions, cache, and exports.
- Own processing path: supported on-device tasks and/or a separately deployed Android cloud worker.
- Must never send jobs to a user's Windows machine as a required step.
- Must support preview and saving the completed MP4 to Android storage.
- Must not auto-publish content.

## Build status
Architecture scaffold only. Native Android project, processing service, APK/AAB, and real-device tests are not yet implemented. Do not distribute this folder as an installable app.
