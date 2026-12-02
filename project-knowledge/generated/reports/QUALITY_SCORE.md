<!-- GENERATED FILE: DO NOT EDIT -->
<!-- Source: project-knowledge/scripts/lib/quality-score/write.mjs -->
# QUALITY_SCORE

## Internal Engineering Quality Score

**6.6/10** (`66/100 = 6.6/10`)

> MarketMonth Internal Engineering Quality Score against the project rubric only. Not industry-certified, independently certified, or externally validated.

### Provenance

- Score type: `Internal Engineering Quality Score`
- Rubric version: `2.1.0`
- Rubric file hash: `16cf6a0540c1e5f9`
- Commit SHA: `0da62173e1bba103c5f58ba7f2f2d3064910d379`
- Working tree status: `dirty`
- Git scope: `project-root`
- Commands executed: `npm run typecheck`, `npm run lint`, `npm test`, `knowledge route resolver test`, `guardian + ownership/env/structure collectors`
- Generated from real execution: `yes`
- Probe status: typecheck=`pass` lint=`fail` test=`fail`
- Passed probes: typecheck
- Failed probes: lint, test
- Skipped probes: (none)
- Not-evaluated probes/rules: (none)
- Perfect-score eligible: `no`
- Evaluations complete: `yes`
- Hard knowledge failures: 0
- Soft knowledge warnings: 3
- Visible ignore patterns: `.git, .next, Refrence folder, generated, node_modules, reference-library`
- AI affects official score: `no`

## External Baseline Coverage

- Coverage: **48%**
- External validation status: `Limited`
- External certification: `None`

> This is coverage of recognized engineering practices with executable evidence — not a certification and not merged into the Internal Engineering Quality Score.

## Categories

| Category | Score | /10 | Checks |
|---|---:|---:|---|
| Architecture quality | 20/20 | 10 | PK-QUALITY-001, PK-QUALITY-002, PK-QUALITY-003, PK-QUALITY-063, PK-QUALITY-064, PK-QUALITY-065 |
| File and folder organization | 5/15 | 3.3 | PK-QUALITY-060, PK-QUALITY-061, PK-QUALITY-062 |
| Ownership clarity | 7/15 | 4.7 | PK-QUALITY-004, PK-QUALITY-005 |
| Documentation freshness | 11/15 | 7.3 | PK-QUALITY-020, PK-QUALITY-021, PK-QUALITY-022 |
| Type safety and code quality | 12/15 | 8 | PK-QUALITY-030, PK-QUALITY-031, PK-QUALITY-033, PK-QUALITY-034, PK-QUALITY-032 |
| Testing and verification | 5/10 | 5 | PK-QUALITY-040, PK-QUALITY-041, PK-QUALITY-042, PK-QUALITY-043 |
| Security and configuration | 6/10 | 6 | PK-QUALITY-050, PK-QUALITY-051, PK-QUALITY-052, PK-QUALITY-053 |

## Deductions

### `PK-QUALITY-060` (−6) [`deducted`]

- **Category:** organization
- **Rule:** Source files should stay under the agreed line threshold
- **Why it matters:** Oversized files hide mixed responsibilities.
- **Findings (6):**
  - `src/brain/channels/youtube-short/import-saved-scene-still.ts (582 lines > 500)`
  - `src/brain/channels/youtube-short/render-saved-scene-video/render-saved-scene-video.ts (617 lines > 500)`
  - `src/brain/content-studio/on-screen-text-spec.ts (979 lines > 500)`
  - `src/brain/render/adapters/veo-video-generate.ts (533 lines > 500)`
  - `src/components/dashboard/content/studio/prompt-rail/prompt-field-accordion.tsx (793 lines > 500)`
  - `src/components/dashboard/content/studio/prompt-rail/scene-asset-panel/asset-action-state.ts (529 lines > 500)`

### `PK-QUALITY-062` (−4) [`deducted`]

- **Category:** organization
- **Rule:** Modules should not expose an excessive public surface
- **Why it matters:** Too many exports usually means mixed jobs.
- **Findings (4):**
  - `src/brain/channels/youtube-short/youtube-short-draft.ts (38 export decls > 25)`
  - `src/brain/content-studio/on-screen-text-spec.ts (60 export decls > 25)`
  - `src/brain/render/index.ts (31 export decls > 25)`
  - `src/components/dashboard/content/hooks/use-atom-content-studio/studio-production-api/index.ts (29 export decls > 25)`

### `PK-QUALITY-004` (−8) [`deducted`]

