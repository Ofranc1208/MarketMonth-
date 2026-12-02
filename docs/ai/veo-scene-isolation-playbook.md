---
title: Veo scene isolation playbook — last-good clips, 502 classes, porting
status: active
authority: supporting
owner: engineering
last_verified: 2026-08-19
related_paths:
  - project-knowledge/DECISIONS/0007-scene-video-last-good-and-veo-gating.md
  - docs/ai/short-video-retry-drops-prior-clip-2026-08-18.md
  - src/brain/channels/youtube-short/scene-video-state.ts
  - src/brain/channels/youtube-short/scene-video-last-good.ts
  - src/brain/render/adapters/veo-video-generate.ts
  - src/brain/render/veo-submission-budget.ts
  - src/db/migrations/0009_veo_submissions_daily.sql
---

# Veo scene isolation playbook

Use this when a scene motion click “fails,” a good clip disappears, or HTTP 502 looks like Google. Canonical decision: [ADR 0007](../project-knowledge/DECISIONS/0007-scene-video-last-good-and-veo-gating.md).

**Philosophy (portable):** generate separately, protect separately, compose separately, assemble once.

---

## 1. What one click is

MarketMonth YouTube Short motion:

| Step | Unit | Owner |
|------|------|--------|
| Generate | One scene = one still + one motion prompt + one `generateVideos` + one clip | `render-saved-scene-video` → `veo-video-generate` |
| Protect | Last-good clip nested; latest attempt on `status` / `error` | `scene-video-state` / `scene-video-last-good` |
| Compose | That scene’s clip + voice + OST | compose path (do not rewrite here to “fix” Veo) |
| Assemble | FFmpeg concat **once** for the package | assemble path |

UI POST body is `{ atomId, formatId: "youtube_short", sceneId }` only. Other storyboard scenes are **not** sent to Veo.

Clip length is **4 | 6 | 8 seconds**. HTTP duration is wall-clock (start + 10s polls), not clip length.

---

## 2. Read the clock before you “fix Veo”

| Wall-clock | Usually means | Typical HTTP after ADR 0007 |
|------------|----------------|-----------------------------|
| **< ~2s** | Failed at or before `generateVideos` start (key, still fetch, budget store, Google start reject) | 429 quota/rate/store, or 502 unknown start |
| **~30s+ wait then work** | Start **queue** gap (`MM_VEO_MIN_START_GAP_MS`, default 33000). Polls after start are extra. | 200 or later failure |
| **~40s (e.g. 42s)** | Start accepted + a few 10s polls then empty/error | 422 empty generation, or 502/504 after poll |
| **Minutes** | Long poll / timeout | 504 |

Do not treat 42s (or a 24s `/content` compile) as “the video is 42 seconds.”

### Fast Refresh / `/content` storm

`Fast Refresh had to perform a full reload due to a runtime error` plus dozens of `GET /content` 200s is a **client HMR crash**, not a batch of Veo jobs. Restart the Next process before clicking Generate again.

---

## 3. Symptom → cause → correct fix

### A. Second failed Generate wipes the good clip

**Issue:** `priorSucceededAssetFields` only copies URLs when prior `status` is succeeded/stale. Second fail → `{}` → pointers gone; file still on disk.

**Wrong:** Flatten any leftover `assetUrl` onto the current object (Studio shows Ready while latest failed). Change the shared helper for voice/compose/assemble.

**Correct:** Nested `scene.video.lastSuccessfulAsset` + `latestAttempt`. Hydrate old succeeded/stale URLs. Ready only if still URL/ref and `motionPromptUsed` match. Mismatch = Previous. Do not copy last-good onto top-level `assetUrl` while `running`/`failed`.

Incident: [`short-video-retry-drops-prior-clip-2026-08-18.md`](./short-video-retry-drops-prior-clip-2026-08-18.md) (resolved by ADR 0007).

### B. `POST .../render-scene-video 502` in ~40s

