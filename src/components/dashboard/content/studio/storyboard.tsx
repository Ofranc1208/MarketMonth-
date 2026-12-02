"use client";

import { useState } from "react";
import { Eraser, Plus, RotateCcw, Trash2, UserRound } from "lucide-react";

import {
  YOUTUBE_SHORT_SCENE_COUNT_MAX,
  YOUTUBE_SHORT_SCENE_COUNT_MIN,
  effectiveSceneDuration,
  isSceneCharacterLinked,
  type ContentFormatPackage,
} from "@/brain/content-studio";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import type { StudioPromptMode } from "../hooks/use-atom-content-studio";

type StoryboardProps = {
  pkg: ContentFormatPackage | null;
  selectedSceneId: string | null;
  onSelectScene: (id: string) => void;
  /** Generated mode may hide the script line; Add/Remove stay available for Shorts. */
  promptMode?: StudioPromptMode;
  onAddScene?: () => void | Promise<void>;
  onRemoveSelectedScene?: () => void | Promise<void>;
  onClearSelectedScene?: () => void | Promise<void>;
  onResetStudioCleanSlate?: () => void | Promise<void>;
};

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

/** Scene cards: width/aspect from content-studio.css `.studio-storyboard[data-format]` */
export function StudioStoryboard({
  pkg,
  selectedSceneId,
  onSelectScene,
  promptMode,
  onAddScene,
  onRemoveSelectedScene,
  onClearSelectedScene,
  onResetStudioCleanSlate,
}: StoryboardProps) {
  const [removeConfirm, setRemoveConfirm] = useState(false);
  const [clearConfirm, setClearConfirm] = useState(false);
  const [resetStudioConfirm, setResetStudioConfirm] = useState(false);

  if (!pkg) return null;
  const scenes = [...pkg.scenes].sort((a, b) => a.order - b.order);
  const format = pkg.formatId === "youtube_short" ? "short" : "video";
  const primaryCharacter =
    pkg.formatId === "youtube_short" ? pkg.primaryCharacter : undefined;
  // Structure edits are independent of Generated/Manual prompt source.
  // Reset edits forces Generated — hiding Add/Remove there left users stuck at min count.
  const showSceneControls =
    pkg.formatId === "youtube_short" &&
    Boolean(onAddScene) &&
    Boolean(onRemoveSelectedScene);
  const canAdd = scenes.length < YOUTUBE_SHORT_SCENE_COUNT_MAX;
  const canRemove = scenes.length > YOUTUBE_SHORT_SCENE_COUNT_MIN;
  const selectedIndex = scenes.findIndex((s) => s.id === selectedSceneId);

  return (
    <div
      className="studio-storyboard"
      data-format={format}
      data-testid="studio-storyboard"
    >
      <div
        className="studio-storyboard__header"
        data-testid="studio-storyboard-header"
      >
        <p className="studio-storyboard__label">Storyboard</p>
        {showSceneControls ? (
          <div
            className="studio-storyboard__actions"
            data-testid="studio-storyboard-actions"
          >
            <Button
              type="button"
              variant="outline"
              className="h-7 rounded-lg px-2 text-[11px]"
              disabled={!canAdd}
              title={
                canAdd
                  ? selectedSceneId
                    ? "Add one empty scene after the selected scene"
                    : "Add one empty scene at the end"
                  : `Maximum ${YOUTUBE_SHORT_SCENE_COUNT_MAX} scenes`
              }
              onClick={() => {
                setRemoveConfirm(false);
                setClearConfirm(false);
                setResetStudioConfirm(false);
                void onAddScene?.();
              }}
              data-testid="studio-add-scene"
            >
              <Plus className="mr-1 h-3 w-3" aria-hidden />
              Add Scene
            </Button>
            {!removeConfirm ? (
              <Button
                type="button"
                variant="outline"
                className="h-7 rounded-lg px-2 text-[11px] text-danger disabled:opacity-40"
                disabled={!canRemove || !selectedSceneId}
                title={
                  canRemove
                    ? "Remove the selected scene after confirmation"
                    : `At least ${YOUTUBE_SHORT_SCENE_COUNT_MIN} scenes must remain`
                }
                onClick={() => {
                  setClearConfirm(false);
                  setResetStudioConfirm(false);
                  setRemoveConfirm(true);
                }}
                data-testid="studio-remove-selected"
              >
                <Trash2 className="mr-1 h-3 w-3" aria-hidden />
                Remove Selected
              </Button>
            ) : (
              <div
                className="flex flex-wrap items-center gap-1"
                data-testid="studio-remove-scene-block"
              >
                <span className="text-[10px] text-foreground">
                  Remove scene{" "}
                  {selectedIndex >= 0 ? selectedIndex + 1 : "?"}?
                </span>
                <button
                  type="button"
                  className="h-7 rounded-md bg-danger px-2 text-[10px] font-medium text-white"
                  onClick={() => {
                    setRemoveConfirm(false);
                    void onRemoveSelectedScene?.();
                  }}
                  data-testid="studio-remove-scene-confirm"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  className="h-7 rounded-md border border-border px-2 text-[10px] text-text-secondary"
                  onClick={() => setRemoveConfirm(false)}
                  data-testid="studio-remove-scene-cancel"
                >
                  Cancel
                </button>
              </div>
            )}
            {onClearSelectedScene ? (
              !clearConfirm ? (
                <Button
                  type="button"
                  variant="outline"
                  className="h-7 rounded-lg px-2 text-[11px]"
                  disabled={!selectedSceneId}
                  title="Wipe this scene’s prompts and assets? Slot stays."
                  onClick={() => {
                    setRemoveConfirm(false);
                    setResetStudioConfirm(false);
                    setClearConfirm(true);
                  }}
                  data-testid="studio-clear-scene"
                >
                  <Eraser className="mr-1 h-3 w-3" aria-hidden />
                  Clear Scene
                </Button>
              ) : (
                <div
                  className="flex flex-wrap items-center gap-1"
                  data-testid="studio-clear-scene-block"
                >
                  <span className="text-[10px] text-foreground">
                    Wipe scene{" "}
                    {selectedIndex >= 0 ? selectedIndex + 1 : "?"} prompts and
                    assets? Slot stays.
                  </span>
                  <button
                    type="button"
                    className="h-7 rounded-md bg-danger px-2 text-[10px] font-medium text-white"
                    onClick={() => {
                      setClearConfirm(false);
                      void onClearSelectedScene();
                    }}
                    data-testid="studio-clear-scene-confirm"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    className="h-7 rounded-md border border-border px-2 text-[10px] text-text-secondary"
                    onClick={() => setClearConfirm(false)}
                    data-testid="studio-clear-scene-cancel"
                  >
                    Cancel
                  </button>
                </div>
              )
            ) : null}
            {onResetStudioCleanSlate ? (
              !resetStudioConfirm ? (
                <Button
                  type="button"
                  variant="outline"
                  className="h-7 rounded-lg px-2 text-[11px] text-danger disabled:opacity-40"
                  title="Wipe Character, scenes, prompts, and media refs to a blank Manual slate (cannot undo)"
                  onClick={() => {
                    setRemoveConfirm(false);
                    setClearConfirm(false);
                    setResetStudioConfirm(true);
                  }}
                  data-testid="studio-reset-clean-slate"
                >
                  <RotateCcw className="mr-1 h-3 w-3" aria-hidden />
                  Reset Studio
                </Button>
              ) : (
                <div
                  className="flex flex-wrap items-center gap-1"
                  data-testid="studio-reset-clean-slate-block"
                >
                  <span className="text-[10px] text-foreground">
                    Wipe Studio to blank Manual slate?
                  </span>
                  <button
                    type="button"
                    className="h-7 rounded-md bg-danger px-2 text-[10px] font-medium text-white"
                    onClick={() => {
                      setResetStudioConfirm(false);
                      void onResetStudioCleanSlate();
                    }}
                    data-testid="studio-reset-clean-slate-confirm"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    className="h-7 rounded-md border border-border px-2 text-[10px] text-text-secondary"
                    onClick={() => setResetStudioConfirm(false)}
                    data-testid="studio-reset-clean-slate-cancel"
                  >
                    Cancel
                  </button>
                </div>
              )
            ) : null}
          </div>
        ) : null}
      </div>
      {showSceneControls && !canRemove ? (
        <p
          className="text-[10px] leading-snug text-text-muted"
          data-testid="studio-storyboard-min-scenes-hint"
        >
          Minimum {YOUTUBE_SHORT_SCENE_COUNT_MIN} scenes — Remove is disabled.
          Use Clear Scene to redo a slot, or Add Scene for scene{" "}
          {scenes.length + 1}.
        </p>
      ) : null}

      {pkg.formatId === "youtube_short" && promptMode !== "manual" ? (
        <p
          className="studio-storyboard__script line-clamp-1 text-[10px] leading-snug text-text-muted"
          data-testid="studio-storyboard-script"
        >
          {pkg.script}
        </p>
      ) : null}
      <div className="studio-storyboard__track">
        {scenes.map((s, i) => {
          const selected = s.id === selectedSceneId;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setRemoveConfirm(false);
                setClearConfirm(false);
                onSelectScene(s.id);
              }}
              className={cn(
                "studio-storyboard__card",
                !selected && "hover:border-primary/35"
              )}
              data-selected={selected ? "true" : "false"}
              aria-pressed={selected}
              data-testid={`storyboard-scene-${s.id}`}
            >
              <div className="studio-storyboard__thumb">
                {"render" in s && s.render?.assetUrl ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={s.render.assetUrl}
                      alt=""
                      loading="lazy"
                      className="absolute inset-0 h-full w-full object-contain"
                      data-testid={`storyboard-scene-image-${s.id}`}
                    />
                  </>
                ) : null}
                <span className="studio-storyboard__badge studio-storyboard__badge--order">
                  {i + 1}
                </span>
                <span
                  className="studio-storyboard__badge studio-storyboard__badge--visual"
                  data-testid={`storyboard-scene-visual-${s.id}`}
                >
                  {(s.assetType ?? "image") === "video" ? "MOTION" : "STILL"}
                </span>
                {isSceneCharacterLinked(s, primaryCharacter) ? (
                  <span
                    className="studio-storyboard__badge studio-storyboard__badge--cast"
                    title={`${primaryCharacter?.name?.trim() || "Character"} is in this scene`}
                    data-testid={`storyboard-scene-character-${s.id}`}
                  >
                    <UserRound className="h-2.5 w-2.5" aria-hidden />
                  </span>
                ) : null}
                <span className="studio-storyboard__badge studio-storyboard__badge--time">
                  {formatClock(
                    effectiveSceneDuration({
                      durationSeconds: s.durationSeconds,
                      voice:
                        "voice" in s
                          ? { durationSeconds: s.voice?.durationSeconds }
                          : undefined,
                    })
                  )}
                </span>
              </div>
              <div className="studio-storyboard__caption">
                <p className="line-clamp-2 text-[10px] leading-snug text-text-secondary">
                  {s.onScreenText?.trim()
                    ? s.onScreenText
                    : s.narration.slice(0, 48)}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
