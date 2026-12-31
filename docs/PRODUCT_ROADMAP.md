# SLIMANI AI VIDEOS FACTORY — Product Roadmap

Status: planning baseline for the staged rebuild. This document preserves prior product decisions; it does not claim that any unbuilt page or feature is implemented or accepted.

## Delivery principles

- Build and verify incrementally. Complete a page or bounded feature, test it, review it with the owner, and only then proceed.
- Mobile-first responsive web experience, usable from Android phones and desktop browsers.
- Default interface language Arabic (RTL); English and French supported with correct LTR/RTL direction. Language changes apply immediately without logout and are independent of video/script/voice/subtitle languages.
- Visual identity: deep navy #071B3A, medium blue #102C54, dark gold #B8860B, white text.
- Keep daily workflows clear and uncluttered; reveal advanced controls when needed.
- Initial testing budget is £0. Do not enable paid providers, subscriptions, billing, paid storage/compute, or paid services without explicit owner approval.
- Cloud video processing. Original uploaded video is analysis/reference input only and must never be used as final footage.
- Generate new scenes/assets for the final video. Preview the completed video inside the web interface and allow download to the phone. No automatic publishing to YouTube, Facebook, or other platforms.
- Facebook export preparation must support Feed, Reels and Stories with format-specific settings and a check against current Meta requirements. Export is not publishing.
- Subtitles are optional; users may add, disable, or remove them without blocking production/export.
- Do not begin production or deploy changes to Render until separately authorized.

## User-facing page sequence

1. Home page — public entry, product explanation and clear routes to sign in/register.
2. Registration and account creation / sign-in.
3. User dashboard.
4. New project — optional source video; original and translated text as separate TXT inputs with independent language selectors; source combinations include video only, text only, video+text, original+translated text, video+both texts, or a new idea without files. If translation is needed, present it for user review and approval before scriptwriting. Retain project source materials through production.
5. Project workspace — project status, production stages, tasks/agents, reviews/approvals, versions, resources/budget, history, preview/export/download.
6. AI idea and content analysis studio.
7. AI scriptwriting and dialogue studio — primarily based on the approved translated text; original text and source video are context/checking references. Preserve meaning and event sequence. Support narrator/character distinction, character voice age/type, English accents, dialogue, optional subtitles, revisions and versions.
8. AI scene analysis, narrative reconstruction and storyboard studio — compare original video, original text, approved translated text and approved script; identify narrative order, dialogue, delivery, timing, scene/shot structure; user review before production.
9. Media sources and AI visual generation studio — six independent optional sources: upload video, upload image, AI-generate video, AI-generate image, AI-agent search for real images, AI-agent search for real video clips. Each generation/search type has its own action. User can combine multiple assets per scene. Longer clips can be trimmed to scene duration with suggested in/out points, user edits, and original preserved.
10. Account and settings center.
11. My videos and downloads library — internal preview, versions, download, search/filter and export preparation.
12. AI production monitoring and task management center — jobs, agents, progress, pause/resume/retry/cancel within permissions, approvals, logs and resource usage.
13. Final video review and approval studio — internal player, scene-by-scene review, AI quality checks, notes, revisions and explicit final approval before export.

All page designs shown previously must retain their recorded approval state. A design is not approved merely because it was displayed; explicit user approval is required.

## Owner administration roadmap

Build a separate owner-only administration experience, with separate authorization and strict role enforcement. Preserve the 15 administration centers in `docs/OWNER_ADMIN_DASHBOARD.md`. The owner dashboard is part of the product roadmap and must not be omitted.

## Existing approved center roadmap

Preserve the user's accepted numbered centers and their latest names/specifications from the project record. Do not invent replacements or silently renumber them. Explicit exclusions remain excluded, especially:
- Stage 80: Creative Assets & Brand Library Center — rejected; do not add.
- Other rejected center proposals recorded in the project decision history remain excluded.
- Stage 98 Cinematic Lighting & Environment Design Center is not approved; do not add unless explicitly requested.

## Core Factory protection

Core Factory is immutable at the product level: it cannot be deleted, disabled, hidden, or stripped of essential functions through UI, API, admin actions, agents, or database operations. Optional modules alone may be managed, subject to dependency/reference checks and owner confirmation. Add automated negative tests proving forbidden Core Factory operations are rejected.

## Cost and publishing controls

- All paid subscriptions, billing, partner/agency monetization, licenses, API sales, digital product store and referral/commission features remain OFF by default.
- No paid provider or resource consumption without explicit owner approval.
- No automatic publishing. User approval is required before any external publication; current product scope prioritizes preview, export and download.

## Quality gates for every stage

1. Requirements and design reviewed.
2. Implementation completed in isolated branch.
3. Unit/API/component tests pass.
4. Mobile and desktop responsive checks pass.
5. Accessibility, RTL/LTR and localization checks pass where applicable.
6. Security/authorization checks pass.
7. Owner reviews the result and explicitly approves continuation.
8. No Render deployment, main-branch merge, migration, or paid resource activation without separate explicit approval.
