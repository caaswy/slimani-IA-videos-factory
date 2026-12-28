# Speaker-aware dubbing integration

Status: implementation blocked on data-contract prerequisites. This document records verified repository gaps and the safe implementation order.

## Verified current architecture

- Source analysis emits dialogue segments with `segmentIndex`, `speakerId`, `speakerType`, `reviewRequired`, `text`, `startSeconds`, and `endSeconds`.
- Manual speaker classification persists the confirmed type on speaker records and matching dialogue segments.
- `speaker-dubbing.js` can build a stable speaker-to-voice plan, but it is not called by the production processor.
- Approved production plans currently contain one narration string, scenes, language, and duration. They do not carry a source analysis or source video reference.
- The worker loads only the approved plan. It does not load the associated source analysis.
- Translation records currently expose a single translated transcript, not timestamp-aligned translated dialogue segments.
- The current free provider generates one narration audio track. FFmpeg accepts one audio track.
- Existing child voice IDs in tests are fixtures, not evidence that the provider offers those voices.

## Required sequence

1. Extend the translation data contract to persist translated text for each original dialogue segment, keyed by stable segment index and preserving original start/end timestamps and speaker ID. Translation must not be aligned by guessing or splitting a full transcript.
2. Add an explicit, immutable source analysis reference to the production plan at plan creation/approval. Validate project, source video, and owner linkage.
3. Extend the worker store to load that exact analysis and its segment-aligned translation, verifying references before synthesis.
4. Require human-confirmed speaker types. Unknown, unreviewed, or unmatched speakers must block speaker-aware dubbing rather than infer age/gender.
5. Configure adult and child voice profiles only after verifying exact provider voice IDs at runtime or through a maintained supported-voice check. Missing profiles must fail safely; never silently substitute an adult voice for a child.
6. Generate each translated utterance with the stable voice assigned to its speaker. Validate text size, segment count, timestamps, audio byte size, and timeouts.
7. Extend FFmpeg rendering to mix each utterance at its original timestamp, including overlaps, while retaining the existing single-narration fallback for plans that do not request speaker-aware dubbing.
8. Add tests for translation alignment, repeated speakers, multiple speakers/categories, unknown/unreviewed speakers, missing child voices, overlaps, timing bounds, renderer failures, and legacy narration.
9. Verify on the test service only. Do not merge to production or trigger production deployment without explicit approval.

## Current blocker

The existing schema and plan payload do not yet provide the segment-aligned translation and source-analysis reference needed for a correct implementation. Wiring TTS directly to the existing full translated transcript would lose speaker attribution and timing and could produce incorrect dialogue. Therefore no such unsafe shortcut is implemented here.
