# YouTube Shorts Manual Pipeline — Architecture & Health Audit

**Date:** 2026-08-02 · **Mode:** read-only forensic audit (no code changes, no live provider calls) · **Target:** current working tree (uncommitted changes included)
**APS workflows:** `audit-existing-system`, `investigate-codebase`, `test-and-verify`
**Canonical sources:** `project-knowledge/CURRENT_STATE.md`, `ARCHITECTURE.md`, `CONTENT_BRAIN.md` (via pointers), `AGENTS.md`
**Method:** 10 parallel forensic lanes + independent spot-checks by the lead + reconciliation against the prior same-day audit (`project-knowledge/audits/youtube-shorts-forensic/2026-08-02-youtube-shorts-forensic-audit.md`, commit `76ea62fe`).
**Evidence labels used throughout:** **Verified** (traced in code with file:line) · **Partially verified** · **Not verified** · **Blocked**.
"Verified" means implemented-in-code and, where stated, covered-by-test. It never means observed-live unless explicitly said.

---

## 1. Executive Result

**Overall health rating: Healthy with contained repairs.**

The Manual Shorts foundation is architecturally sound: one durable source of truth, sibling-safe field-level merges, a real compare-and-swap on render persists, provenance-based stale rules, correct compose timing semantics (voice-authoritative, freeze-frame hold), verified prompt-field isolation, and a clean module decomposition on the channel side. The defects are specific, enumerated, and individually reversible — none requires rethinking the architecture.

**Is it safe to proceed to Scene 2?** Yes, after the three "must-fix" checkpoints in §13 (CP1–CP3): repository gates are currently red (lint + typecheck) due to leftover debug/scratch artifacts; a mid-flight edit can have its stale marker clobbered by the in-flight render it should invalidate; and the complete-scene reuse planner can chain into a late, avoidable compose failure. None of these blocks a careful operator, but each will produce confusing state or wasted provider spend during multi-scene work.

**Top 3 structural risks**
1. Client-side orchestration of Generate Complete Scene (5 sequential API calls sequenced in a React hook, `use-scene-full-generate.ts`) — no durable run record; progress lost on refresh; reuse planner lives only in the browser and diverges from server gates. **Verified.**
2. `studioGeneration` CAS only trips on clean-slate and scene-structure changes; plain edits, `resetToGenerated`, and per-scene resets don't bump it, and voice/video/compose persists lack the content-hash re-check image has (`persist-scene-voice.ts` et al. vs `apply-stale-or-final.ts`). **Verified.**
3. Content-studio (shared layer) imports the YouTube Short channel's internal rules (`compute-scene-readiness.ts` imports `asset-stale-rules`, `in-flight-guard`, `package-assembly-fingerprint`), an ownership inversion vs the four-categories model in `ARCHITECTURE.md`. **Verified.**

**Top 3 runtime risks**
1. Stale-mark clobbering: save narration N2 while TTS(N1) runs → the TTS persist overwrites the `stale` marker with `succeeded` (N1 audio). Compose's narration-drift gate prevents a wrong MP4, but studio state lies about voice freshness. **Verified in code.**
2. Silent draft loss: `seedShortEditors` wholesale-replaces local drafts with no dirty guard; Add/Remove Scene, Reset Scene, Assemble Final Short, and Regen can trigger it while dirty. **Verified.**
3. Preview/compose semantic divergence: draft preview stops both elements at the first ending (min of motion/voice) while the final MP4 pads motion's last frame to voice duration — users approve a scene that behaves differently than what they previewed. **Verified.**

**Are duplicate authorities present?** Yes, but mostly benign: one true duplicate-authority pair (complete-scene eligibility logic duplicated between `asset-action-state.ts` and `use-scene-full-generate.ts`), one duplicate "voice wins" duration expression (client `effectiveSceneDuration` vs server direct read), duplicate FFmpeg duration-parsing regexes, and a deliberate client/server reuse-vs-readiness divergence. No duplicate parsers, no duplicate prompt composers (channel Veo composer is a pure re-export), no duplicate API routes, no duplicate bundle stores. **Verified.**

**Is any current file organization actively causing bugs?** No. Folder organization is fundamentally healthy (thin service facade over concern modules; per-asset render pipelines; shared renderer). Bugs come from specific modules, not structure.

**Is a major refactor required?** No. All repairs are checkpoint-scoped (§13).

**What must be fixed before further scene work (CP1–CP3, details §13):**
1. Remove/env-gate the f7b727 debug instrumentation and fix the typecheck-breaking scratch script — repo gates are red **now**.
2. Close the stale-mark clobber + clear-during-render resurrection + reset late-write holes (generation bump on edits/resets, or port the image hash re-check to voice/video/compose).
3. Fix the reuse planner's voice-duration blind spot and unify complete-scene eligibility into one source.

---

## 2. Current Architecture Map

### 2.1 Folder map (audit scope)

| Path | Role | Health |
|---|---|---|
| `src/components/dashboard/content/` | Studio UI: shell (`content-studio.tsx`), `studio/` components, `hooks/use-atom-content-studio/` (16+ focused hooks) | Sound; business rules appropriately pushed to client-safe domain modules |
| `src/app/api/brain/content/production/` | 8 route files / 10 handlers (GET, POST, PATCH, ingest, 4 renders, assemble; DELETE clears on voice/video routes) | Thin; no duplicate routes |
| `src/brain/channels/youtube-short/` | Channel domain: draft schema, durable edits, ingest/parse, composers, scene structure, stale rules, in-flight guard, 4 render pipelines (each `prepare`/`render`/`persist` split), reset, assembly | Sound; service file is a thin facade over concern modules |
| `src/brain/content-studio/` | Shared schemas (`format-package.ts`), bundle store, readiness, complete-scene planner, OST layout, Veo composer | Sound with one ownership inversion (§7) |
| `src/brain/render/` | Provider adapters (Gemini image/TTS, Veo), ImageKit uploads, FFmpeg compose/concat, media preflight, resolvers | Sound; some idle modules (§5) |
| `data/runtime/production-bundles/` | JSON bundle files (dev-only store, atomic writes) | Dev-only by design (documented) |

### 2.2 Dependency direction (actual)

```mermaid
flowchart TD
 subgraph UI["React dashboard UI"]
 HOOKS["use-atom-content-studio hooks<br/>(incl. complete-scene orchestration)"]
 COMP["studio/* components"]
 COMP --> HOOKS
 end
 subgraph DOMAINCS["content-studio (shared, client-safe subset)"]
 PLAN["plan-scene-full-generate"]
 READY["compute-scene-readiness"]
 SCHEMAS["format-package schemas"]
 end
 subgraph API["Next.js API (thin, authed)"]
 ROUTES["production/* routes (10 handlers)"]
 end
 subgraph CH["youtube-short channel"]
 SVC["youtube-short-service (facade)"]
 PIPE["render-saved-scene-* pipelines"]
 PATCHD["patch-durable-edits / durable-edits"]
 PERSIST["persist-short-package (CAS)"]
 end
 subgraph RENDER["brain/render"]
 ADAPT["Gemini image/TTS · Veo · ImageKit · FFmpeg"]
 end
 STORE[("data/runtime/production-bundles JSON<br/>+ atom repo (revision SoT)")]
 PROV[["Gemini / OpenAI TTS / Veo / ImageKit"]]

 HOOKS -->|"fetch JSON only (no provider/store imports)"| ROUTES
 HOOKS -->|"client-safe pure modules"| DOMAINCS
 ROUTES --> SVC
 SVC --> PIPE --> ADAPT
 SVC --> PATCHD --> PERSIST --> STORE
 PIPE --> PERSIST
 ADAPT --> PROV
 DOMAINCS -.->|"INVERSION: readiness imports channel internals"| CH
```

