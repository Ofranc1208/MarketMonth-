"use client";

import { useState, type ReactNode } from "react";
import {
  Check,
  ChevronDown,
  Copy,
  Expand,
  ImageIcon,
  Mic,
  Type,
  Video,
} from "lucide-react";

import {
  SCENE_MOTION_PROMPT_MAX_CHARS,
  SCENE_NARRATION_MAX_CHARS,
  SCENE_ON_SCREEN_TEXT_MAX_CHARS,
  SCENE_VISUAL_PROMPT_MAX_CHARS,
  SCENE_VOICE_DIRECTION_MAX_CHARS,
} from "@/brain/content-studio";
import { cn } from "@/lib/utils";

import type { SceneAssetType, SceneEditFields } from "../../hooks/use-atom-content-studio";
import { PromptFieldSheet } from "./prompt-field-sheet";

type PromptSectionId =
  | "visualPrompt"
  | "narration"
  | "voiceDirection"
  | "onScreenText"
  | "motionPrompt";

type PromptFieldAccordionProps = {
  sceneEdits: SceneEditFields;
  fieldsReadOnly: boolean;
  onSceneVisualPromptChange: (v: string) => void;
  onSceneNarrationChange: (v: string) => void;
  onSceneVoiceDirectionChange: (v: string) => void;
  onSceneOnScreenTextChange: (v: string) => void;
  onSceneMotionPromptChange: (v: string) => void;
  /** Baseline values for dirty indicator (optional). */
  savedSnapshot?: SceneEditFields | null;
};

function excerpt(value: string, max = 42): string {
  const oneLine = value.replace(/\s+/g, " ").trim();
  if (!oneLine) return "Empty";
  return oneLine.length > max ? `${oneLine.slice(0, max)}…` : oneLine;
}

function formatCount(n: number): string {
  return n.toLocaleString();
}

type RowProps = {
  id: PromptSectionId;
  open: boolean;
  onToggle: () => void;
  icon: ReactNode;
  label: string;
  value: string;
  maxChars: number;
  dirty: boolean;
  readOnly: boolean;
  onChange: (v: string) => void;
  onExpand: () => void;
  copyTestId: string;
  preserveWhitespace?: boolean;
};

