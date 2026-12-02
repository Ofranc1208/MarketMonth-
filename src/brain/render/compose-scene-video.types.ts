import type { OstHeadline } from "@/brain/content-studio/on-screen-text-spec";

/** Provider-neutral one-scene composition request (channel → renderer). */

export type ComposeSceneVideoOutputSpec = {
  width: number;
  height: number;
  fps: number;
  format: "mp4";
};

export type ComposeSceneTitleOverlay = {
  titleLines: string[];
  supportingText: string | null;
  /** Display lines for support copy (e.g. Especially / before bed.). */
  supportingLines?: string[];
  disclaimer: string | null;
  /** Scene badge text when showSceneBadge is true. */
  sceneLabel?: string | null;
  /** Role chip (hook / context / …). */
  roleBadge?: string | null;
  /** Default false — Scene/role chips only when explicitly true. */
  showSceneBadge?: boolean;
  /** Whole-line accent (e.g. magnesium). */
  accentLine?: string | null;
  /** @deprecated Use accentLine — word-level accent no longer rendered. */
  accentWord?: string | null;
  /** Seconds from scene start before the first title line enters. Omit = default. */
  appearAfterSeconds?: number | null;
  /** Seconds from scene start when title fade-out starts. Omit = hold to end. */
  hideAtSeconds?: number | null;
  /** Shorts title color preset (sage / yellow / red / cream / cyan). */
  titleColorPreset?: string | null;
  /** Custom title overlay hex. Wins over titleColorPreset when set. */
  titleColorHex?: string | null;
  /** Two independently timed headlines. Present → title SoT for ASS. */
  headlines?: readonly OstHeadline[] | null;
};

/** Channel-selected visual plate — still loop or Veo motion clip. */
export type ComposeSceneVisual = {
  kind: "still" | "motion";
  url: string;
};

export type ComposeSceneVideoRequest = {
  visual: ComposeSceneVisual;
  audioUrl: string;
  /** Timeline authority — must come from measured voice duration. */
  durationSeconds: number;
  output: ComposeSceneVideoOutputSpec;
  titleOverlay: ComposeSceneTitleOverlay;
};

export type ComposeSceneVideoResult =
  | {
      status: "generated";
      provider: string;
      compositor: string;
      bytes: Buffer;
      mimeType: string;
      width: number;
      height: number;
      /** Measured from output when available; else requested duration. */
      durationSeconds: number;
      durationVerified: boolean;
    }
  | {
      status: "stubbed";
      provider: string;
      compositor: string;
      asset_ref: string;
      width: number;
      height: number;
      durationSeconds: number;
    };
