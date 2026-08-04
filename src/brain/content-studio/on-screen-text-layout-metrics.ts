/**
 * Re-exports canonical OST spec — import from here or `./on-screen-text-spec`.
 */

export {
  OST_LAYOUT_VERSION,
  OST_DEFAULT_ANIMATION_PRESET,
  OST_FONT_FAMILY,
  OST_COLORS,
  OST_LAYOUT,
  OST_TIMING,
  buildOstCssVariables,
  buildOnScreenTextRenderSpec,
  computeOnScreenTextMetrics,
  computeOnScreenTextTiming,
  isAccentTitleLine,
  isComposedVideoContentCurrent,
  isComposedVideoVisuallyCurrent,
  ostProvenanceMatches,
  resolveOstAnimationPreset,
  type OnScreenTextMetrics,
  type OnScreenTextRenderSpec,
  type OnScreenTextTiming,
  type OstAnimationPreset,
} from "./on-screen-text-spec";
