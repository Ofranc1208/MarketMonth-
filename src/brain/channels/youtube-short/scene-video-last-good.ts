import type {
  LastSuccessfulVideoAsset,
  OperatorAcceptedMotion,
  SceneVideoState,
} from "./scene-video-state";

function textEq(a: string | null | undefined, b: string | null | undefined): boolean {
  return (a ?? "").trim() === (b ?? "").trim();
}

type SceneMotionInputs = {
  motionPrompt?: string | null;
  render?: { assetUrl?: string | null; assetRef?: string | null } | null;
};

/** Pin the operator approved against this scene's current still + motion prompt. */
export function buildOperatorAcceptedMotion(
  scene: SceneMotionInputs,
  acceptedAt: string
): OperatorAcceptedMotion {
  return {
    stillUrl: scene.render?.assetUrl?.trim() || undefined,
    stillRef: scene.render?.assetRef?.trim() || undefined,
    motionPrompt: scene.motionPrompt?.trim() || undefined,
    acceptedAt,
  };
}

/**
 * True when the operator accepted the clip for exactly these inputs.
 * A later still swap or motion-prompt edit invalidates the pin.
 */
export function operatorAcceptedMatchesScene(
  accepted: OperatorAcceptedMotion | undefined,
  scene: SceneMotionInputs
): boolean {
  if (!accepted) return false;
  const pinnedUrl = accepted.stillUrl?.trim() || "";
  const pinnedRef = accepted.stillRef?.trim() || "";
  if (!pinnedUrl && !pinnedRef) return false;
  const stillOk =
    (pinnedUrl && textEq(pinnedUrl, scene.render?.assetUrl)) ||
    (pinnedRef && textEq(pinnedRef, scene.render?.assetRef));
  if (!stillOk) return false;
  return textEq(accepted.motionPrompt, scene.motionPrompt);
}

/**
 * Last-good clip for a scene. Hydrates flattened succeeded/stale bundles that
 * predate `lastSuccessfulAsset`.
 */
export function resolveLastSuccessfulAsset(
  video: SceneVideoState | undefined
): LastSuccessfulVideoAsset | undefined {
  if (!video) return undefined;
  const nested = video.lastSuccessfulAsset;
  if (nested?.assetUrl || nested?.assetRef) return nested;
  if (
    video.status !== "succeeded" &&
    video.status !== "stale" &&
    video.status !== "stubbed"
  ) {
    return undefined;
  }
  if (!video.assetUrl && !video.assetRef) return undefined;
  return {
    assetRef: video.assetRef,
    assetUrl: video.assetUrl,
    mimeType: video.mimeType,
    durationSeconds: video.durationSeconds,
    sourceImageRef: video.sourceImageRef,
    sourceImageUrl: video.sourceImageUrl,
    sourceRevision: video.sourceRevision,
    promptUsed: video.promptUsed,
    createdAt: video.completedAt ?? video.updatedAt,
    storageProvider: video.storageProvider,
    storageFileId: video.storageFileId,
    sourceStorageFileId: video.sourceStorageFileId,
    model: video.model,
  };
}

export function snapshotLastSuccessfulAsset(input: {
  video: Pick<
    SceneVideoState,
    | "assetRef"
    | "assetUrl"
    | "mimeType"
    | "durationSeconds"
    | "sourceImageRef"
    | "sourceImageUrl"
    | "sourceRevision"
    | "promptUsed"
    | "completedAt"
    | "updatedAt"
    | "storageProvider"
    | "storageFileId"
    | "sourceStorageFileId"
    | "model"
  >;
  motionPromptUsed?: string;
}): LastSuccessfulVideoAsset | undefined {
  const { video } = input;
  if (!video.assetUrl && !video.assetRef) return undefined;
  return {
    assetRef: video.assetRef,
    assetUrl: video.assetUrl,
    mimeType: video.mimeType,
    durationSeconds: video.durationSeconds,
    sourceImageRef: video.sourceImageRef,
    sourceImageUrl: video.sourceImageUrl,
    sourceRevision: video.sourceRevision,
    promptUsed: video.promptUsed,
    motionPromptUsed: input.motionPromptUsed,
    createdAt: video.completedAt ?? video.updatedAt,
    storageProvider: video.storageProvider,
    storageFileId: video.storageFileId,
    sourceStorageFileId: video.sourceStorageFileId,
    model: video.model,
  };
}

/**
 * Carried onto failed/running states. The operator pin rides along so a failed
 * retry cannot revoke an approval; a fresh success builds state without it.
 */
export function carryLastSuccessfulAsset(
  prior: SceneVideoState | undefined
): {
  lastSuccessfulAsset?: LastSuccessfulVideoAsset;
  operatorAcceptedAsset?: OperatorAcceptedMotion;
} {
  const last = resolveLastSuccessfulAsset(prior);
  if (!last) return {};
  return {
    lastSuccessfulAsset: last,
    ...(prior?.operatorAcceptedAsset
      ? { operatorAcceptedAsset: prior.operatorAcceptedAsset }
      : {}),
  };
}

/**
 * True when last-good still matches this scene's still + motion prompt, or when
 * the operator accepted the clip for exactly those inputs.
 * Client-safe (no hashing). Continuity-only prompt drift is not detected here.
 */
export function lastSuccessfulMatchesScene(
  last: LastSuccessfulVideoAsset | undefined,
  scene: SceneMotionInputs & {
    video?: { operatorAcceptedAsset?: OperatorAcceptedMotion } | null;
  }
): boolean {
  if (!last) return false;
  if (!last.assetUrl && !last.assetRef) return false;
  if (operatorAcceptedMatchesScene(scene.video?.operatorAcceptedAsset, scene)) {
    return true;
  }
  const currentStillUrl = scene.render?.assetUrl?.trim() || "";
  const currentStillRef = scene.render?.assetRef?.trim() || "";
  const lastUrl = last.sourceImageUrl?.trim() || "";
  const lastRef = last.sourceImageRef?.trim() || "";
  if (lastUrl || lastRef) {
    const stillOk =
      (lastUrl && textEq(lastUrl, currentStillUrl)) ||
      (lastRef && textEq(lastRef, currentStillRef));
    if (!stillOk) return false;
  }
  if (last.motionPromptUsed != null) {
    return textEq(last.motionPromptUsed, scene.motionPrompt);
  }
  return true;
}

/** Preview URL: last-good clip, never a failed attempt's missing pointer. */
export function lastSuccessfulPreviewUrl(
  video: SceneVideoState | undefined
): string | null {
  const last = resolveLastSuccessfulAsset(video);
  return last?.assetUrl?.trim() || null;
}

export function isLatestVideoAttemptFailed(
  video: SceneVideoState | undefined
): boolean {
  if (!video) return false;
  return (
    video.status === "failed" || video.latestAttempt?.status === "failed"
  );
}