- **Category:** ownership
- **Rule:** Structural src paths must have an owner
- **Why it matters:** Unowned paths drift without a responsible surface.
- **Findings (8):**
  - `src/app/api/media/[...path]/route.ts`
  - `src/styles/content-studio/asset-panel.css`
  - `src/styles/content-studio/onscreen-overlay.css`
  - `src/styles/content-studio/preview-frame.css`
  - `src/styles/content-studio/prompt-rail.css`
  - `src/styles/content-studio/responsive.css`
  - `src/styles/content-studio/shell.css`
  - `src/styles/content-studio/storyboard.css`

### `PK-QUALITY-021` (−4) [`deducted`]

- **Category:** documentation
- **Rule:** CURRENT_STATE last_verified must be within the freshness window
- **Why it matters:** Agents must know what is live vs mocked.
- **Findings (1):**
  - `CURRENT_STATE.md missing last_verified`

### `PK-QUALITY-034` (−3) [`deducted`]

- **Category:** code_quality
- **Rule:** Lint must pass
- **Why it matters:** Lint failures block a perfect code-quality score.
- **Findings (1):**
  - `lint failed (exit 1)`

### `PK-QUALITY-043` (−5) [`deducted`]

- **Category:** testing
- **Rule:** npm test suite must pass
- **Why it matters:** Failing tests block a perfect testing score.
- **Findings (1):**
  - `test failed (exit 1)`

### `PK-QUALITY-051` (−4) [`deducted`]

- **Category:** security
- **Rule:** Referenced process.env keys should appear in .env.example
- **Why it matters:** Undocumented env vars hide required configuration.
- **Findings (9):**
  - `MM_COMPOSE_FONT_FAMILY`
  - `MM_COMPOSE_FONT_FILE`
  - `MM_FFPROBE_PATH`
  - `MM_OST_ANIMATION`
  - `MM_VEO_DAILY_SUBMISSION_BUDGET`
  - `MM_VEO_MIN_START_GAP_MS`
  - `PATH`
  - `PATHEXT`
  - `Path`

## Improvement plan

- **high** `PK-QUALITY-004`: Structural src paths must have an owner
  - `src/app/api/media/[...path]/route.ts`
  - `src/styles/content-studio/asset-panel.css`
  - `src/styles/content-studio/onscreen-overlay.css`
  - `src/styles/content-studio/preview-frame.css`
  - `src/styles/content-studio/prompt-rail.css`
- **high** `PK-QUALITY-060`: Source files should stay under the agreed line threshold
  - `src/brain/channels/youtube-short/import-saved-scene-still.ts (582 lines > 500)`
  - `src/brain/channels/youtube-short/render-saved-scene-video/render-saved-scene-video.ts (617 lines > 500)`
  - `src/brain/content-studio/on-screen-text-spec.ts (979 lines > 500)`
  - `src/brain/render/adapters/veo-video-generate.ts (533 lines > 500)`
  - `src/components/dashboard/content/studio/prompt-rail/prompt-field-accordion.tsx (793 lines > 500)`
- **high** `PK-QUALITY-043`: npm test suite must pass
  - `test failed (exit 1)`
- **high** `PK-QUALITY-062`: Modules should not expose an excessive public surface
  - `src/brain/channels/youtube-short/youtube-short-draft.ts (38 export decls > 25)`
  - `src/brain/content-studio/on-screen-text-spec.ts (60 export decls > 25)`
  - `src/brain/render/index.ts (31 export decls > 25)`
  - `src/components/dashboard/content/hooks/use-atom-content-studio/studio-production-api/index.ts (29 export decls > 25)`
- **high** `PK-QUALITY-021`: CURRENT_STATE last_verified must be within the freshness window
  - `CURRENT_STATE.md missing last_verified`
- **high** `PK-QUALITY-051`: Referenced process.env keys should appear in .env.example
  - `MM_COMPOSE_FONT_FAMILY`
  - `MM_COMPOSE_FONT_FILE`
  - `MM_FFPROBE_PATH`
  - `MM_OST_ANIMATION`
  - `MM_VEO_DAILY_SUBMISSION_BUDGET`
- **medium** `PK-QUALITY-034`: Lint must pass
  - `lint failed (exit 1)`

## AI review (advisory)

AI findings are advisory only and never alter officialScore.

AI influence on official score: **none**.

## Anti-gaming reminder

NOT_EVALUATED and failed probes cannot produce a perfect internal score. External baseline coverage is tracked separately and does not start at 100%.