function AccordionRow({
  id,
  open,
  onToggle,
  icon,
  label,
  value,
  maxChars,
  dirty,
  readOnly,
  onChange,
  onExpand,
  copyTestId,
  preserveWhitespace,
}: RowProps) {
  const [copied, setCopied] = useState(false);

  async function copyField(e: React.MouseEvent) {
    e.stopPropagation();
    if (!value.trim()) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      className="rounded-xl border border-border/60 bg-card/40"
      data-testid={`studio-prompt-accordion-${id}`}
      data-open={open ? "true" : "false"}
    >
      <button
        type="button"
        className="flex w-full items-center gap-1.5 px-2.5 py-1.5 text-left"
        onClick={onToggle}
        aria-expanded={open}
        data-testid={`studio-prompt-accordion-${id}-toggle`}
      >
        <span className="text-text-muted">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="text-[10px] font-medium uppercase tracking-[0.08em] text-text-muted">
              {label}
            </span>
            {dirty ? (
              <span
                className="text-[9px] text-amber-700 dark:text-amber-400"
                data-testid={`studio-prompt-accordion-${id}-dirty`}
              >
                unsaved
              </span>
            ) : null}
          </span>
          {!open ? (
            <span className="block truncate text-[10px] text-text-muted">
              {excerpt(value)}
            </span>
          ) : null}
        </span>
        <span className="shrink-0 text-[10px] tabular-nums text-text-muted">
          {formatCount(value.length)} / {formatCount(maxChars)}
        </span>
        <span
          role="button"
          tabIndex={0}
          className="rounded p-0.5 text-text-muted hover:bg-background"
          onClick={copyField}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              void copyField(e as unknown as React.MouseEvent);
            }
          }}
          aria-label={copied ? `${label} copied` : `Copy ${label}`}
          data-testid={copyTestId}
        >
          {copied ? (
            <Check className="h-3 w-3" aria-hidden />
          ) : (
            <Copy className="h-3 w-3" aria-hidden />
          )}
        </span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 text-text-muted transition-transform",
            open && "rotate-180"
          )}
          aria-hidden
        />
      </button>
      {open ? (
        <div className="space-y-1.5 border-t border-border/50 px-2.5 py-2">
          <textarea
            className="min-h-[5.5rem] w-full resize-y rounded-lg border border-border bg-background px-2 py-1.5 text-xs leading-relaxed disabled:opacity-70"
            value={value}
            rows={5}
            readOnly={readOnly}
            disabled={readOnly}
            maxLength={maxChars}
            onChange={(e) => onChange(e.target.value)}
            data-testid={`studio-prompt-accordion-${id}-field`}
            style={
              preserveWhitespace ? { whiteSpace: "pre-wrap" } : undefined
            }
          />
          <button
            type="button"
            className="inline-flex items-center gap-1 text-[10px] text-text-muted underline-offset-2 hover:underline"
            onClick={onExpand}
            data-testid={`studio-prompt-accordion-${id}-expand`}
          >
            <Expand className="h-3 w-3" aria-hidden />
            Expand
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function PromptFieldAccordion({
  sceneEdits,
  fieldsReadOnly,
  onSceneVisualPromptChange,
  onSceneNarrationChange,
  onSceneVoiceDirectionChange,
  onSceneOnScreenTextChange,
  onSceneMotionPromptChange,
  savedSnapshot = null,
}: PromptFieldAccordionProps) {
  const [openId, setOpenId] = useState<PromptSectionId | null>("visualPrompt");
  const [sheetId, setSheetId] = useState<PromptSectionId | null>(null);

  const showMotion = sceneEdits.assetType === ("video" as SceneAssetType);

  function toggle(id: PromptSectionId) {
    setOpenId((prev) => (prev === id ? null : id));
  }

  function isDirty(id: PromptSectionId): boolean {
    if (!savedSnapshot) return false;
    return sceneEdits[id] !== savedSnapshot[id];
  }

  const sheetConfig: Record<
    PromptSectionId,
    {
      label: string;
      max: number;
      value: string;
      onApply: (v: string) => void;
      preserveWhitespace?: boolean;
    }
  > = {
    visualPrompt: {
      label: "Visual Prompt",
      max: SCENE_VISUAL_PROMPT_MAX_CHARS,
      value: sceneEdits.visualPrompt,
      onApply: onSceneVisualPromptChange,
    },
    narration: {
      label: "Narration",
      max: SCENE_NARRATION_MAX_CHARS,
      value: sceneEdits.narration,
      onApply: onSceneNarrationChange,
    },
    voiceDirection: {
      label: "Voice Direction",
      max: SCENE_VOICE_DIRECTION_MAX_CHARS,
      value: sceneEdits.voiceDirection,
      onApply: onSceneVoiceDirectionChange,
    },
    onScreenText: {
      label: "On-Screen Text",
      max: SCENE_ON_SCREEN_TEXT_MAX_CHARS,
      value: sceneEdits.onScreenText,
      onApply: onSceneOnScreenTextChange,
      preserveWhitespace: true,
    },
    motionPrompt: {
      label: "Motion Prompt",
      max: SCENE_MOTION_PROMPT_MAX_CHARS,
      value: sceneEdits.motionPrompt,
      onApply: onSceneMotionPromptChange,
    },
  };

  const activeSheet = sheetId ? sheetConfig[sheetId] : null;

  return (
    <div
      className="space-y-1.5"
      data-testid="studio-prompt-accordion"
    >
      <AccordionRow
        id="visualPrompt"
        open={openId === "visualPrompt"}
        onToggle={() => toggle("visualPrompt")}
        icon={<ImageIcon className="h-3 w-3" aria-hidden />}
        label="Visual Prompt"
        value={sceneEdits.visualPrompt}
        maxChars={SCENE_VISUAL_PROMPT_MAX_CHARS}
        dirty={isDirty("visualPrompt")}
        readOnly={fieldsReadOnly}
        onChange={onSceneVisualPromptChange}
        onExpand={() => setSheetId("visualPrompt")}
        copyTestId="studio-copy-scene-visual"
      />
      <AccordionRow
        id="narration"
        open={openId === "narration"}
        onToggle={() => toggle("narration")}
        icon={<Mic className="h-3 w-3" aria-hidden />}
        label="Narration"
        value={sceneEdits.narration}
        maxChars={SCENE_NARRATION_MAX_CHARS}
        dirty={isDirty("narration")}
        readOnly={fieldsReadOnly}
        onChange={onSceneNarrationChange}
        onExpand={() => setSheetId("narration")}
        copyTestId="studio-copy-scene-narration"
      />
      <AccordionRow
        id="voiceDirection"
        open={openId === "voiceDirection"}
        onToggle={() => toggle("voiceDirection")}
        icon={<Mic className="h-3 w-3" aria-hidden />}
        label="Voice Direction"
        value={sceneEdits.voiceDirection}
        maxChars={SCENE_VOICE_DIRECTION_MAX_CHARS}
        dirty={isDirty("voiceDirection")}
        readOnly={fieldsReadOnly}
        onChange={onSceneVoiceDirectionChange}
        onExpand={() => setSheetId("voiceDirection")}
        copyTestId="studio-copy-scene-voice-direction"
      />
      <AccordionRow
        id="onScreenText"
        open={openId === "onScreenText"}
        onToggle={() => toggle("onScreenText")}
        icon={<Type className="h-3 w-3" aria-hidden />}
        label="On-Screen Text"
        value={sceneEdits.onScreenText}
        maxChars={SCENE_ON_SCREEN_TEXT_MAX_CHARS}
        dirty={isDirty("onScreenText")}
        readOnly={fieldsReadOnly}
        onChange={onSceneOnScreenTextChange}
        onExpand={() => setSheetId("onScreenText")}
        copyTestId="studio-copy-scene-onscreen"
        preserveWhitespace
      />
      {showMotion ? (
        <AccordionRow
          id="motionPrompt"
          open={openId === "motionPrompt"}
          onToggle={() => toggle("motionPrompt")}
          icon={<Video className="h-3 w-3" aria-hidden />}
          label="Motion Prompt"
          value={sceneEdits.motionPrompt}
          maxChars={SCENE_MOTION_PROMPT_MAX_CHARS}
          dirty={isDirty("motionPrompt")}
          readOnly={fieldsReadOnly}
          onChange={onSceneMotionPromptChange}
          onExpand={() => setSheetId("motionPrompt")}
          copyTestId="studio-copy-scene-motion"
        />
      ) : null}

      {activeSheet ? (
        <PromptFieldSheet
          open={sheetId != null}
          onOpenChange={(next) => {
            if (!next) setSheetId(null);
          }}
          label={activeSheet.label}
          value={activeSheet.value}
          maxChars={activeSheet.max}
          preserveWhitespace={activeSheet.preserveWhitespace}
          readOnly={fieldsReadOnly}
          onApply={activeSheet.onApply}
        />
      ) : null}
    </div>
  );
}
