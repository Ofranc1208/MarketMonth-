import { useCallback, useState } from "react";

import {
  filledScenesInOrder,
  isSceneCharacterLinked,
  planSceneFullGenerate,
  type ContentFormatPackage,
  type ContentProductionBundle,
  type SceneCard,
  type YouTubeShortFormatPackage,
} from "@/brain/content-studio";

import { isShortPackage } from "../package-edit-helpers";
import {
  assembleFinalShortRequest,
  renderSavedSceneComposedVideoRequest,
  renderSavedSceneImageRequest,
  renderSavedSceneVideoRequest,
  renderSavedSceneVoiceRequest,
} from "../studio-production-api";
import { isAnyRenderBusy, type RenderBusyMap } from "../render-busy";
import type { StudioPromptMode } from "../types";

import type { StudioEditActionsDeps } from "./types";

export type GenerateAllPhase = "still" | "voice" | "motion" | "compose";

export type GenerateAllProgress = {
  active: boolean;
  /** 1-based position of the scene being worked on, 0 when idle. */
  sceneNumber: number;
  totalScenes: number;
  phase: GenerateAllPhase | null;
  /** Scenes that finished every required step in this run. */
  completedScenes: number;
  assembling: boolean;
  error: string | null;
};

const IDLE_PROGRESS: GenerateAllProgress = {
  active: false,
  sceneNumber: 0,
  totalScenes: 0,
  phase: null,
  completedScenes: 0,
  assembling: false,
  error: null,
};

type GenerateAllDeps = Pick<
  StudioEditActionsDeps,
  | "atomState"
  | "formatId"
  | "setPromptModeState"
  | "setRenderBusy"
  | "renderBusyMap"
  | "setRenderMessage"
  | "setRenderError"
  | "applyReadyBundle"
> & {
  promptMode: StudioPromptMode;
  dirty: boolean;
  activePackage: ContentFormatPackage | null;
};

function shortPackageFromBundle(
  bundle: ContentProductionBundle
): YouTubeShortFormatPackage | null {
  const pkg = bundle.packages.find((p) => p.formatId === "youtube_short");
  return pkg && isShortPackage(pkg) ? pkg : null;
}

/** Planner target read from durable state — this action never uses local edits. */
function savedTarget(scene: SceneCard) {
  return {
    visualPrompt: scene.visualPrompt ?? "",
    narration: scene.narration ?? "",
    voiceDirection: scene.voiceDirection ?? "",
    onScreenText: scene.onScreenText ?? "",
    ostAppearAfterSeconds: scene.ostAppearAfterSeconds ?? null,
    ostHideAtSeconds: scene.ostHideAtSeconds ?? null,
    ...(scene.ostTitleColor ? { ostTitleColor: scene.ostTitleColor } : {}),
    ...(scene.ostTitleColorHex
      ? { ostTitleColorHex: scene.ostTitleColorHex }
      : {}),
    ...(scene.ostHeadlines ? { ostHeadlines: scene.ostHeadlines } : {}),
    motionPrompt: scene.motionPrompt ?? "",
    assetType: (scene.assetType ?? "image") as "image" | "video",
  };
}

/**
 * Package-level "Generate all scenes": walks saved *filled* scenes in order,
 * runs only the steps each one is missing, then assembles the final Short.
 * Blank scaffold slots are skipped (see `isBlankScene`).
 * Sequential on purpose — parallel Veo starts trip the submission gate.
 */
