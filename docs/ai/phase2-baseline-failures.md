---
title: Phase 2 baseline failures (pre-migration)
status: active
authority: supporting
owner: engineering
last_verified: 2026-07-30
---

# Phase 2 baseline failures

Captured **before** Content Studio Phase 2 (Short channel service + durable edits) so these are not attributed to the migration.

| Test | Failure | Notes |
|------|---------|-------|
| `src/brain/architecture-boundary.test.ts` → `brain/core domain does not import OpenAI, Next, MCP, or process.env` | `src/brain/core/get-brand-core.ts` used `process.env` (`ALLOW_DEV_COMPANY_ALIASES`, `NODE_ENV`) | **Resolved 2026-07-30** — env read moved to `src/lib/company-profile/allow-dev-company-aliases.ts` |
| `src/brain/connected-system.test.ts` → `YouTube Short specialist pins StrategyLock and rejects forged claims` | `approveAtom` returned `ok: false` without limitations acknowledgement | **Resolved 2026-07-30** — test passes `limitationsAcknowledgement` when atom is `limited` |

Phase 2 / 2.1 must not add new failures beyond this baseline.

## Also observed on full `npm test` (unrelated to Short adapter deletion)

| Test | Notes |
|------|-------|
| `src/brain/evaluation/subjects/eos/outcome-subjects.test.ts` → extracts ingredient→outcome pairs | **Resolved 2026-07-30** — `formatOutcomeLabel` uses cleaned `ingredient → outcome` |
| `src/brain/use-cases/generate-content-directions.e2e.test.ts` → use case compiles Brand Core… | **Resolved 2026-07-30** — same limitations acknowledgement pattern |

These do not import or depend on `youtube-short-adapter.ts`.
