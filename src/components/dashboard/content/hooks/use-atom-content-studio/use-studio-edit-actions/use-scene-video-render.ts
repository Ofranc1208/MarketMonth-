import { useCallback, useEffect, useRef } from "react";

import type { SceneVideoState } from "@/brain/channels/youtube-short/scene-video-state";

import {
  clearSavedSceneVideoRequest,
  pollSavedSceneVideoRequest,
  renderSavedSceneVideoRequest,
  stopGpuRequest,
} from "../studio-production-api";
import type { SceneEditFields, StudioPromptMode } from "../types";

import type { StudioEditActionsDeps } from "./types";

type SceneVideoRenderDeps = Pick<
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
  dirty: boolean;
  selectedSceneEdits: SceneEditFields;
  hasDurableStill: boolean;
  durableVideo?: SceneVideoState;
};

const POLL_MS = 4000;

export function useSceneVideoRender({
  atomState,
  formatId,
  promptMode,
  selectedSceneId,
  dirty,
  selectedSceneEdits,
  hasDurableStill,
  durableVideo,
  setPromptModeState,
  setRenderBusy,
  setRenderMessage,
  setRenderError,
  applyReadyBundle,
}: SceneVideoRenderDeps) {
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimer.current) {
      clearTimeout(pollTimer.current);
      pollTimer.current = null;
    }
  }, []);

  const pollUntilDone = useCallback(
    async (atomId: string, sceneId: string) => {
      stopPolling();
      const tick = async () => {
        const result = await pollSavedSceneVideoRequest({ atomId, sceneId });
        if (!result.ok) {
          if (result.bundle) {
            applyReadyBundle(result.bundle);
            setPromptModeState("manual");
          }
          setRenderError(result.error);
          setRenderBusy("video", false);
          return;
        }
        applyReadyBundle(result.bundle);
        setPromptModeState("manual");
        const status = result.video?.status;
        if (status === "running") {
          pollTimer.current = setTimeout(() => {
            void tick();
          }, POLL_MS);
          return;
        }
        setRenderBusy("video", false);
        if (status === "succeeded" || status === "stubbed") {
          const durationNote = result.durationVerified
            ? ""
            : " · duration Unverified";
          setRenderMessage(`${result.message}${durationNote}`);
        } else if (status === "failed") {
          setRenderError(result.video?.error?.message ?? result.message);
        }
      };
      await tick();
    },
    [
      applyReadyBundle,
      setPromptModeState,
      setRenderBusy,
      setRenderError,
      setRenderMessage,
      stopPolling,
    ]
  );

  useEffect(() => {
    if (atomState.status !== "ready") return;
    if (!selectedSceneId) return;
    if (
      durableVideo?.status === "running" &&
      durableVideo.latestAttempt?.operationId
    ) {
      setRenderBusy("video", true);
      void pollUntilDone(atomState.atom.atom_id, selectedSceneId);
    }
    return () => {
      stopPolling();
    };
  }, [
    atomState,
    durableVideo?.latestAttempt?.operationId,
    durableVideo?.status,
    pollUntilDone,
    selectedSceneId,
    setRenderBusy,
    stopPolling,
  ]);

  const generateSceneVideo = useCallback(
    async (videoProvider?: string): Promise<boolean> => {
      if (atomState.status !== "ready") return false;
      if (formatId !== "youtube_short" || promptMode !== "manual") return false;
      if (!selectedSceneId) return false;
      if (dirty) {
        setRenderError("Save this scene before generating video.");
        setRenderMessage(null);
        return false;
      }
      if (!(selectedSceneEdits.motionPrompt ?? "").trim()) {
        setRenderError(
          "Add and save Motion Prompt instructions before generating video."
        );
        setRenderMessage(null);
        return false;
      }
      if (!hasDurableStill) {
        setRenderError("Generate a scene image first — video needs a saved still");
        setRenderMessage(null);
        return false;
      }

      setRenderBusy("video", true);
      setRenderError(null);
      setRenderMessage(null);
      try {
        const result = await renderSavedSceneVideoRequest({
          atomId: atomState.atom.atom_id,
          sceneId: selectedSceneId,
          videoProvider,
        });
        if (!result.ok) {
          if (result.bundle) {
            applyReadyBundle(result.bundle);
            setPromptModeState("manual");
          }
          setRenderError(result.error);
          setRenderBusy("video", false);
          return false;
        }
        applyReadyBundle(result.bundle);
        setPromptModeState("manual");
        if (result.accepted || result.video?.status === "running") {
          setRenderMessage(result.message);
          await pollUntilDone(atomState.atom.atom_id, selectedSceneId);
          return true;
        }
        const durationNote = result.durationVerified
          ? ""
          : " · duration Unverified";
        setRenderMessage(`${result.message}${durationNote}`);
        setRenderBusy("video", false);
        return true;
      } catch {
        setRenderError("Network error generating scene video");
        setRenderBusy("video", false);
        return false;
      }
    },
    [
      applyReadyBundle,
      atomState,
      dirty,
      formatId,
      hasDurableStill,
      pollUntilDone,
      promptMode,
      selectedSceneEdits.motionPrompt,
      selectedSceneId,
      setPromptModeState,
      setRenderBusy,
      setRenderError,
      setRenderMessage,
    ]
  );

  const clearSceneVideo = useCallback(async (): Promise<boolean> => {
    if (atomState.status !== "ready") return false;
    if (formatId !== "youtube_short" || promptMode !== "manual") return false;
    if (!selectedSceneId) return false;

    setRenderBusy("video", true);
    setRenderError(null);
    setRenderMessage(null);
    try {
      const result = await clearSavedSceneVideoRequest({
        atomId: atomState.atom.atom_id,
        sceneId: selectedSceneId,
      });
      if (!result.ok) {
        if (result.bundle) {
          applyReadyBundle(result.bundle);
          setPromptModeState("manual");
        }
        setRenderError(result.error);
        return false;
      }
      applyReadyBundle(result.bundle);
      setPromptModeState("manual");
      setRenderMessage(result.message);
      return true;
    } catch {
      setRenderError("Network error clearing scene video");
      return false;
    } finally {
      setRenderBusy("video", false);
    }
  }, [
    applyReadyBundle,
    atomState,
    formatId,
    promptMode,
    selectedSceneId,
    setPromptModeState,
    setRenderBusy,
    setRenderError,
    setRenderMessage,
  ]);

  const stopGpu = useCallback(async (): Promise<boolean> => {
    if (atomState.status !== "ready") return false;
    const result = await stopGpuRequest(atomState.atom.atom_id);
    if (!result.ok) {
      setRenderError(result.error);
      return false;
    }
    setRenderMessage(result.message);
    return true;
  }, [atomState, setRenderError, setRenderMessage]);

  return { generateSceneVideo, clearSceneVideo, stopGpu };
}