**State owners:** local drafts = `use-atom-content-studio.ts` (`sceneEditsById`, `editsByFormat`); ephemeral UI = same hook (`renderBusyMap`, progress, errors); durable state = bundle JSON via `persist-short-package.ts`/`patch-durable-edits.ts`.
**Persistence owner:** channel (`bundle-store.ts` + `json-store.ts` atomic write; CAS in `persist-short-package.ts:64-106`).
**Provider owner:** `src/brain/render/` only — no provider imports elsewhere. **Verified.**
**Timing owner:** final = `scene.voice.durationSeconds` (measured PCM), consumed directly by `prepare-composed-video.ts:136,241`; display = `effective-scene-duration.ts` (client-only).
**Preview owner:** `preview-canvas.tsx` + `preview-synced-draft-av.tsx` (no master clock).
**Final-composition owner:** `render/adapters/ffmpeg-compose-scene.ts` via `render-saved-scene-composed-video/`.

## 3. Manual Route Trace

| Step | Client function | API route | Server use case | Persistence | Returned bundle → client application |
|---|---|---|---|---|---|
| Paste → Fill | `ingestScenePrompt` (`use-scene-ingest-actions.ts:134`) | `POST …/ingest-scene-prompt` | `ingestYouTubeShortScenePrompt` (deterministic parser or gated LLM fallback) | **None** (parse-only) | `applyExtractedToSelectedScene` writes local `sceneEditsById`; CHARACTER merges into local character draft; absent sections preserve prior values |
| Edit | `setSceneEditField` / `setPrimaryCharacter` | — | — | — | Local state only; `dirty` computed vs server package |
| Save Scene | `saveEdits` (`use-save-reset-actions.ts:62`) | `PATCH /api/brain/content/production` | `patchYouTubeShortDurableEdits` → `mergeDurableEdits` + `applyAssetStaleRules` | Atomic JSON write under `package:` lock | `applyReadyBundle` → `seedShortEditors` wholesale reseed |
| Save Character | `saveCharacter` (`:229`) | same PATCH (character + folded scene patches) | same | same | same |
| Generate Image | `validateImageRender` (dirty-guarded) | `POST …/render-scene-image` | `renderYouTubeShortSavedSceneImage` (prepare → queued/running CAS → provider → hash re-check → persist) | CAS persists | Bundle applied on success and failure |
| Generate Voice | `generateSceneVoice` (dirty-guarded) | `POST …/render-scene-voice` | `renderYouTubeShortSavedSceneVoice` (measured PCM duration persisted) | CAS persists | same |
| Generate Motion | `generateSceneVideo` (dirty-guarded + needs durable still) | `POST …/render-scene-video` | `renderYouTubeShortSavedSceneVideo` (Veo duration = voice→[4,6,8] bucket) | CAS persists | same |
| Create Scene MP4 | `composeSceneMp4` (dirty-guarded + still + voice w/ duration) | `POST …/render-scene-composed-video` | `renderYouTubeShortSavedSceneComposedVideo` (stale/drift gates → FFmpeg → preflight decode → upload) | CAS persists | same |
| Generate Complete Scene | `generateCompleteScene` (`use-scene-full-generate.ts:129`) | up to 5 sequential calls: PATCH → image → voice → video → compose | same per-stage use cases; reuse decided by client planner | per-stage CAS | `applyReadyBundle` after **every** stage; stepper progress |
| Reset Studio | `resetStudioCleanSlateAction` | PATCH `{resetCleanSlate:true}` | `resetShortPackageToCleanSlate` (fresh scene IDs, generation bump) | atomic write | Reseed + `clearStudioEphemeral`; hint selects first scene |
| Reload | `useStudioBundle` effects | `GET …/production` | `getContentBundle` (fresh disk read, no cache) | — | `seedShortEditors`; `promptMode` re-derived from durable edits |

## 4. Findings by Severity

### Critical

