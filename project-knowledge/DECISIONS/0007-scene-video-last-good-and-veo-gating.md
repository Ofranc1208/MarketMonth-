---
title: ADR 0007 — Scene motion last-good vs latest Veo attempt
status: accepted
authority: supporting
owner: engineering
last_verified: 2026-08-19
related_paths:
  - src/brain/channels/youtube-short/scene-video-state.ts
  - src/brain/channels/youtube-short/scene-video-last-good.ts
  - src/brain/channels/youtube-short/render-saved-scene-video/
  - src/app/api/brain/content/production/accept-scene-motion/route.ts
  - src/components/dashboard/content/hooks/use-atom-content-studio/use-studio-edit-actions/use-generate-all-scenes.ts
  - src/brain/render/adapters/veo-video-generate.ts
  - src/brain/render/adapters/veo-start-queue.ts
  - src/brain/render/veo-submission-budget.ts
  - src/db/migrations/0009_veo_submissions_daily.sql
  - docs/ai/veo-scene-isolation-playbook.md
  - docs/ai/short-video-retry-drops-prior-clip-2026-08-18.md
---

# ADR 0007 — Scene motion last-good vs latest Veo attempt

## Context

YouTube Short motion is **one still + one motion prompt + one Veo call + one clip per scene**. Compose is per scene. FFmpeg concat runs **once** at the end of the package.

Three defects showed up on the same operator path (`POST /api/brain/content/production/render-scene-video`):

1. A **second consecutive Veo failure** dropped the last good clip pointers because a shared helper only copies assets when the *immediately prior* status is succeeded/stale (`docs/ai/short-video-retry-drops-prior-clip-2026-08-18.md`).
2. HTTP **502** was treated as “Veo is broken” without splitting **wall-clock classes** (fast start fail vs ~42s poll/empty vs quota/rate).
3. A rejected plan would have flattened **any** `assetUrl` onto the current object so Studio showed **Ready** while the latest attempt had failed.

`CURRENT_STATE.md` still labels Veo/JSON2Video as Planned/Mocked in the Mocked list. The adapter is **Partial**: live when `MM_VIDEO_RENDER=live` and `MM_VIDEO_PROVIDER=veo`. This ADR describes the **shell** around that call, not a claim that live Google always succeeds.

## Decision

### Isolation (product invariant)

```text
Generate separately → Protect separately → Compose separately → Assemble once
```

- One click generates **one scene**. Other storyboard scenes are not in the Veo payload.
- Do **not** rewrite FFmpeg assembly to “fix” a single-scene generate failure.
- Do **not** change `priorSucceededAssetFields` globally. Voice / compose / assemble still use it. Video-only last-good lives on `scene.video.lastSuccessfulAsset`.

### Video state split

| Field | Meaning |
|-------|---------|
| `latestAttempt` + flattened `status` / `error` | What just happened |
| `lastSuccessfulAsset` | Last clip that actually succeeded, with still URL/ref + `motionPromptUsed` |

On `running` or `failed`, do **not** copy last-good onto top-level `assetUrl`. Preview and motion **Ready** may still show the last-good clip when provenance matches. Mismatch = Previous / outdated. Latest fail is a banner, not a wipe.

### Operator acceptance of a mismatched clip

Provenance is conservative on purpose: re-uploading the same picture changes the still ref and flags an otherwise-good clip as outdated. `scene.video.operatorAcceptedAsset` records an explicit operator verdict pinned to the still ref/URL and motion prompt it was given.

- `lastSuccessfulMatchesScene` is the single place that consults it, so readiness, the compose gate, and the full-generate planner unblock together. Do not add a parallel check.
- The pin is **scoped**, not a global ignore flag. Editing the still or the motion prompt makes it stop matching and the warning returns.
- A failed retry carries the pin (`carryLastSuccessfulAsset`); a fresh success builds state without it, since the new clip has real provenance.
- Expose it as a labelled button, never as a dismissable status chip — the chip is derived, and hiding it client-side would leave compose returning 422 while the checklist claims Ready.

### Package-level completion

`Build Full Video` walks saved scenes in order, plans each one with `planSceneFullGenerate` against durable state (not local edits), runs only missing steps, then assembles. Sequential, because parallel starts trip the submission gate. First hard failure stops the run and names the scene; finished scenes are kept. Per-scene buttons remain for targeted repair.

### Error taxonomy (HTTP)

| Class | Typical wall-clock | HTTP | Retry |
|-------|-------------------|------|--------|
| Content / safety block | start or after poll | 422 | no |
| Empty generation (`Veo returned no generated video`) | ~poll interval × attempts (often ~42s here) | 422 | one manual retry, then no until `sourceRevision` changes |
| Rate limit | often <2s at start | 429 | yes |
| Quota / daily budget exceeded | start | 429 | no |
| Budget **store** unavailable (missing table, prod fail-closed) | start (~0.5–2s) | 429 | no |
| Download failed | after a clip exists | 502 | yes |
| Provider timeout | poll budget | 504 | yes |
| Everything else | unknown | 502 | yes |

**42 seconds is not clip duration.** Veo clips are 4 / 6 / 8s. Wall-clock is start + polls.

### Gating before `generateVideos`

- Serialize starts ~31–35s (`MM_VEO_MIN_START_GAP_MS`, default 33000). **Polls are not submissions.**
- Daily submission budget (`MM_VEO_DAILY_SUBMISSION_BUDGET`, default 10, Pacific day). Reserve before `generateVideos`. Release only if the start never left the process.
- Key the queue by `sha256(GEMINI_API_KEY)+model`, not a fake global project id.
- If `DATABASE_URL` is set but `veo_submissions_daily` (migration `0009`) is missing: **memory store in non-prod**; **fail-closed in production**. A thrown insert must not classify as provider 502.

## Consequences

- Operators keep a playable last-good clip after a failed retry when the still and motion prompt still match.
- Studio can say Ready (last-good) **and** “latest attempt failed.”
- Fast 502s after adding the budget store are a **store/start** class until proven otherwise. Log `[render-scene-video] failed scene=… status=… code=…`.
- Fast Refresh / `/content` reload storms are **not** Veo.

## Alternatives considered

| Option | Why rejected |
|--------|----------------|
| Flatten any `assetUrl` onto current video | Shows old clips as Ready while the latest attempt failed |
| Change `priorSucceededAssetFields` for all asset kinds | Voice/compose/assemble share it; out of scope |
| Rewrite concat/assemble | Wrong layer; one scene failed, not the stitcher |
| Hard-coded 2 starts / 60s window | Canonical gate is start-gap + daily budget |
| Treat every unknown Error as 502 with no log | Hid missing-table and start-reject causes |
| Dismiss the Outdated chip client-side | Label is derived; the server still returns 422 `short_compose.stale_motion`, so the checklist would lie |
| Global "ignore motion staleness" flag | Hides real still/prompt drift forever; the pin expires with the inputs it approved |

## How to fix (agents)

Follow [`docs/ai/veo-scene-isolation-playbook.md`](../../docs/ai/veo-scene-isolation-playbook.md). Portable pattern (another product): same isolation + last-good vs latest + wall-clock taxonomy — not MarketMonth UI copy.
