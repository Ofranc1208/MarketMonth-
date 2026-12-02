import { useCallback } from "react";

import { acceptSavedSceneMotionRequest } from "../studio-production-api";
import type { StudioPromptMode } from "../types";

import type { StudioEditActionsDeps } from "./types";

type MotionAcceptDeps = Pick<
  StudioEditActionsDeps,
  | "atomState"
  | "formatId"
  | "selectedSceneId"
  | "setPromptModeState"
  | "setRenderBusy"
  | "setRenderMessage"
  | "setRenderError"
  | "applyReadyBundle"
> & {
  promptMode: StudioPromptMode;
};

/**
 * Operator verdict on an existing motion clip whose still or prompt changed.
 * Accepting pins the clip to the current inputs; editing either one later
 * invalidates the pin and the Outdated warning returns.
 */
export function useSceneMotionAccept({
  atomState,
  formatId,
  promptMode,
  selectedSceneId,
  setPromptModeState,
  setRenderBusy,
  setRenderMessage,
  setRenderError,
  applyReadyBundle,
}: MotionAcceptDeps) {
  const setSceneMotionAccepted = useCallback(
    async (accepted: boolean): Promise<boolean> => {
      if (atomState.status !== "ready") return false;
      if (formatId !== "youtube_short" || promptMode !== "manual") return false;
      if (!selectedSceneId) return false;

      setRenderBusy("video", true);
      setRenderError(null);
      setRenderMessage(null);
      try {
        const result = await acceptSavedSceneMotionRequest({
          atomId: atomState.atom.atom_id,
          sceneId: selectedSceneId,
          accepted,
        });
        if (result.bundle) {
          applyReadyBundle(result.bundle);
          setPromptModeState("manual");
        }
        if (!result.ok) {
          setRenderError(result.error);
          return false;
        }
        setRenderMessage(result.message);
        return true;
      } catch {
        setRenderError("Network error updating the motion clip acceptance");
        return false;
      } finally {
        setRenderBusy("video", false);
      }
    },
    [
      applyReadyBundle,
      atomState,
      formatId,
      promptMode,
      selectedSceneId,
      setPromptModeState,
      setRenderBusy,
      setRenderError,
      setRenderMessage,
    ]
  );

  return { setSceneMotionAccepted };
}