**Issue:** Historically everything that was not quota/rate became 502. Empty generation (`Veo returned no generated video`) is a **poll result**, not a missing file.

**Wrong:** Retry immediately in a loop (burns quota). Rewrite concat.

**Correct:** Classify empty as **422**, one manual retry, then `retryable: false` until `sourceRevision` changes. Safety/block → 422 `content_blocked`, no retry. Read `[render-scene-video] failed …` in the terminal (not gated on `MM_PIPELINE_TRACE`).

### C. `POST .../render-scene-video 502` in ~1s

**Issue:** Start-time throw. After the daily budget store shipped, a common cause was `DATABASE_URL` set and migration **`0009` (`veo_submissions_daily`) not applied**. The insert threw; classify mapped it to 502.

**Wrong:** Keep clicking Generate. Blame Google. Treat as the 42s empty-generation class.

**Correct:**

1. Restart Next if Fast Refresh just crashed.
2. Read `[render-scene-video] failed scene=… status=… code=…`.
3. Missing table / store: non-prod **falls back to memory**; production **fail-closed** as 429 store unavailable.
4. Optional durable cap: apply `src/db/migrations/0009_veo_submissions_daily.sql`.
5. If the log is Google start JSON: quota → 429; rate → 429; other start reject → 502 with the message.

### D. Motion Ready while the latest attempt failed

**Issue:** Preview used any `assetUrl`. Provenance was not checked.

**Wrong:** Hide the last-good clip (operator loses the plate). Or label it Ready when the still/prompt changed.

**Correct:** Ready if last-good **matches** current still + motion prompt. Else Previous / outdated. Banner: latest attempt failed.

### E. Outdated is correct but the clip is fine

**Issue:** The operator re-uploads the same picture. The still ref changes, so provenance no longer matches and the clip reads Outdated even though it animates the right image. Regenerating burns a Veo submission for a clip that was already good.

**Wrong:** Dismiss the Outdated chip in the UI. The label is derived, and the server recomputes the same check — compose still returns 422 `short_compose.stale_motion`, so the checklist would lie. Equally wrong: a global "ignore staleness" flag, which hides real drift forever.

**Correct:** Record an explicit operator verdict pinned to the exact inputs it was given. `scene.video.operatorAcceptedAsset` stores the current still ref/URL and motion prompt; `lastSuccessfulMatchesScene` consults it, so readiness, the compose gate, and the full-generate planner all unblock from one place. Change the still or the motion prompt again and the pin stops matching, so the warning returns on its own. A failed retry carries the pin forward (an approval of the previous clip is not revoked by a later failure); a fresh success builds state without it, because the new clip has real provenance.

Surface it as one labelled button on the motion row, not a hidden gesture on the status chip — accepting changes what lands in the final MP4.

### F. "Not ready" with no way forward

**Issue:** The package header showed a disabled `Not ready` button when any scene was incomplete, leaving the operator to click `Create Scene MP4` on every scene by hand and guess when Assemble would light up.

**Correct:** A single package-level action that walks scenes in order, runs only the steps each one is missing (reusing everything current), then assembles. Sequential — parallel Veo starts trip the submission gate. Stop on the first hard failure and say which scene, leaving finished scenes intact.

---

## 4. Do not do these

- Rewrite FFmpeg assembly because one scene’s Veo call failed.
- Change `priorSucceededAssetFields` for all asset kinds in a video-only ticket.
- Count Veo **polls** as billed submissions.
- Map every unknown Error to 502 with no operator-visible reason.
- Keep clicking Generate on a half-compiled Fast Refresh client.
- Clear an Outdated label without recording what was approved, or let one approval survive the next still/prompt edit.
- Assume `CURRENT_STATE.md` Mocked/Planned Veo means the adapter files do not exist — they are env-gated **Partial**.

---

## 5. MarketMonth files (owners)

