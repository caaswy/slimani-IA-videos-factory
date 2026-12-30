# Slimani AI Videos Factory — recovered product specification

Status: reconstructed from the user's prior project decisions and current branch review (2026-12-30). This document is the durable product baseline; a feature described here is not automatically considered implemented or production-tested.

## Product purpose and access
- One extensible AI video factory, named Slimani AI Videos Factory.
- Arabic RTL, mobile-first web interface usable from an Android phone; do not require an APK or PC-only workflow.
- Cloud processing. Keep the interface and engine adapters extensible so free tools can be replaced by stronger paid tools later without rebuilding.
- Initial operating budget is £0. Paid providers and paid usage remain disabled/locked unless the user explicitly approves them.
- Preserve existing project records and private per-account ownership. Do not change production services, merge to main, or deploy without explicit approval.

## Project creation inputs
- Project title and a free-form topic/idea brief.
- Optional original/reference video upload. The source video is for understanding the topic, speech, and scene progression only; never reuse its footage in the final video.
- TXT source: upload a .txt file and/or paste its text. The text is aligned with source scenes, used to ground the script, and translated to the selected narration language. Keep the original text and file name as project inputs.
- Arabic TXT dialect selector is a required explicit field when the source text is Arabic: Moroccan Darija, Egyptian Arabic, or Modern Standard Arabic. Preserve a separate other/not-applicable choice for non-Arabic source text.
- Video-only input remains a fallback when no TXT file is available. Idea-only projects are also permitted.
- Source language: automatic detection plus explicit language selection and a custom language field for languages missing from the list.
- Narration/output language: English by default, with a broad selectable language list and a custom language field for any missing language. Do not hard-code English as the only future output language.
- Content domain and subdomain, including a custom field for any missing domain.
- Target duration, aspect ratio (16:9, 9:16, 1:1, 4:5), visual style, and extra production instructions.
- No subtitles, no SRT/VTT/caption generation, and no automatic YouTube publishing.

## Content domains
Maintain all requested domains as separate selectable modules, allowing overlap where relevant:
1. History and civilizations (all eras, empires, wars, events, people).
2. Arab history.
3. Islamic history.
4. News (local, world, politics, economy, sports, health, science, technology, environment, culture, accidents, breaking news). The user decided to stop expanding news-source research at the achieved progress; do not restart that research or imply a target quota was completed.
5. Football.
6. All other sports.
7. Geography, countries, cities, maps, terrain and climate.
8. Travel and cultures.
9. Animals, wildlife and marine life.
10. Seas, oceans, nature and plants.
11. Science.
12. Technology.
13. Health education.
14. Environment and climate.
15. Film and television.
16. Culture and arts.
17. People, biographies and public figures.
18. Space and astronomy.
19. Education and knowledge.
Also allow additional domains such as comedy, music, gaming, business/economics, food, engineering, architecture, and society through the custom-domain mechanism. Do not deliberately exclude a subject area.

## Universal Media Intelligence Engine
- General-purpose across every domain, not specialized only for history.
- Understand the project and each scene before choosing media.
- Select per scene the most suitable combination of real photographs, real short video clips, AI-generated images, AI-generated video, illustrations, maps, diagrams, animation and simulations.
- Real media must be genuinely included where suitable; do not restrict output to generated still images.
- Score candidates for semantic match, factual accuracy, visual quality, resolution, motion relevance, style continuity, rights/licensing, provenance, cost and availability.
- Verify media source, date/currentness where relevant, and reuse rights before use. Avoid presenting stale news or data as current.
- For news and sport, validate publication date, source credibility, and freshness. Do not restart the already-closed news-source expansion.
- For historical scenes, distinguish documented fact from reconstruction; do not portray generated reconstructions as authentic archival footage.
- Use maps and simulations where they communicate the subject better than generic stock visuals.

## Production workflow
1. Create project and receive reference video/TXT/idea inputs.
2. Analyze speech, language, topic, and visual sequence; align supplied TXT to scenes when available.
3. Produce a grounded script and scene-by-scene storyboard with source references and narration.
4. Let the user review and approve the plan before production.
5. Find or generate scene assets using the Universal Media Intelligence Engine.
6. Create narration in the selected output language (English is the default), with voice choices appropriate to the content.
7. Edit, mix audio, render MP4, and run quality checks.
8. Show the finished video inside the project interface and provide a download to the phone.
9. Do not automatically upload/publish to YouTube or another platform.

## Module manager
- Users can add future sections/modules, enable/disable them, and delete optional modules.
- Confirm before deleting an optional module.
- The core Video Factory module is permanent, protected, and cannot be deleted through normal UI or module management.
- Preserve settings/data safeguards and clearly indicate disabled modules.

## Security, privacy, and delivery
- Private authenticated projects and owner-scoped data access (RLS).
- Secure cloud upload and storage; do not expose service-role credentials in browser code.
- Keep user data and assets scoped to the authenticated owner.
- Support progress/status visibility, retryable stages, and clear failure messages.
- Preview and download final MP4 inside the mobile web interface.
- No automatic publishing; the user controls any external distribution.

## Implementation honesty and current known gaps
The present Arabic dashboard and project creation path are not the complete factory. Existing analysis/storyboard/worker/render code must be tested end-to-end; the existence of code or FFmpeg does not prove a functioning production pipeline. Validate real Supabase persistence and RLS with two accounts, TXT/video upload, analysis, translation, scene asset sourcing, narration, render, preview, and download. The project-module manager and full multi-source media intelligence engine remain explicit work items until implemented and tested.
