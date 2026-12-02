# Bug: second consecutive Veo failure drops a good clip link

Status: **resolved** (2026-08-19) — see [ADR 0007](../../project-knowledge/DECISIONS/0007-scene-video-last-good-and-veo-gating.md) and [`veo-scene-isolation-playbook.md`](./veo-scene-isolation-playbook.md).  
Date opened: 2026-08-18  
Atom observed: `atom_909d95f74709`  
Original helper: [`src/brain/channels/youtube-short/in-flight-guard.ts`](../../src/brain/channels/youtube-short/in-flight-guard.ts) `priorSucceededAssetFields`

## Symptom

A failed Veo retry can leave the operator with no usable motion clip in Studio even though the MP4 is still on disk.

- Failure 1: prior status is `succeeded`. Asset fields (`assetUrl`, `assetRef`, `storageFileId`) are preserved. Record becomes `failed` but still points at the clip. Scene 1 in this run.
- Failure 2: prior status is now `failed`. The helper returns `{}` and the pointers are dropped. The file remains on disk, orphaned. Scene 2 in this run (attempt 4).

There is no Studio control to restore the last good clip — only Generate and Clear.

## Why

`priorSucceededAssetFields` keys off the *immediately prior* status (`succeeded` / `stale` / `stubbed` / `dry_run_succeeded`), not the last known good asset. A second consecutive failure therefore cannot copy the previous pointers.

Clear is not the cause: [`clear-saved-scene-video.ts`](../../src/brain/channels/youtube-short/render-saved-scene-video/clear-saved-scene-video.ts) deletes the media file after unlink, and the orphaned Scene 2 file was still present.

## Resolution (do not flatten URLs)

Video-only nested `lastSuccessfulAsset` + `latestAttempt`. The shared `priorSucceededAssetFields` helper was **not** changed (voice/compose/assemble still use it). Preview/Ready use last-good only when still + motion prompt still match. How to diagnose later 502s and how to port the pattern: the playbook above.

Rejected: copying any leftover `assetUrl` onto the current object (would show old clips as Ready while the latest attempt failed).

## Workaround used 2026-08-18 (historical)

Hand-repaired the production bundle: Scene 1 status flip only; Scene 2 relinked to `video-1787000621466.mp4`. Backup: `data/runtime/production-bundles/atom_909d95f74709_r2.json.bak`. Prefer the nested last-good path going forward; do not make hand-edits the normal recover.
