# Windows release smoke-test checklist

Run on a clean Windows 10/11 x64 machine before distributing the installer.

- [ ] Build the NSIS installer with `npm run desktop:dist:win`.
- [ ] Install using the generated installer.
- [ ] Launch from Start Menu and desktop shortcut.
- [ ] Confirm the app starts without an Android device or network access.
- [ ] Confirm the local API listens only on 127.0.0.1.
- [ ] Upload a small supported MP4 and verify job metadata persistence.
- [ ] Install FFmpeg and verify technical analysis/keyframe extraction.
- [ ] If Ollama is configured, verify local vision analysis and English narration.
- [ ] Confirm source-video frames are not used as final generated visuals.
- [ ] Verify preview and MP4 export after the production pipeline is implemented.
- [ ] Close/reopen the app and verify project persistence.
- [ ] Verify uninstall data-retention behavior.

Do not sign off the release while any required check is unverified.
