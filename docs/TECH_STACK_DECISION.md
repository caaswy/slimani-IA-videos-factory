# Web Frontend Technology Decision

Status: Proposed for owner confirmation  
Date: 2026-12-31  
Target branch: rebuild/phase-1-foundation-home-2026-12-31

## Recommendation

Use **React + Vite + TypeScript** for the new `apps/web` application.

## Why this stack

- Mobile-first responsive web UI for Android browsers and desktop.
- Component-based pages that can be implemented and tested one at a time.
- TypeScript helps keep UI contracts and page state explicit as the factory grows.
- Vite provides a lightweight development and production build workflow.
- The frontend can be hosted as a static site later, without requiring a paid frontend platform during initial development.
- Arabic RTL can be the default, with English and French LTR handled through an explicit locale and direction setting.

## Initial implementation boundaries

1. Build the public home page only as the first UI milestone.
2. Use the approved brand tokens:
   - Primary navy: `#071B3A`
   - Secondary navy: `#102C54`
   - Accent gold: `#B8860B`
   - Text: `#FFFFFF`
3. Keep UI components separate from API access and define typed API contracts before connecting production workflows.
4. Do not put secrets or privileged keys in browser code.
5. Do not activate paid APIs, paid services, automatic publishing, or production deployment.
6. Preserve the source-video analysis-only rule; it must never be treated as final footage.
7. Keep the owner dashboard and all fifteen owner centers in the product roadmap; do not reduce them to the public home page.

## Dependencies policy

No runtime or development dependencies have been installed by this decision record. Add only the minimum required packages when the owner confirms the stack and implementation begins. Prefer free and open-source packages.

## Validation required for the first page

- Production build completes successfully.
- No console errors during the home-page smoke test.
- RTL layout is correct in Arabic; LTR layout is correct in English and French.
- Responsive checks cover a narrow Android viewport and a desktop viewport.
- Keyboard focus and basic accessibility checks pass.
- No paid integration or deployment is triggered.

## Next action

After owner confirmation, scaffold the Vite + React + TypeScript app under `apps/web`, implement the home page using the approved visual identity, and run local build and responsive checks. Do not merge to `main` or deploy to Render without separate approval.
