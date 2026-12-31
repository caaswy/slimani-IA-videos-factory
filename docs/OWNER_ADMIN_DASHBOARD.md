# Owner Control Dashboard — preserved design baseline

Status: requirements/design reference. The main dashboard concept was presented previously but was not explicitly approved as a finished visual design. Preserve it for the rebuild and obtain explicit owner approval before treating the visual design as final.

## Purpose and access

- Separate **Admin & Owner Control Dashboard** for the owner, not part of the ordinary user dashboard.
- Owner-only access with independent authorization checks on the server/API, not merely hidden navigation.
- Responsive mobile-first layout, consistent with the product identity.
- Arabic default RTL; English/French LTR.
- Brand palette: #071B3A deep navy, #102C54 medium blue surfaces, #B8860B dark-gold accents/actions, white text.
- Simple overview first; advanced controls remain inside their dedicated centers.

## Main dashboard overview

The proposed main screen contains a concise overview of:
- Users and accounts.
- AI agents.
- Factory modules/sections.
- Website development and optional modules.
- Projects and production.
- Budget and costs.
- Security and permissions.
- Global website settings.
- Core Factory permanent protection status.
- Paid subscriptions/services shown as OFF by default.

Avoid cluttering the home screen with every low-level setting. Use clear navigation to the dedicated centers.

## Fifteen administration centers

1. **Admin Home Dashboard** — operational overview and navigation.
2. **Users & Accounts Management** — accounts, status, account support and user lifecycle.
3. **Roles & Permissions Management** — role definitions, permission scopes and access reviews.
4. **AI Agents Management** — agent registry, capabilities, status, assignments and controls.
5. **Website Development & Modular Sections Manager** — create and manage optional product sections.
6. **Factory Sections Management & Protection** — module registry, dependencies and protected core.
7. **Projects & Production Oversight** — cross-project status and operational supervision.
8. **AI Engines & Providers Management** — provider adapters, readiness, limits and availability; paid providers stay disabled until approved.
9. **Budget & Cost Management** — budgets, estimates, usage and cost safeguards; test budget £0.
10. **Security, Protection & System Logs** — security events, audit logs, access and incident review.
11. **Services & Operational Infrastructure** — service health and infrastructure configuration.
12. **Global Website Settings** — global product configuration and localization defaults.
13. **Subscriptions, Partnerships & Licenses** — prepared but OFF by default; no billing or collection without explicit owner approval.
14. **Backup & Data Recovery** — backup status, restore planning and controlled recovery.
15. **Owner & Administration Activity Log** — auditable record of owner/admin actions.

## Center 5 — Website Development & Modular Sections Manager

This is a distinct center inside the owner dashboard, and its position is #5 in the administration-center list (not a page number).

It allows the owner to:
- Create optional modules/sections, e.g. video-to-cartoon, written-story-to-video, written-story-to-cartoon, and future optional experiences.
- Set name, description, icon, order, permissions, dependencies and status.
- Edit, reorder, enable or disable optional sections.
- Delete an optional section only after checking references from projects, files, jobs, data and active dependencies.
- Show the owner what would be affected; offer safe migration/retention where relevant; require explicit confirmation; record the action in the audit log.

Core Factory is never an optional module and must never appear as deletable or disableable.

## Core Factory permanent protection

Enforce protection at UI, API/server, authorization and data layers:
- Cannot delete, disable, hide or remove essential functionality.
- No admin, agent or API operation can bypass this invariant.
- Test prohibited actions and verify they fail safely.
- Optional sections can be managed independently only under the dependency and safety checks above.

## Monetization defaults

Subscriptions, payments, partner/agency plans, licenses, paid API access, digital product store, renewals, commissions and referral flows are all OFF by default. The dashboard may expose configuration/preparation controls but must not activate or charge without explicit owner approval.

## Approval record

The existence of this document preserves the dashboard concept and requirements. It does not convert any previously unapproved screen into an approved design. The owner must explicitly approve each displayed design before implementation.