| Concern | Path |
|---------|------|
| State schema | `src/brain/channels/youtube-short/scene-video-state.ts` |
| Last-good hydrate / match | `src/brain/channels/youtube-short/scene-video-last-good.ts` |
| Persist + classify | `src/brain/channels/youtube-short/render-saved-scene-video/` |
| Motion Ready / banner | `src/brain/content-studio/compute-scene-readiness.ts` |
| Operator accept (pin) | `src/brain/channels/youtube-short/render-saved-scene-video/accept-saved-scene-motion.ts` |
| Accept route | `src/app/api/brain/content/production/accept-scene-motion/route.ts` |
| Build Full Video (all scenes) | `src/components/dashboard/content/hooks/use-atom-content-studio/use-studio-edit-actions/use-generate-all-scenes.ts` |
| Preview last-good | `src/components/dashboard/content/studio/preview/resolve-preview-media.ts` |
| One `generateVideos` | `src/brain/render/adapters/veo-video-generate.ts` |
| Start spacing | `src/brain/render/adapters/veo-start-queue.ts` |
| Daily budget | `src/brain/render/veo-submission-budget.ts` |
| Postgres table | `src/db/migrations/0009_veo_submissions_daily.sql` |
| Route | `src/app/api/brain/content/production/render-scene-video/route.ts` |

Env (names only): `MM_VIDEO_RENDER`, `MM_VIDEO_PROVIDER`, `GEMINI_API_KEY`, `MM_VEO_MIN_START_GAP_MS`, `MM_VEO_DAILY_SUBMISSION_BUDGET`, `DATABASE_URL`.

---

## 6. Porting to another product

Copy the **pattern**, not MarketMonth Studio chrome.

1. **One generation unit** (one scene / one shot / one asset id). Payload must not include sibling units “for convenience.”
2. **Split state:** `lastSuccessful*` vs `latestAttempt`. Never flatten success URLs onto a failed or running latest.
3. **Provenance Ready:** last-good is Ready only if source still/prompt/revision still match. Else label Previous/stale.
4. **Classify by wall-clock + message**, not a single 502. Empty generation ≠ start fail ≠ quota ≠ missing migration.
5. **Count starts, not polls.** Serialize provider **starts** if the vendor bills or rate-limits per start.
6. **Store failover:** if the budget/ledger table is missing, do not throw a provider 502. Memory in local; fail-closed in production.
7. **Do not “fix generate” by rewriting concat.** Assemble once after units are independently protected.
8. **Give provenance an escape hatch, scoped.** When the operator can see the asset is still right, let them accept it — but pin the approval to the exact inputs so the next edit re-raises the warning. A dismissable label without a record is a lie; a permanent ignore flag hides real drift.
9. **One button for the whole artifact.** Per-unit buttons stay for repair; the package-level action reuses what is current, generates only gaps, and assembles.
8. **Log** `status`, `code`, wall-clock ms, and operator message on every failed generate (no secrets).

Keep last-good logic **video-only** if other media types already share a different helper.

Suggested tests (no live provider): last-good survives two consecutive fails; Ready vs Previous by provenance; empty-generation retry budget; start-gap; reserve/release; missing-table failover.

---

## 7. Operator checklist (this repo)

1. Restart the Next process after a Fast Refresh runtime error.
2. Generate **one** scene once.
3. Read the red Studio line **and** `[render-scene-video] failed …` in the terminal.
4. Match the clock to section 2, then section 3.
5. If store/table: apply `0009` or rely on memory in development.
6. If empty generation twice on the same still/prompt: change the plate or motion prompt (`sourceRevision`).
7. Do not Assemble until that scene’s last-good (or new success) is the clip you want in the stitch.
8. If a scene reads Outdated only because the still was re-uploaded: play the clip, then use **Use this clip anyway** instead of regenerating. Undo with **Clear override**.
9. To finish the whole Short, use **Build Full Video** in the header. It generates only what is missing and stitches at the end; the per-scene buttons stay for targeted repair.