**C-1 — Repository gates are red right now, caused by leftover debug/scratch artifacts.**
Evidence status: **Verified** (executed). Affected: `src/brain/channels/youtube-short/patch-durable-edits.ts:217-312,346-373`; `src/components/dashboard/content/hooks/use-atom-content-studio/seed-short-editors.ts:47-74` + call sites in `use-scene-ingest-actions.ts`, `use-save-reset-actions.ts`, `scene-asset-panel.tsx:71-108`; `scripts/_smoke-compose-pad-voice.ts` (untracked).
Failure: `npm run lint` fails (1 error — `react-hooks/immutability` from the debug block's `globalThis` mutation); `npm run typecheck` fails (1 error — TS2353 in the untracked smoke script). Separately, the server PATCH path performs `appendFileSync("debug-f7b727.log")` + fire-and-forget POST to `http://127.0.0.1:7465/ingest/…` **on every save**, including during `npm test`.
Recommended action: remove or env-gate all f7b727 instrumentation (client + server); fix or exclude the smoke script; delete `debug-f7b727.log` artifacts **only with user approval** (repo rule). Confidence: high. **Blocks Scene 2: yes** (gates must be green before new work per repo quality rules).

### High

**H-1 — Stale-mark clobbering on mid-flight edits (voice/video/compose).** **Verified.**
Files: `patch-durable-edits.ts:200-210` (edits don't bump `studioGeneration`), `persist-scene-voice.ts` / `persist-scene-video.ts` / `persist-composed-video.ts` (no content re-check), contrast `render-saved-scene-image/apply-stale-or-final.ts:75-132`.
Failure: save narration N2 while TTS(N1) runs → stale marker from the save is overwritten by `succeeded`(N1). Backstop: compose's narration-drift gate (`prepare-composed-video.ts:182-193`) prevents a wrong MP4, but state misreports freshness. Action: bump `studioGeneration` on durable edits (simplest, one-line semantic change + cascade review) or port the image hash re-check to the other three persists. **Blocks Scene 2: yes (CP2).**

**H-2 — Silent local draft loss on unguarded server-bundle applications.** **Verified.**
Files: `seed-short-editors.ts:112-165` (wholesale replace, no dirty check); unguarded triggers: `studio-scene-actions.ts:21-127` (Add/Remove/Reset-scene), `use-assemble-final-short.ts:31-69`, `use-studio-bundle.ts:244-256` (Regen).
Failure: unsaved scene drafts on **all** scenes are discarded with no confirm and no error. Action: dirty guard or confirm dialog on those five paths (Save-gated renders already guard). **Blocks Scene 2: yes (CP4, cheap).**

**H-3 — Reuse planner voice-duration blind spot → late compose failure.** **Verified.**
Files: `plan-scene-full-generate.ts:73-78` (voice reuse checks status+URL+script+direction, **not** `durationSeconds`); server gate requires duration>0 (`prepare-composed-video.ts:150-167`); readiness agrees (`compute-scene-readiness.ts:159-165`).
Failure: a reused-but-durationless voice lets the chain burn image/voice/veo calls, then compose 422s at the end. Action: planner voice reuse must require `durationSeconds>0`. **Blocks Scene 2: yes (CP3).**

**H-4 — Clear-during-render resurrection.** **Verified.**
Files: `clear-saved-scene-voice.ts:37-53` / `clear-saved-scene-video.ts:37-53` (no step lock, no generation bump; delete ImageKit file then CAS-remove slot). An in-flight render's final persist passes CAS and recreates the slot pointing at a deleted file — dangling `assetUrl` with `succeeded`. Action: clears take the step lock or bump generation. **Blocks Scene 2: yes (CP2).**

**H-5 — `resetToGenerated` / per-scene reset don't trip the render CAS.** **Verified.**
Files: `patch-durable-edits.ts:163-179` (no `nextStudioGeneration` on these paths; contrast clean slate at `:159-162` + `reset-clean-slate.ts:117`). Late renders land on reset scenes. Action: bump generation on all reset flavors. **Blocks Scene 2: yes (CP2).**

**H-6 — Draft preview semantics diverge from final composition.** **Verified.**
Files: `preview-synced-draft-av.tsx:64-103` (event mirroring, no master clock, first-end stops both) vs `ffmpeg-compose-scene.ts:233-237` (`tpad=stop_mode=clone` pad to voice duration). Also: header clock uses planned `pkg.durationSeconds` that never updates from voice (`preview-canvas.tsx:183-186`); "Visual preview · draft" label persists over the final MP4 (`:148-152`); no `timeupdate` drift correction. Action: voice-authoritative draft playback (voice continues; video parks on last frame) + clock/label fixes. **Blocks Scene 2: no, but fix before trusting preview for approvals (CP4).**

**H-7 — 28 test files (151 tests) pass but are unwired from `npm test`.** **Verified** (executed: 151/151 pass directly).
Includes parser matrix, reset-clean-slate, voice/video/composed render tests, planner, duration policy, FFmpeg resolver, Gemini voice, ingest-apply. The default gate is blind to most Manual-route contracts. Action: wire into `npm test` (or a dedicated lane script). **Blocks Scene 2: yes (CP1) — cheap.**

### Medium

- **M-1 — Veo poll budget (60×10s=600s) exceeds route `maxDuration=300`.** **Verified** (`veo-video-generate.ts:51-52,131-141`; `render-scene-video/route.ts:14-15`). Stranded `running` risk under serverless kill; mitigated in dev by timeout-recovery to `failed` on next prepare. **Blocks: no (CP5).**
- **M-2 — Duplicate execution / no idempotency.** Same-process double-submit serializes then re-executes (new provider call, new file); cross-process race window. **Verified** (`render-step-lock.ts`, `prepare-scene-render.ts:122-132`, `imagekit-video-upload.ts:35,139`). Cost risk. **Blocks: no (CP5/CP6).**
- **M-3 — Character-sheet typing never enters studio state.** **Verified** (inputs call sheet-local `update()` only, `character-profile-sheet.tsx:153,206,220`; `onSave(draft)` does persist). No dirty signal; close-without-save silently discards. **Blocks: no (CP4).**
- **M-4 — Complete-scene eligibility duplicated** between `asset-action-state.ts:275-285` and the handler guard `use-scene-full-generate.ts:130-163` — consistent today, drift-prone. Also OST not required by the gate though `manualScenePromptComplete` requires it (chain completes; checklist then shows Prompt missing). **Verified.** **Blocks: no (CP3).**
- **M-5 — PATCH has no client revision precondition.** **Verified** (`patch-durable-edits.ts:43-55`). A stale client can repopulate package-level fields after a clean-slate reset; scene edits to dead IDs become orphan `durableEdits` entries (no existence check, `durable-edits.ts:97-156`). **Blocks: no (CP5).**
- **M-6 — `produceContentBundle` (POST) runs outside the package lock.** **Verified** (`produce-content-bundle.ts` imports no lock; read at `:123-125`, write at `:267`). Lost-update window vs concurrent PATCH. Also produce persist failure is swallowed into `ok:true` (`:266-270`). Single-lane evidence, corroborated by lane review. **Blocks: no (CP5).**
- **M-7 — No retries/backoff in any provider adapter; Veo errors untranslated; `retryable:true` hardcoded.** **Verified** (`veo-video-generate.ts:131-155`; `render-saved-scene-video.ts:189-232`). Manual-retry design is documented; acceptable for dev, note for hardening. **Blocks: no (defer).**
- **M-8 — `MM_VIDEO_DURATION_SECONDS` bypasses the [4,6,8] clamp.** **Verified** (`generate-video.ts:81-86,153,211-224`). Unvalidated env can send out-of-set durations. **Blocks: no (CP5).**
- **M-9 — Ingest-vs-save validation mismatch.** **Verified:** reserved section headers inside a durable visualPrompt pass ingest but fail PATCH (`validate-format-package.ts:23-29` via `visual-prompt-section-headers.ts`); error formats differ across the three validators. **Blocks: no (CP3).**
- **M-10 — Observability: 8 of 11 operator questions NOT LOGGED** (model called, duration requested/returned, reuse decisions, stale reasons, FFmpeg binary chosen, orchestration stop point, superseded responses). The only instrumentation is the temporary debug block. **Verified** (exhaustive grep). **Blocks: no (CP5).**
- **M-11 — Multi-scene paste concatenates.** **Verified:** repeated section headers merge into one body (`parse-labeled-scene-prompt.ts:119,141`); the parser is single-scene. Relevant the moment Scene 2 briefs are pasted as one document. **Blocks: no, but operators must paste per-scene (CP3 note).**

### Low

- **L-1 — [4,6,8] Veo duration set is hard-coded, global, not model/mode-keyed; currency Not verified** (SDK `@google/genai` typings declare `durationSeconds?: number` without constraints; no vendored provider docs). Silent-drift risk. (`generate-video.ts:13-22`.)
- **L-2 — Veo reported duration is echoed from request config, not measured** (`veo-video-generate.ts:166-169`); compose re-probes the real file, so downstream math is safe.
- **L-3 — ffprobe effectively absent by default** (ffmpeg-static ships no ffprobe; sibling-only resolver; `MM_FFPROBE_PATH` undocumented in `.env.example`) → "ffprobe JSON preflight" silently degrades to stderr parsing. Duplicate duration regexes (`ffmpeg-compose-scene.ts:99-108` vs `media-preflight/parse-ffmpeg-stderr.ts:4-16`).
- **L-4 — Server video gate accepts a stale still URL** (`prepare-scene-video.ts:66-78` requires URL only; stale keeps URL). Masked in complete-scene flow by planner cascade; reachable via direct API. 
- **L-5 — Orphan durableEdits scene entries** (no scene-ID existence check on edits) and **silent corrupt-bundle load** (invalid JSON → 404 "produce first", `bundle-store.ts:35-45`).
- **L-6 — 403 responses carry `short_*.unauthenticated` code** (status correct, code wrong; e.g. `render-scene-video/route.ts:51-59`).
- **L-7 — Whitespace-only strings pass schemas** (no trim normalization) — readiness treats them as missing, so effect is display-level only.
- **L-8 — ImageKit orphans on reset/retry** (unique filenames; deletes only cover currently-referenced file).
- **L-9 — `queued` status exists only for image** (voice/video/composed jump to `running`) — harmless asymmetry.
- **L-10 — Compose keeps source fps; 30fps enforced only at final concat** (`ffmpeg-compose-scene.ts` vs `ffmpeg-concat-scenes.ts:130-136`).

### Informational

- **I-1 — Prior-audit reconciliation** (see §18): several P0/P1 findings from the same-day prior audit are already fixed in this tree.
- **I-2 — Lane conflict resolved:** clear-voice/video **are** API-reachable via `DELETE` on the render routes (`render-scene-voice/route.ts:188`, `render-scene-video/route.ts:190`); one lane's contrary claim was re-traced and corrected.
- **I-3 — Reset clean slate is not idempotent in IDs** (fresh `sm_<hex>` each call, `studioGeneration` bumps) — safe to repeat; test-locked.
- **I-4 — Complete Scene saves ALL dirty scenes**, not just the selected one (`buildScenePatches` over the whole package). Side effect to document, not a bug.
- **I-5 — `workingScene` updates between asset stages are dead stores** (`use-scene-full-generate.ts:304,330,356`); per-stage freshness is enforced server-side instead.

## 5. Duplicate and Redundant Code Inventory

| Suspected duplicate | File A | File B | Runtime use | Behavioral difference | Risk | Recommendation |
|---|---|---|---|---|---|---|
| Veo prompt composer | `channels/youtube-short/compose-effective-veo-prompt.ts` | `content-studio/compose-effective-veo-prompt.ts` | Both imported | **None — A is a pure re-export of B** | None | Keep both; responsibilities are distinct (alias for import ergonomics) — or rename for clarity later |
| OST layout | deleted `channels/.../on-screen-text-layout.ts` | `content-studio/on-screen-text-layout.ts` | Single survivor, all importers traced | n/a | None | Resolved already; no action |
| Scene-prompt parsers | `parse-labeled-scene-prompt.ts` | LLM extract in `ingest-scene-prompt.ts` | Gated fallback, never both per paste | Deterministic = exact text + CHARACTER; LLM = rewrites, no character | Low (documented gate) | Keep both; responsibilities are distinct |
| Duration "voice wins" | `effective-scene-duration.ts` (client) | direct `voice.durationSeconds` reads (server) | Both | Default fallback only exists client-side | Low | Consolidate shared pure logic — defer (CP6) |
| FFmpeg duration regex | `ffmpeg-compose-scene.ts:99-108` | `media-preflight/parse-ffmpeg-stderr.ts:4-16` | Both | Nearly identical | Low | Consolidate shared pure logic — defer |
| Complete-scene eligibility | `asset-action-state.ts:275-285` | `use-scene-full-generate.ts:130-163` | Both | Consistent today | Drift | Consolidate into one exported predicate (CP3) |
| Reuse vs readiness | `plan-scene-full-generate.ts` | `compute-scene-readiness.ts` | Different consumers | Different status sets + duration rule | Medium (H-3) | Align contracts; keep separate functions (CP3) |
| Image generation | `render/generate-image.ts` (stub) | `render-media.ts` + `live-image-adapter.ts` (live path) | Stub idle, zero prod callers | Stub-only | Misleading | Retire one after reachability proof (proof: only test references) — **needs delete approval** |
| JSON2Video | `render/compile-json2video.ts` | — | Zero callers | Dry-run only | None at runtime | Retire after reachability proof or document as planned — defer |
| `toGeneratedVoiceSummary` | `generate-voice.ts:211-221` | — | Zero callers | — | None | Remove unreachable file/export after test coverage — defer, needs approval |
| `defaultLiveImageAdapter` | `live-image-adapter.ts:154` | factory `createLiveImageAdapter` | Factory used | — | None | Remove unreachable export — defer |
| `@imagekit/nodejs` dep | `package.json:78` | raw-fetch upload helpers | SDK unused | — | None | Remove dependency after grep proof — defer |
| `applySceneCount` | `use-atom-content-studio.ts:81,151` | `addShortScene`/`removeShortScene` | Unwired in UI (test-only) | — | None | Retire or wire deliberately — defer |
| Debug instrumentation | client `studioAgentLog` | server DBG block | Live on every save/seed/readiness | — | **Active harm** | Remove/env-gate now (CP1) |
| `renderMedia` adapter contract | `render-media.ts`/`resolve-render-adapter.ts` | direct `generateVoice`/`generateVideo` calls | Image-only usage | Two styles of provider invocation | Low | Keep; note asymmetry — needs more evidence before unifying |

No duplicate: labeled parsers (one), image composer (one), readiness (one function, two consumers), bundle stores (one), FFmpeg resolvers (one ffmpeg + one minimal ffprobe), API routes (no overlapping mutations), scene-save flows (one), reset implementations (one clean-slate + two baseline resets with distinct semantics), editor seeders (one).

## 6. Overengineering and Complexity Inventory

| File | Responsibility | ~Lines | Complexity issue | Demonstrated impact | Recommendation | Now vs later |
|---|---|---|---|---|---|---|
| `patch-durable-edits.ts` | PATCH orchestration | 385 | Live debug block = side effects on hot path | lint red + fs/network per save | Remove debug block | **Now (CP1)** |
| `use-scene-full-generate.ts` | Complete-scene orchestration | ~440 | Client orchestration + duplicated eligibility + dead stores | M-4, I-5 | Extract shared eligibility predicate; dead-store cleanup with server-orchestration deferral | CP3 now; orchestration later |
| `preview-canvas.tsx` | Preview surface | ~500 | 11 duration surfaces; decorative fake scrubber (hardcoded `0:02`, 18% bar) | Clock contradictions (H-6) | Rationalize clocks; drop or make scrubber real | CP4 |
| `parse-labeled-scene-prompt.ts` | Parser+validator | 470 | Large but cohesive (grammar + diagnostics) | None | Keep as-is | — |
| `compute-scene-readiness.ts` + `plan-scene-full-generate.ts` | Readiness / reuse | 230+140 | Contract divergence | H-3 | Align contracts, don't merge | CP3 |
| Three validators (parse-validate / ingest zod / save-time validate) | Field validation | — | Reserved-header rule only at save | M-9 | Apply reserved-header check at ingest too | CP3 |
| `render-media.ts` adapter layer | Provider-neutral image adapter | ~120 | Only image uses it | None harmful | Keep; revisit if voice/video need neutrality | Later |
| Idle modules (see §5) | various | — | Dead weight | Confusion | Retire with proofs | Later (needs delete approval) |

Files >300 lines in scope were reviewed; size is predominantly schema/data declarations or cohesive logic, not mixed responsibilities. No split recommended on line count alone.

## 7. Ownership Violations

Against the locked direction (UI → API → channel → renderer → provider):

1. **Verified inversion (shared → feature):** `content-studio/compute-scene-readiness.ts:5-15` imports `@/brain/channels/youtube-short/asset-stale-rules`, `package-assembly-fingerprint`, `in-flight-guard`. Content-studio (shared) depends on channel internals. Impact: moderate (couples shared layer to one channel; blocks treating content-studio as channel-agnostic). Fix: move these Short-specific rule modules under the channel (they are only used for Shorts) or invert the dependency — CP3/CP6.
2. **Verified gray zone (UI → domain modules):** Studio hooks import client-safe pure modules from `content-studio` (`plan-scene-full-generate`, `compute-scene-readiness`) and the channel's `effective-scene-duration` (via content-studio re-export). These are deliberately client-safe (no node APIs). Acceptable shared-contract usage; document it as the intended pattern.
3. **Verified deviation (UI owns orchestration):** the complete-scene pipeline is sequenced in a React hook. UI must not own "server-only orchestration" per the locked model; today it owns *multi-step* orchestration. Deliberate dev-milestone choice; remediation = server orchestration endpoint (deferred, CP6).
4. **No violations found:** UI never imports provider SDKs, server stores, renderer adapters, or channel server services (grep-verified across `src/components/dashboard/content/`). Renderer never imports React/UI/channel persistence. Channel never calls providers directly (goes through `render/`).

## 8. Persistence and State Safety

- **Source of truth:** bundle JSON (`data/runtime/production-bundles/<atomId>_r<rev>.json`) for all scene/character/prompt content; atom repo for revision/approval only. **Verified.**
- **Merge precedence:** `durableEdits > generatedBaseline > current scene card` per field (`durable-edits.ts:53-63`); sparse merges are sibling-safe (per-scene, per-field). **Verified + tested.**
- **Empty vs absent:** absent = keep; `""` = explicit set (scene fields); `""` rejected for package-level prompt fields (`min(1)`); whitespace passes schemas (L-7). **Verified.**
- **Dirty drafts:** local-only until save; `seedShortEditors` reseeds wholesale (H-2). Save Character folds dirty scene drafts into its own PATCH — cannot erase them. **Verified.**
- **Partial saves:** cannot clobber siblings; can create orphan entries for dead scene IDs (L-5). **Verified.**
- **Reload:** always fresh disk read; Manual mode re-derived from presence of durable edits. **Verified.**
- **Reset:** clean slate = 2 fresh-ID empty scenes + generation bump + media/character/finalShort omitted; sibling YouTube Video data untouched (different package). **Verified + tested.**
- **Stale-write protection:** CAS on `atomRevision`+`studioGeneration`+scene existence for render persists (409 on mismatch); PATCH itself has no revision precondition (M-5); POST produce outside the lock (M-6). **Verified.**
- **Race conditions:** three timelines traced (§4 H-1/H-4/H-5, M-2): clean-slate-during-render is safe (orphan upload only); edit-during-render and clear-during-render are not.

## 9. Generation Pipeline Health

- **Image:** strongest pipeline — queued+running CAS, content-hash re-check after provider (`apply-stale-or-final.ts`), prompt-hash/requestId provenance, normalized provider errors, 9:16 enforcement. **Verified.**
- **Voice:** narration-only TTS input; Voice Direction as style lines (never spoken; Gemini branch only — OpenAI branch drops it); measured PCM duration persisted (`pcm-to-wav.ts`); **no hash re-check** (H-1). **Verified.**
- **Motion:** Veo i2v with inline still bytes; duration = voice→[4,6,8] bucket (hard-coded set, L-1); reported duration echoed not measured (L-2); stale-still URL accepted by server gate (L-4); poll budget > route budget (M-1). **Verified.**
- **Composed:** strict gates (stale/missing still/voice/motion + narration-drift 422); voice duration sole output authority; `tpad` freeze-frame hold; preflight decode + dimensions; upload; **never regenerates assets**. **Verified.**
- **Individual controls:** dirty-guarded, always regenerate, share 100% of server preparation logic with Complete Scene. **Verified.**
- **Complete Scene:** saves first when dirty (post-save re-plan), strictly sequential, applies each returned bundle, fails at the correct stage; planner blind spots H-3/M-4. **Verified.**

## 10. Timing and Preview Health

- **Voice timing authority:** final = measured `scene.voice.durationSeconds`; compose output `-t` = voice; persisted duration = post-hoc probe of composed output when available. **Verified.**
- **Veo duration selection:** single selector `chooseSupportedVeoDuration` (smallest of [4,6,8] ≥ voice, else 8); hard-coded set, env-bypass (M-8), currency Not verified (L-1). **Verified in code.**
- **Motion duration:** raw clip probed during compose (`ffmpeg -i`), pad = voice−motion when >0.01s.
- **Final hold:** `tpad=stop_mode=clone` — freeze-frame clone, never a loop. **Verified.**
- **Preview behavior:** no master clock; first-end-stops-both (min semantics); raw-motion-only mode loops; composed mode = the real MP4; 11 duration surfaces with 3 contradictions (H-6). **Verified.**
- **20-second scene behavior (today):** one 8s Veo clip + 12s frozen last frame + full 20s narration under title overlay. **No** extension, multi-clip, concatenation-within-scene, or scene-splitting code exists — not even scaffolded (SDK surface unused). **Verified.**

## 11. Test and Observability Coverage

**Executed this audit (exact results):**

| Command | Result |
|---|---|
| `npm test` (`node --import tsx --test <107 files>` + 5 `.mjs` suites) | **690 pass / 0 fail / 0 skip** (54.4s) + **30/30** mjs checks — exit 0 |
| 28 unwired test files run directly | **151 pass / 0 fail / 0 skip** (12.7s) |
| `npm run typecheck` | **FAIL — 1 error** (`scripts/_smoke-compose-pad-voice.ts(106,17)` TS2353) |
| `npm run lint` | **FAIL — 1 error, 4 warnings** (error = debug-block `globalThis` mutation) |

**Contract coverage:** 22 of 26 required contracts covered (some only by unwired files); 4 **partial**: Complete-Scene step order (source-regex only), no-provider-parallelism (hook level untested), `tpad` final-frame-hold filter string (no assertion), draft-preview motion-ended behavior (source-regex only).
**Missing logging:** 8/11 operator questions NOT LOGGED (§4 M-10). **Recommended structured events** (lengths/hashes/IDs only): `studio.render.step`, `studio.asset.reuse`, `studio.asset.stale`, `studio.ffmpeg.resolve`, `studio.persist.conflict`, `studio.patch.applied`.

## 12. Recommended Folder Organization

**Current structure is healthy — no reorganization required.** Justified, evidence-backed adjustments only (all deferrable unless noted):

1. **Move Short-specific rule modules out of content-studio** (`compute-scene-readiness.ts`, `plan-scene-full-generate.ts` — both are Short-only and readiness already imports channel internals) → `src/brain/channels/youtube-short/` with a client-safe re-export. Reason: resolves the §7 inversion. Risk: ~6 import updates (UI hooks + content-studio index). Tests: readiness/planner suites. **Defer to CP3/CP6.**
2. **Retire proven-idle modules** (`render/generate-image.ts` stub, `compile-json2video.ts`, `toGeneratedVoiceSummary`, `defaultLiveImageAdapter`, UI `applySceneCount`, `@imagekit/nodejs` dep) — reachability proofs in §5. **Requires explicit delete approval; defer.**
3. **Consolidate FFmpeg duration parsing + probe helpers** into `media-preflight/`. Low risk. **Defer.**
4. No other moves. Do not split `parse-labeled-scene-prompt.ts` or `preview-canvas.tsx` on size; cohesion is acceptable (fix the scrubber/clocks instead).

## 13. Prioritized Remediation Plan

**Must fix before Scene 2**

- **CP1 — Green gates + debug excision.** Problem: C-1, H-7. Files: `patch-durable-edits.ts`, `seed-short-editors.ts`, `use-scene-ingest-actions.ts`, `use-save-reset-actions.ts`, `scene-asset-panel.tsx`, `scripts/_smoke-compose-pad-voice.ts`, `package.json` (test list). Proof: `npm run lint`, `npm run typecheck`, `npm test` all exit 0 with 28 files wired in. Rollback: single commit revert. Must not change: any runtime behavior of save/seed.
- **CP2 — Stale-write closure.** Problem: H-1, H-4, H-5. Files: `patch-durable-edits.ts` (bump `studioGeneration` on edits + both baseline resets), `clear-saved-scene-{voice,video}.ts` (step lock or generation bump), optionally `persist-scene-{voice,video}.ts`/`persist-composed-video.ts` (hash re-check). Proof: new unit tests — mid-flight narration save leaves voice `stale`; clear-during-render cannot resurrect; late persist after `resetToGenerated` 409s. Rollback: revert generation-bump lines. Must not change: merge semantics, stale-flag rules, CAS keys.
- **CP3 — Planner/readiness/eligibility alignment.** Problem: H-3, M-4, M-9, §7 inversion (optional move). Files: `plan-scene-full-generate.ts` (voice reuse requires duration>0; align status policy), one exported eligibility predicate consumed by both button and handler, reserved-header check at ingest. Proof: planner unit tests (durationless voice → voice=generate), ingest reserved-header test. Rollback: independent. Must not change: reuse-by-provenance model.

**Should fix before multi-scene assembly**

- **CP4 — Preview truthfulness + draft-loss guards.** H-2, H-6, M-3: voice-authoritative draft playback, clock/label fixes, dirty guards/confirms on Add/Remove/Reset-scene/Assemble/Regen, Character-sheet dirty propagation. Proof: component tests for playback end behavior + guard blocks; manual Proof E.
- **CP5 — Ops hardening.** M-1 (poll≤route budget), M-5 (PATCH expected-revision), M-6 (produce under lock + fail-loud persist), M-8 (env duration clamp), M-10 (six structured events), L-3 (document `MM_FFPROBE_PATH` or add `ffprobe-static`), L-4 (server video gate requires current still).

**Can defer**

- **CP6 — Durable execution & cleanup.** Server-side complete-scene endpoint with run record; idempotency keys; ImageKit orphan sweeper; idle-module retirement (with approvals); content-studio move; ffmpeg helper consolidation; multi-clip/>8s strategy (needs product decision: extension vs multi-beat vs split); HTTP route smoke tests; Neon bundle store (production-only concern).

Each checkpoint is independently committable and revertible; no checkpoint requires another's completion except CP3's optional module move (after CP2 lands).

## 14. Files Reviewed

~140 files across: `src/brain/channels/youtube-short/**` (all render pipelines, draft schema, durable-edits, patch, ingest, parser, composers, stale-rules, in-flight-guard, reset, scene-structure, persist, locks, effective-scene-duration + 16 test files); `src/brain/render/**` (generate-video/voice, adapters/*, media-preflight/*, compose/concat, resolvers + tests); `src/brain/content-studio/**` (schemas, bundle-store, readiness, planner, OST layout, Veo composer, produce-content-bundle); `src/components/dashboard/content/**` (content-studio shell, studio/* components, all `use-atom-content-studio` hooks, studio-production-api clients + tests); `src/app/api/brain/content/production/**` (all 8 route files); `src/brain/store/*` (json-store, write-lock, atom repositories); `package.json`, `.env.example`, `node_modules/@google/genai` typings, `node_modules/ffmpeg-static` listing; `project-knowledge/**` canonical docs + prior audit; `scripts/verify-*.ts`, `scripts/_smoke-*.ts` (read-only); `data/fixtures/scene1-master-prompt-labeled.txt`.

## 15. Files Not Reviewed (and resulting uncertainty)

- `assemble-final-short/*` internals beyond fingerprint/preflight (final assembly is out of the Manual-scene scope boundary) — low uncertainty for scene work.
- `src/brain/atom/**` beyond bundle references — atom generation is upstream of the audited route.
- Live provider behavior (real Gemini/Veo/TTS/ImageKit HTTP) — **Blocked** by audit constraints; all provider statements are code-level.
- Production `NODE_ENV` deploy behavior, serverless kill behavior — **Not verified** (dev-only store by design).
- `data/runtime/production-bundles/*.json` live instances (no persisted bundle was inspected as data) — Proof A remains.
- Duplication-inventory lane (Agent 8) supplementary sweep was still completing at report time; §5 is built from cross-lane evidence and may be refined by its final pass.

## 16. Tests

See §11. Commands run: `npm test` (690/690 + 30/30), direct run of 28 unwired files (151/151), `npm run typecheck` (1 error), `npm run lint` (1 error / 4 warnings). No live providers called; all test runs used existing mocks. Environment: Windows, Node v24, tsx + node:test.

## 17. Remaining Limitations

- Code inspection cannot prove live provider success; no Gemini/Veo/TTS/ImageKit call was made.
- Emotional voice performance requires human listening.
- Character continuity remains text-guided unless provider reference-image injection exists (it does not in this tree — SDK surface unused).
- Direct motion duration is provider/model/request specific; the [4,6,8] set's currency is **Not verified** against the live API.
- Long narration may require multiple visual beats or extension — no such path exists today (one clip + hold).
- Final multi-scene Short assembly remains out of scope.
- No deletion or refactor should occur before reachability is proven (§5 proofs provided; deletions additionally require explicit user approval per repo rule).

## 18. Prior-Diagnosis Reconciliation (skeptical re-check of the same-day prior audit)

| Prior finding | Status in current tree | Fresh evidence |
|---|---|---|
| F-002 OST does not invalidate composed MP4 (P0) | **Fixed** | `asset-stale-rules/flags.ts:9,32-38` marks composed stale on OST change; readiness `composedProvenanceOk` checks `onScreenTextUsed`; preview shows "Outdated — Recompose required" banner (`preview-canvas.tsx:190-198`) |
| F-005 no in-flight lock (P1) | **Fixed (process-local)** | `render-step-lock.ts` + `in-flight-guard.ts` (409 within window; timeout recovery) — duplicate *execution* remains (M-2) |
| F-008 no decode/integrity validation (P1) | **Partially fixed** | `media-preflight/` ffprobe+decode pass on composed + final (`render-saved-scene-composed-video.ts:144-153`); per-scene post-upload URL check still absent; ffprobe absent by default (L-3) |
| F-013 stale assets shown as Ready (P2) | **Fixed** | provenance soft-compare in `compute-scene-readiness.ts:98-134` + stale statuses surfaced in checklist |
| Claim "9/16 channel tests excluded" | **Updated** | 28 test files unwired (151 tests) — still true in spirit (H-7) |
| F-001 dev-only JSON store (P0) | **Still valid, by design** | `json-store.ts:13-17` throws in production; documented dev milestone — defer (CP6) |
| F-003 client-only orchestration (P1) | **Still valid** | §7.3 — defer (CP6) |
| F-004 poll vs route budget (P1) | **Still valid** | M-1 (CP5) |
| F-010 latent SSRF (P1) | **Still valid, low severity here** | fetch targets are our own persisted ImageKit URLs; routes reject client URLs — L-list |
| 403 mislabeled code | **Still valid** | L-6 |

## 19. Non-Negotiable Questions — Direct Answers

1. **Can Save Character erase unsaved scene prompts?** **No — Verified.** It folds dirty scene drafts into its PATCH (`use-save-reset-actions.ts:259-293`).
2. **Can applyReadyBundle overwrite dirty local drafts?** **Yes — Verified.** Wholesale reseed, no dirty guard (`seed-short-editors.ts:112-165`); guarded on save/render paths, unguarded on Add/Remove/Reset-scene/Assemble/Regen.
3. **Can Generate Complete Scene use stale pre-save closures?** **No — Verified.** Deps arrays complete; render requests carry IDs only; servers read durable state.
4. **Does Generate Complete Scene save before provider work?** **Yes, when dirty — Verified** (`needsSave` gate, post-save re-plan).
5. **Are providers called sequentially?** **Yes — Verified** (5 awaits; no `Promise.all`).
6. **Do individual controls and Complete Scene share preparation logic?** **Server: 100% shared — Verified.** Client wrappers differ deliberately (dirty-block vs auto-save; no-reuse vs planner).
7. **Is there one prompt-completeness rule?** **Effectively two expressions — Verified:** shared `manualScenePromptComplete` (requires OST) vs the complete-scene gate (doesn't). Aligned enough to function; worth unifying (M-4).
8. **Is there one effective-duration authority?** **Final: yes** (voice duration). Display: duplicate client expression (L-flag).
9. **Is there one Veo duration selector?** **Yes — Verified** (`chooseSupportedVeoDuration`).
10. **Is that selector capability-driven or hard-coded?** **Hard-coded [4,6,8], env-bypassable; currency Not verified** (L-1, M-8).
11. **Does draft preview use voice or motion as its master clock?** **Neither — Verified.** Event mirroring; ends at min(motion, voice) (H-6).
12. **Does final composition loop motion or clone its last frame?** **Clones last frame (`tpad stop_mode=clone`) — Verified.**
13. **Can a completed render write after Reset Studio?** **Clean slate: No (CAS + fresh IDs). `resetToGenerated`/per-scene reset: Yes — Verified** (H-5).
14. **Can two renders race and overwrite each other?** **Same-process: serialized but duplicate-execute; cross-process: race window — Verified** (M-2).
15. **Are stale decisions based on provenance or timestamps?** **Provenance/status-strings — Verified;** timestamps only for interrupted-`running` recovery windows.
16. **Are there duplicate parsers or prompt composers?** **No — Verified** (one parser + gated LLM fallback; one Veo composer with a re-export alias; one image composer).
17. **Are there duplicate FFmpeg resolvers or media probes?** **One ffmpeg resolver + one minimal ffprobe resolver; duplicated duration regex and parallel probe paths — Verified** (L-3).
18. **Are there obsolete routes still reachable?** **No duplicate/obsolete routes — Verified.** Idle code is module-level (§5), not route-level; `applySceneCount` is unwired UI.
19. **Does reset produce the exact claimed number of empty scenes?** **Yes — 2 (`YOUTUBE_SHORT_SCENE_COUNT_MIN`), fresh IDs, empty edits, media omitted — Verified + tested.**
20. **Is the system safe to proceed to Scene 2?** **Healthy with contained repairs — complete CP1–CP3 first.**

---

## 20. Fleet-2 Verification Addendum (2026-08-02, second pass)

Nine independent verification/design lanes re-audited this report adversarially and produced implementation-grade specs. Verdict: **11/12 claim groups confirmed with independent file:line evidence; zero refuted.** This addendum records only corrections, new findings, and validated design decisions.

### 20.1 Severity/correction ledger

| Item | Change | Evidence |
|---|---|---|
| H-3 reframed | **Systemic, not edge-case (F-1).** Default live voice provider (OpenAI, `generate-voice.ts:47-53,201-202`) never measures duration (`:55-80`); succeeded voices are durationless on that path → compose gate 422s forever (`prepare-composed-video.ts:150-167`). Two lanes converged independently. CP3 must pair the planner fix with **server-side duration measurement at voice persist** (`render-saved-scene-voice.ts`, between generate and upload, via existing `media-preflight` probe); else regen→422 loop. | Red-team F-1; CP3 spec §1b |
| H-6 adjusted | **High → Medium** (preview truthfulness, no data loss; report itself said "Blocks Scene 2: no"). | Red-team verdict 7 |
| CP2 test assertion corrected | "Leaves voice `stale`" is unattainable — `markStale` never touches `running` (`asset-stale-rules/internal.ts:2-6,12`). Proof asserts **not-succeeded + new content persisted** instead. | CP2 spec §8 test 6 |
| Clear fix corrected | Clear-during-render fix = **step lock** (same `renderStepLockKey` as the render), NOT a generation bump (package-scoped bump would give a scene-scoped action package-wide blast radius). | CP2 spec §4 |
| §5 `generate-image.ts` refined | The *function* has zero refs anywhere (barrel-only); the *file* is live via `defaultImageProviderConfig` (`connected-system.test.ts:23`). Retire function, keep config. | Dev-max CP7-8; sweep row 8 |

### 20.2 New findings (fleet-2)

- **F-2 (Low–Medium)** — `clear-saved-scene-voice.ts:37-53` / `clear-saved-scene-video.ts:37-53` delete ImageKit storage **before** the CAS persist and don't catch `StalePackagePersistError`: a concurrent package mutation → untyped 500 + dangling `assetUrl` with `succeeded`. Add try/catch mapping to the standard 409 outcome. (CP5)
- **F-3 (Medium)** — Video in-flight window (360s, `in-flight-guard.ts:16`) < Veo poll budget (600s, `veo-video-generate.ts:51-52`): a timed-out retry marks job 1 failed and starts job 2 while job 1 still polls; job 1's late persist passes CAS and overwrites job 2's `running` marker — same-process overlap clobber + double spend. Fix: raise window above poll budget or compare per-attempt tokens at persist. (CP5, pairs with M-1)
- **F-4 (Low)** — `maxDuration` asymmetry: voice/image routes export none (only video/compose/assemble set 300). Dev-irrelevant (`next dev` never enforces); document for deploy. (CP5 docs)
- **F-5 (Low)** — Debug blocks also run inside a React state updater (`seed-short-editors.ts:116-163` — fetch + console.info inside `setSceneEditsById` updater; StrictMode double-invokes → duplicate ingest posts). Same CP1 removal scope; worse framing than "lint error".
- **D-NEW-1..6 (hygiene)** — `formatClock` ×2 with rendering drift (`storyboard.tsx:28-33` pads minutes, `preview-canvas.tsx:29-34` doesn't); image pipeline's local `priorAssetFields` (`persist-scene-render.ts:16-27`) lacks the status gate + `durationSeconds` of the shared helper (`in-flight-guard.ts:94-127`); fetch-wrapper template ×13 in `studio-production-api/*`; render-hook template ×5 (7 callbacks); status-IIFEs ×4 in `asset-action-state.ts` (drifted labels/formats); barrel-on-barrel `studio-production-api.ts` over `studio-production-api/`. (CP7 hygiene batch)
- **Lane-8 inventory adds** — five `@deprecated` root shims fully proven unreachable (safe-delete with approval): `render-saved-scene-video.ts`, `render-saved-scene-voice.ts`, `render-saved-scene-composed-video.ts`, `clear-saved-scene-video.ts`, `render-saved-scene-video-types.ts`. 4-step auth preamble inlined in 5 routes instead of `auth-context.ts`. `defaultUpload`/`sanitizePathSegment` duplicated ×5 ImageKit adapters; ffmpeg helper bodies duplicated in both adapters; server preamble duplicated in 3 modules while `resolve-locked-short-scene.ts` exists. Dead `legacy_handoff` member in `ContentStudioSource` union. (CP7 hygiene batch)

### 20.3 Verified facts (fleet-2, no longer assumptions)

- **Veo capabilities (official Google docs, cited):** `[4,6,8]s` durations correct for 3.1 full AND Lite; 8s single-gen max; 9:16 supported both; audio always-on (no silent/cheaper tier on Gemini API); extension (7s steps, ~148s max) and `referenceImages` are **not available on Lite**; Lite $0.05/s 720p vs full $0.40/s; no deprecation on `veo-3.1-lite-generate-preview`. **Constraint to enforce in code: 8s mandatory at 1080p / with referenceImages / when extending.** L-1 resolved: keep `[4,6,8]`, keep Lite as default.
- **Test-wiring safety:** all 28 orphan tests pass together (151/151, ~15s) and mixed with wired files (214/214) — zero interference, none slow or order-dependent. Exact 135-file `package.json` replacement line produced (held in fleet evidence). **Two untracked fixtures are hard CI dependencies:** `data/fixtures/scene1-master-prompt-labeled.txt` and `assets/fonts/BricolageGrotesque-Bold.ttf` — must be committed. Expected post-wire: **841 pass**.
- **Import graph:** no module-level cycle between content-studio and channel (DAG); heavy bidirectional package coupling confirmed — the §7.1 inversion fix (move `compute-scene-readiness.ts` to channel; 5 importer updates, incl. one source-text test at `content-studio.test.ts:421-427`) is low-risk.
- **CP2 zero-regression proof:** option A (generation bump on content PATCHes + both baseline resets) breaks **zero** existing tests (verified file-by-file against all generation assertions in the suite); also closes the assemble pipeline's late-write hole (§H-1 class bonus).

### 20.4 Validated CP design decisions (fleet-2 specs, all evidence-bound)

- **CP2:** bump `studioGeneration` unconditionally on successful content mutations in `patch-durable-edits.ts` (3 sites: plain edits `:200-210`, `resetToGenerated` `:163-167`, `resetSceneId` `:168-179`) — mirrors existing structure branch `:194-198`. Clears take the step lock. Option B (per-step hash re-check) deferred unless cross-scene over-abort proves wasteful.
- **CP3:** planner voice reuse adds `durationSeconds > 0` (local to voice step); **plus** server-side duration measurement at voice persist with `failed` + `short_voice.duration_unverified` on probe failure. Status policy: strict execution tier (planner/compose: `succeeded`-only), permissive display tier; remove the dry-run URL exemption in readiness (`compute-scene-readiness.ts:79-86`). Unified client-safe predicate `complete-scene-eligibility.ts` in content-studio; **OST required** (parity with `manualScenePromptComplete` — OST is baked into the MP4). Ingest reserved-header 422 at three exit points + optional schema refine routing into the repair loop. Move `compute-scene-readiness.ts` to channel.
- **CP4:** voice-authoritative redesign, flag-based (browser-order-agnostic): add `if (video.ended) return;` to `onVideoPause` (T1); remove `onVideoPlay`/`onVideoSeeked` handlers + listeners (T2/T3); keep `onAudioSeeked` clamp and `onAudioEnded` cut (T4/T5); video `controls={!draftAvSynced}` (T6); `playBothFrom` parks video when target ≥ motion duration (`videoPlays=false` — never `play()` an ended element). Clocks: `effectivePackageDuration` voice-aware sum for the header; label switches "Final scene" vs "Visual preview · draft"; **remove fake scrubber** (`preview-canvas.tsx:376-399`, ~0.5h). Fix W1 sync-lock wedge (settle timeout) and W2 silent drops. Tests: extract pure `sync-plan.ts` (real-import node:test pattern per `effective-scene-duration.test.ts`) + source-regex guards; 8-item browser Proof E checklist quarantined.
- **CP7 (dev-max backlog, ranked):** CP7-1 idempotency short-circuit (opt-in `reuseIfCurrent`, shared `reuse-match.ts` contract client+server); CP7-2 structured studio events (`studio-events.ts` → JSONL, six event kinds, reuse `redactSecrets`); CP7-3 HTTP route smoke tests (direct handler invocation, dev auth bypass default-on in test, JSON store seeded with `atom_test_*`); CP7-4 server orchestration (bundle-persisted run record + `complete-scene` route with start/advance/GET-resume; per-step execution keeps per-route `maxDuration` intact — single in-request orchestrator **rejected** even for dev); CP7-5 ffprobe-static (+ `serverExternalPackages`, `.env.example` docs); CP7-6 atomicity fixes (EPERM retry, tmp cleanup, atomId mismatch assert in `bundle-store.ts`); CP7-7 inversion move; CP7-8 dead-code batch (with caveats per §20.1); CP7-9 ImageKit orphan sweeper (list-only first, `--delete --yes` gated, scans ALL bundle revisions).

### 20.5 Revised ratings (fleet-2 validated)

| Stage | Rating | Basis |
|---|---|---|
| Today (working tree) | **5.5/10** | unchanged — red gates, H-1/H-3/H-4/H-5 live |
| Post CP1–CP5 (fleet-validated specs) | **7.8–8.0/10** | specs now implementation-grade; CP2 zero-regression proven; CP4 flag-based design removes browser-ordering risk |
| Post CP7 dev-max | **≈8.8/10** | orchestration server-side, idempotent renders, route contracts in CI, 11/11 operator questions logged, hygiene closed |
| 9+ | requires | funded live-provider verification pass (runtime Proofs A–F with real Gemini/Veo/TTS/ImageKit) + M-7 retry hardening — dev-scope infrastructure is NOT the blocker |

Plan confidence: **CP1 ~99% · CP2 ~97% · CP3 ~97% · CP4 ~95% (pre-browser) · CP5 ~95% · CP7 ~90%.** Overall remediation confidence: **high 90s** — the remaining uncertainty is deliberately quarantined: browser media-element behavior (Proof E, 8 items) and live-provider proofs (require spend approval).

---

*Report produced under APS `audit-existing-system` evidence contract. Nothing in this audit modified code, called live providers, or started servers. Runtime proofs A–F from the audit brief remain **Blocked** (plan-mode/no live providers) and are scheduled as verification steps inside CP1–CP5.*
