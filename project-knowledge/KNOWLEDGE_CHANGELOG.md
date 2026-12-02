---
title: Knowledge Changelog
status: active
authority: supporting
owner: engineering
last_verified: 2026-07-30
---

# KNOWLEDGE_CHANGELOG

Meaningful **knowledge** events only (not ordinary code/style commits).

## 2026-08-19

- ADR **0007** extended: operator acceptance of a mismatched motion clip (`scene.video.operatorAcceptedAsset`, pinned to still ref + motion prompt, expires on the next edit) and package-level `Build Full Video`. New route `accept-scene-motion`; provenance verdicts re-exported through `@/brain/content-studio` so Studio UI keeps the UI↛channels boundary. Glossary entry `operatorAcceptedAsset`.
- ADR **0007** scene motion last-good vs latest Veo attempt accepted. Playbook: `docs/ai/veo-scene-isolation-playbook.md`. MCP ids `adr0007`, `veoSceneIsolationPlaybook`. Closed incident note `docs/ai/short-video-retry-drops-prior-clip-2026-08-18.md`. FEATURES/content-brain, CONTENT_BRAIN, DOMAIN_GLOSSARY pointers. Portable pattern also listed in `docs/ai/INNOVATIONS_TRANSFER_GUIDE.md` (last-good vs latest; not Content Brain product copy).

## 2026-07-30

- ADR **0006** Content Studio / channel ownership + Short draft contract accepted; MCP allowlist `adr0006`.
- Phase 1: dual-registry comments corrected; Content Studio documented as transitional multi-format orchestrator; `YouTubeShortDraft` + durable-edits schemas; Short duration policy default 60s / max 180s (`duration-policy.ts`); architecture boundary tests UI↛channels/render/use-cases/bundle-store.
- Phase 2: `youtube-short-service` + draft mapper; `PATCH /api/brain/content/production` durable edits into production bundle; `produceContentBundle` Short branch delegates to service; sessionStorage save removed. Baseline failures: `docs/ai/phase2-baseline-failures.md`.
- Phase 2.1: deleted `src/brain/content-studio/adapters/youtube-short-adapter.ts` (zero live callers; Short path = UI → production API → youtube-short-service → bundle).
- Living docs: CONTENT_BRAIN, CURRENT_STATE, DATA_MODEL, DOMAIN_GLOSSARY, FEATURES/content-brain, ownership matrix synced.

## 2026-07-29

- ADR **0005** Content Atom v2 / select→atom accepted; MCP allowlist `adr0005`.
- Living docs synced to shipped Atom v2 (Live), Craft DNA polish (Partial/opt-in), Content Studio Short+Video via `produceContentBundle` + `src/brain/content-studio/`.
- Dual-registry honesty: `channelRegistry` Short-only vs content-studio format registry Short+Video; dual Studio entry (`?atomId=` Live; bare `/content` / MT legacy Partial).
- Ownership matrix: removed deleted Idea Lab eval schema/drawer; added Craft DNA, content-studio, production bundle store; RunContext no longer “fully deferred.”
- FEATURES/content-brain + idea-lab, ARCHITECTURE Content Production, DATA_MODEL production-bundle file store, COMMANDS atom gates, DOMAIN_GLOSSARY Craft/Studio terms.

## 2026-07-24

- Quality Rubric **v2.1.0**: Internal Engineering Quality Score labeling; provenance (rubric hash, commit SHA or `unavailable`, probe exit codes); perfect-score blocked on NOT_EVALUATED/hard failures; External Baseline Coverage (separate %); `EXTERNAL_QUALITY_BASELINE.md`; applyRubric anti-gaming tests; AI audit provenance (live API yes/no).
- Quality Rubric **v2.0.0**: probes (typecheck/lint/test) with NOT_EVALUATED ≠ full credit; independence rules (public APIs, UI↔engine/db, cross-feature deep imports, cycles); mixed-responsibility / oversized / export-surface checks; `npm test` feature suites; `ai:audit` + `daily:closeout` + APS workflow `daily-project-closeout`. Discovery stages contract moved to `src/lib/discovery/stages.ts`. Ownership assigned for root layout/globals/favicon + next-auth types. Brand public barrel for dashboard composition.
- Project Quality Rubric v1: `QUALITY_RUBRIC.md` + `quality-rules.json`; official score is deterministic-only with evidence in `generated/reports/QUALITY_SCORE.md` / `quality-score.json`. Scripts: `quality:update`, `quality:check`, `project:audit`. Wired into CI and structural stop-hook closeout. AI review section reserved (advisory, disabled).
- Cursor stop hook runs `knowledge:update` + `knowledge:check` when structural Write/StrReplace paths were touched (no live watcher); hard failure means task not complete.
- Full scan P0–P2 orchestration: discovery-results, quality-score/collect, brand-results, demo-theater, mock-landing-demo, dashboard-home, learn-phase-panel, to-card-summary, guardian, mcp smoke, mock-brand.
- Orchestration refactors: thin `scan.mjs` / `build-strategy.ts` / `persist.ts` / `use-discovery.ts` / MCP `create-server.ts` with specialist folders; shared `route-stage-rules.json`.
- Agent toolchain architecture: Docker profile `marketmonth_development` (YouTube Transcripts, Playwright, Context7) + docs in `docs/ai/agent-toolchain.md`.
- Discovery MCP stdio live: context tools source-backed from `project-knowledge/`; LEARN tools wrapped with SSRF/envelopes; Cursor wiring + Docker catalog path documented.
- Established `project-knowledge/` as canonical product and engineering knowledge system.
- Migrated PRODUCT / ARCHITECTURE / supporting docs; APS `project-context/` are pointer stubs only.
- Added CURRENT_STATE with Status / Implemented / Mocked / Missing / Last verified.
- Generators write `generated/maps/`, `generated/indexes/` (`schemaVersion: 1`), reports under `generated/reports/`.
- Sole docs index: `generated/indexes/docs-index.json` (START_HERE points here).
- Guardian emits stable `PK-WARN-*` / `PK-HARD-*` codes; acknowledgements structured.
- Scripts live under `project-knowledge/scripts/`; route resolver tests under `project-knowledge/tests/`.
- Discovery MCP allowlisted reads only; write ban documented in `mcp/README.md`.
- Read-only `POST /api/project-knowledge/ask` (retrieval + OpenAI reasoner).
- RepoBrain: MarketMonth set as active project (advisory only; never SoT).
