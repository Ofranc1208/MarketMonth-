import {
  isComposedVideoContentCurrent,
  isComposedVideoVisuallyCurrent,
  lastSuccessfulMatchesScene,
  resolveLastSuccessfulAsset,
  type SceneVideoState,
} from "@/brain/content-studio";

export type PreviewZoomMedia = {
  url: string;
  kind: "still" | "video";
};

export type ResolvedPreviewMedia = {
  stillUrl: string | null;
  veoUrl: string | null;
  /** Last-good clip exists but still/prompt no longer match. */
  veoIsPrevious: boolean;
  veoIsCurrent: boolean;
  voiceUrl: string | null;
  voiceDurationSeconds: number | undefined;
  composedUrl: string | null;
  composedDurationSeconds: number | undefined;
  composedIsCurrent: boolean;
  composedIsStale: boolean;
  /** Layout-current with URL, but OST/narration no longer match burned-in text. */
  composedIsOutdatedByContent: boolean;
  showingComposed: boolean;
  showingVeo: boolean;
  showingStill: boolean;
  hasFrameMedia: boolean;
  draftAvSynced: boolean;
};

type SceneLike = {
  render?: { assetUrl?: string | null; assetRef?: string | null } | null;
  motionPrompt?: string | null;
  video?: {
    assetUrl?: string | null;
    durationSeconds?: number | null;
    status?: string | null;
    lastSuccessfulAsset?: {
      assetUrl?: string | null;
      assetRef?: string | null;
      sourceImageUrl?: string | null;
      sourceImageRef?: string | null;
      motionPromptUsed?: string | null;
    } | null;
    sourceImageUrl?: string | null;
    sourceImageRef?: string | null;
    promptUsed?: string | null;
    sourceRevision?: string | null;
  } | null;
  voice?: {
    assetUrl?: string | null;
    durationSeconds?: number | null;
  } | null;
  composedVideo?: {
    status?: string | null;
    assetUrl?: string | null;
    durationSeconds?: number | null;
    ostLayoutVersion?: number | null;
    ostAnimationPreset?: string | null;
    onScreenTextUsed?: string | null;
    voiceScriptUsed?: string | null;
    ostAppearAfterUsed?: number | null;
    ostHideAtUsed?: number | null;
    ostTitleColorUsed?: string | null;
    ostTitleColorHexUsed?: string | null;
    ostHeadlinesUsed?: string | null;
  } | null;
} | null | undefined;

export type PreviewMediaTarget = {
  onScreenText?: string;
  narration?: string;
  ostAppearAfterSeconds?: number | null;
  ostHideAtSeconds?: number | null;
  ostTitleColor?: string | null;
  ostTitleColorHex?: string | null;
  ostHeadlines?: import("@/brain/content-studio").OstHeadline[] | null;
};

/** Media priority: current composed → Veo → still. Stale composed is never final. */
export function resolvePreviewMedia(
  scene: SceneLike,
  target?: PreviewMediaTarget
): ResolvedPreviewMedia {
  const stillUrl = scene?.render?.assetUrl?.trim() || null;
  const last = resolveLastSuccessfulAsset(
    scene?.video as SceneVideoState | undefined
  );
  const veoUrl = last?.assetUrl?.trim() || null;
  const veoIsCurrent = lastSuccessfulMatchesScene(last, {
    motionPrompt: scene?.motionPrompt ?? "",
    render: scene?.render ?? undefined,
  });
  const veoIsPrevious = Boolean(veoUrl) && !veoIsCurrent;
  const voiceUrl = scene?.voice?.assetUrl?.trim() || null;
  const voiceDurationSeconds = scene?.voice?.durationSeconds ?? undefined;
  const composed = scene?.composedVideo ?? undefined;
  const composedUrl = composed?.assetUrl?.trim() || null;
  const composedDurationSeconds = composed?.durationSeconds ?? undefined;
  const composedIsStale = composed?.status === "stale";

  const composedIsCurrent = isComposedVideoContentCurrent({
    composed,
    onScreenText: target?.onScreenText,
    narration: target?.narration,
    ostAppearAfterSeconds: target?.ostAppearAfterSeconds,
    ostHideAtSeconds: target?.ostHideAtSeconds,
    ostTitleColor: target?.ostTitleColor,
    ostTitleColorHex: target?.ostTitleColorHex,
    ostHeadlines: target?.ostHeadlines,
  });
  const layoutCurrent =
    Boolean(composedUrl) && isComposedVideoVisuallyCurrent(composed);
  const composedIsOutdatedByContent = layoutCurrent && !composedIsCurrent;

  const showingComposed = Boolean(composedUrl) && composedIsCurrent;
  const showingVeo = Boolean(veoUrl) && !showingComposed;
  const showingStill = Boolean(stillUrl) && !showingComposed && !showingVeo;

  return {
    stillUrl,
    veoUrl,
    veoIsPrevious,
    veoIsCurrent,
    voiceUrl,
    voiceDurationSeconds:
      voiceDurationSeconds != null && voiceDurationSeconds > 0
        ? voiceDurationSeconds
        : undefined,
    composedUrl,
    composedDurationSeconds:
      composedDurationSeconds != null && composedDurationSeconds > 0
        ? composedDurationSeconds
        : undefined,
    composedIsCurrent,
    composedIsStale,
    composedIsOutdatedByContent,
    showingComposed,
    showingVeo,
    showingStill,
    hasFrameMedia: showingComposed || showingVeo || showingStill,
    draftAvSynced: Boolean(showingVeo && voiceUrl),
  };
}

export function resolveActivePreviewUrl(
  media: ResolvedPreviewMedia
): string | null {
  if (media.showingComposed) return media.composedUrl;
  if (media.showingVeo) return media.veoUrl;
  if (media.showingStill) return media.stillUrl;
  return null;
}
