# Slimani AI Factory — Android product

## Implemented starter
- Native Kotlin + Jetpack Compose Android application.
- Android document picker imports a source video into private app storage.
- Import size is limited to 500 MB; the copy is removed if import fails.
- Reads duration, dimensions, and rotation metadata when the selected media provider supports it.
- Provides an in-app source-video preview.
- Saves a local production-plan JSON file; the source video is explicitly marked as excluded from the final render.
- Uses the phone's installed Android text-to-speech engine for a template English narration.
- Exports a simple MP4 from newly designed graphic title cards plus the narration, and lets the user save the MP4 through Android's document picker.

## Build
Open the `platforms/android` folder in Android Studio with Android SDK 35 support, allow Gradle sync, then build the app module. Package id: `com.slimani.aivideosfactory`.

## Not implemented yet
Semantic AI video understanding, AI-written narration, AI-generated images, AI-generated motion scenes, project recovery/library UI, configurable AI providers, release signing, and real-device acceptance tests. The current export is a template-based slideshow, not the complete AI video factory.