export function useGenerateAllScenes({
  atomState,
  formatId,
  promptMode,
  dirty,
  activePackage,
  setPromptModeState,
  setRenderBusy,
  renderBusyMap,
  setRenderMessage,
  setRenderError,
  applyReadyBundle,
}: GenerateAllDeps) {
  const [generateAllProgress, setGenerateAllProgress] =
    useState<GenerateAllProgress>({ ...IDLE_PROGRESS });

  const clearGenerateAllProgress = useCallback(() => {
    setGenerateAllProgress({ ...IDLE_PROGRESS });
  }, []);

  const generateAllScenes = useCallback(async (): Promise<boolean> => {
    if (atomState.status !== "ready") return false;
    if (formatId !== "youtube_short" || promptMode !== "manual") return false;
    if (!activePackage || !isShortPackage(activePackage)) return false;
    if (isAnyRenderBusy(renderBusyMap as RenderBusyMap)) {
      setRenderError("A scene generation step is already running.");
      setRenderMessage(null);
      return false;
    }
    if (dirty) {
      setRenderError("Save your scene edits before generating all scenes.");
      setRenderMessage(null);
      return false;
    }

    const atomId = atomState.atom.atom_id;
    let pkg: YouTubeShortFormatPackage = activePackage;
    // Blank scaffold slots are not part of the Short — skip them instead of
    // failing on "narration is empty". Same rule assembly applies server-side.
    const orderedIds = filledScenesInOrder(pkg.scenes).map((s) => s.id);
    const storyboardIds = [...pkg.scenes]
      .sort((a, b) => a.order - b.order)
      .map((s) => s.id);
    /** 1-based storyboard slot for error messages (blank slots still count). */
    const slotNumber = (sceneId: string) => storyboardIds.indexOf(sceneId) + 1;
    if (orderedIds.length === 0) {
      setRenderError(
        "Every scene is empty — add a visual and narration to at least one scene, then Save."
      );
      return false;
    }

    setRenderBusy("full", true);
    setRenderError(null);
    setRenderMessage(null);
    setGenerateAllProgress({
      ...IDLE_PROGRESS,
      active: true,
      totalScenes: orderedIds.length,
    });

    const fail = (message: string) => {
      setRenderError(message);
      setGenerateAllProgress((prev) => ({
        ...prev,
        active: false,
        phase: null,
        assembling: false,
        error: message,
      }));
    };

    const applyBundle = (bundle: ContentProductionBundle) => {
      applyReadyBundle(bundle);
      setPromptModeState("manual");
      const next = shortPackageFromBundle(bundle);
      if (next) pkg = next;
    };

    try {
      for (let index = 0; index < orderedIds.length; index += 1) {
        const sceneId = orderedIds[index];
        setGenerateAllProgress((prev) => ({
          ...prev,
          sceneNumber: index + 1,
          phase: null,
        }));

        const scene = pkg.scenes.find((s) => s.id === sceneId);
        if (!scene) {
          fail(`Scene ${slotNumber(sceneId)} is missing — reload and try again.`);
          return false;
        }

        const plan = planSceneFullGenerate({
          scene,
          target: savedTarget(scene),
          needsSave: false,
          characterContinuity: isSceneCharacterLinked(
            scene,
            pkg.primaryCharacter
          )
            ? pkg.primaryCharacter?.continuityPrompt
            : undefined,
        });

        const steps: Array<{
          phase: GenerateAllPhase;
          run: () => Promise<{
            ok: boolean;
            error?: string;
            bundle?: ContentProductionBundle;
          }>;
        }> = [];
        if (plan.image === "generate") {
          steps.push({
            phase: "still",
            run: () => renderSavedSceneImageRequest({ atomId, sceneId }),
          });
        }
        if (plan.voice === "generate") {
          steps.push({
            phase: "voice",
            run: () => renderSavedSceneVoiceRequest({ atomId, sceneId }),
          });
        }
        if (plan.veo === "generate") {
          steps.push({
            phase: "motion",
            run: () => renderSavedSceneVideoRequest({ atomId, sceneId }),
          });
        }
        if (plan.compose === "generate") {
          steps.push({
            phase: "compose",
            run: () =>
              renderSavedSceneComposedVideoRequest({ atomId, sceneId }),
          });
        }

        for (const step of steps) {
          setGenerateAllProgress((prev) => ({ ...prev, phase: step.phase }));
          const result = await step.run();
          if (result.bundle) applyBundle(result.bundle);
          if (!result.ok) {
            fail(
              `Scene ${slotNumber(sceneId)}: ${result.error ?? "step failed"} — earlier scenes were kept.`
            );
            return false;
          }
        }

        setGenerateAllProgress((prev) => ({
          ...prev,
          phase: null,
          completedScenes: prev.completedScenes + 1,
        }));
      }

      setGenerateAllProgress((prev) => ({ ...prev, assembling: true }));
      const assembled = await assembleFinalShortRequest({ atomId });
      if (assembled.bundle) applyBundle(assembled.bundle);
      if (!assembled.ok) {
        fail(assembled.error);
        return false;
      }

      setGenerateAllProgress((prev) => ({
        ...prev,
        active: false,
        phase: null,
        assembling: false,
        error: null,
      }));
      setRenderMessage(assembled.message);
      return true;
    } catch {
      fail("Network error while generating all scenes");
      return false;
    } finally {
      setRenderBusy("full", false);
    }
  }, [
    activePackage,
    applyReadyBundle,
    atomState,
    dirty,
    formatId,
    promptMode,
    renderBusyMap,
    setPromptModeState,
    setRenderBusy,
    setRenderError,
    setRenderMessage,
  ]);

  return {
    generateAllScenes,
    generateAllProgress,
    clearGenerateAllProgress,
  };
}
