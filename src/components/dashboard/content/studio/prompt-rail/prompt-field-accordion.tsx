"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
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
  applyOstHeadlineLook,
  deriveOnScreenTextFromHeadlines,
  OST_HEADLINE_LOOK_IDS,
  OST_HEADLINE_LOOKS,
  OST_HEADLINE_TEXT_MAX_H1,
  OST_HEADLINE_TEXT_MAX_H2,
  OST_TITLE_COLOR_PRESETS,
  SCENE_MOTION_PROMPT_MAX_CHARS,
  SCENE_NARRATION_MAX_CHARS,
  SCENE_ON_SCREEN_TEXT_MAX_CHARS,
  SCENE_VISUAL_PROMPT_MAX_CHARS,
  SCENE_VOICE_DIRECTION_MAX_CHARS,
  normalizeOstTitleColorHex,
  ostHeadlinesEq,
  padOstHeadlines,
  resolveOstHeadlineSize,
  resolveOstHeadlineWeight,
  resolveOstTitleColorHex,
  type OstHeadline,
  type OstHeadlineLookId,
  type OstHeadlinePair,
  type OstHeadlineSize,
  type OstTitleColorPreset,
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
  onSceneOstAppearAfterChange: (v: number | null) => void;
  onSceneOstHideAtChange: (v: number | null) => void;
  onSceneOstTitleColorChange: (v: OstTitleColorPreset) => void;
  onSceneOstTitleColorHexChange: (v: string | null) => void;
  onSceneOstHeadlinesChange: (v: OstHeadlinePair) => void;
  onSceneMotionPromptChange: (v: string) => void;
  /** Baseline values for dirty indicator (optional). */
  savedSnapshot?: SceneEditFields | null;
  /** Path B — uploaded still is the plate; Visual Prompt is optional. */
  importedStill?: boolean;
  /** Measured voice length — cue max. Falls back to scene duration. */
  voiceDurationSeconds?: number;
};

function excerpt(value: string, max = 42): string {
  const oneLine = value.replace(/\s+/g, " ").trim();
  if (!oneLine) return "Empty";
  return oneLine.length > max ? `${oneLine.slice(0, max)}…` : oneLine;
}

function formatCount(n: number): string {
  return n.toLocaleString();
}

function parseOstCueSeconds(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

function OstCueInputs({
  appearAfter,
  hideAt,
  voiceDurationSeconds,
  readOnly,
  onAppearAfterChange,
  onHideAtChange,
  testIdSuffix = "",
}: {
  appearAfter: number | null;
  hideAt: number | null;
  voiceDurationSeconds?: number;
  readOnly: boolean;
  onAppearAfterChange: (v: number | null) => void;
  onHideAtChange: (v: number | null) => void;
  testIdSuffix?: string;
}) {
  const max =
    voiceDurationSeconds != null && voiceDurationSeconds > 0
      ? voiceDurationSeconds
      : undefined;

  return (
    <div
      className="grid grid-cols-2 gap-2 pt-1"
      data-testid={`studio-ost-cues${testIdSuffix}`}
    >
      <label className="space-y-0.5">
        <span className="text-[10px] font-medium uppercase tracking-[0.08em] text-text-muted">
          Appear after
        </span>
        <input
          type="number"
          inputMode="decimal"
          min={0}
          max={max}
          step={0.1}
          value={appearAfter ?? ""}
          placeholder="0"
          disabled={readOnly}
          onChange={(e) =>
            onAppearAfterChange(parseOstCueSeconds(e.target.value))
          }
          data-testid={`studio-ost-appear-after${testIdSuffix}`}
          className="w-full rounded-lg border border-border bg-background px-2 py-1 text-xs tabular-nums disabled:opacity-70"
        />
      </label>
      <label className="space-y-0.5">
        <span className="text-[10px] font-medium uppercase tracking-[0.08em] text-text-muted">
          Hide at
        </span>
        <input
          type="number"
          inputMode="decimal"
          min={0}
          max={max}
          step={0.1}
          value={hideAt ?? ""}
          placeholder="end"
          disabled={readOnly}
          onChange={(e) => onHideAtChange(parseOstCueSeconds(e.target.value))}
          data-testid={`studio-ost-hide-at${testIdSuffix}`}
          className="w-full rounded-lg border border-border bg-background px-2 py-1 text-xs tabular-nums disabled:opacity-70"
        />
      </label>
      <p className="col-span-2 text-[10px] leading-snug text-text-muted">
        Clock from scene start — not “stay this many seconds.” Appear 1 and Hide
        5 means on from 1s to 5s (clamped to the clip). 0 is immediate. Typing
        holds the titles; Play from start runs this clock.
      </p>
    </div>
  );
}

function OstColorPresets({
  value,
  customHex,
  readOnly,
  onChange,
  onHexChange,
  testIdSuffix = "",
}: {
  value: OstTitleColorPreset;
  customHex: string | null;
  readOnly: boolean;
  onChange: (v: OstTitleColorPreset) => void;
  onHexChange: (v: string | null) => void;
  testIdSuffix?: string;
}) {
  const resolved = resolveOstTitleColorHex(value, customHex);
  const customActive = normalizeOstTitleColorHex(customHex) != null;
  const [hexDraft, setHexDraft] = useState(customHex ?? "");

  useEffect(() => {
    setHexDraft(customHex ?? "");
  }, [customHex]);

  return (
    <div className="space-y-1.5 pt-1" data-testid={`studio-ost-title-color${testIdSuffix}`}>
      <span className="text-[10px] font-medium uppercase tracking-[0.08em] text-text-muted">
        Title color
      </span>
      <div className="flex flex-wrap gap-1.5">
        {(
          Object.values(OST_TITLE_COLOR_PRESETS) as {
            id: OstTitleColorPreset;
            label: string;
            hex: string;
          }[]
        ).map((preset) => {
          const selected = !customActive && value === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              disabled={readOnly}
              onClick={() => {
                onChange(preset.id);
              }}
              data-testid={`studio-ost-title-color-${preset.id}${testIdSuffix}`}
              data-selected={selected ? "true" : "false"}
              className={cn(
                "inline-flex items-center gap-1 rounded-lg border px-1.5 py-1 text-[10px] disabled:opacity-70",
                selected
                  ? "border-ring bg-background"
                  : "border-border/60 bg-card/40"
              )}
            >
              <span
                className="h-3.5 w-3.5 rounded-full border border-border/80"
                style={{ backgroundColor: preset.hex }}
                aria-hidden
              />
              {preset.label}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2">
        <label className="inline-flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.08em] text-text-muted">
          Custom
          <input
            type="color"
            value={resolved}
            disabled={readOnly}
            onChange={(e) => {
              const hex = e.target.value.toUpperCase();
              setHexDraft(hex);
              onHexChange(hex);
            }}
            data-testid={`studio-ost-title-color-custom${testIdSuffix}`}
            className="h-6 w-7 cursor-pointer rounded border border-border bg-background p-0 disabled:opacity-70"
          />
        </label>
        <input
          type="text"
          value={hexDraft}
          placeholder="#RRGGBB"
          spellCheck={false}
          disabled={readOnly}
          onChange={(e) => {
            const raw = e.target.value;
            setHexDraft(raw);
            const trimmed = raw.trim();
            if (trimmed === "") {
              onHexChange(null);
              return;
            }
            const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
            const normalized = normalizeOstTitleColorHex(withHash);
            if (normalized) onHexChange(normalized);
          }}
          data-testid={`studio-ost-title-color-hex${testIdSuffix}`}
          className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2 py-1 font-mono text-[11px] uppercase tabular-nums disabled:opacity-70"
        />
      </div>
    </div>
  );
}

function OstLookChips({
  pair,
  readOnly,
  onChange,
}: {
  pair: OstHeadlinePair;
  readOnly: boolean;
  onChange: (next: OstHeadlinePair) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5 pt-0.5" data-testid="studio-ost-looks">
      {OST_HEADLINE_LOOK_IDS.map((id: OstHeadlineLookId) => (
        <button
          key={id}
          type="button"
          disabled={readOnly}
          onClick={() => onChange(applyOstHeadlineLook(id, pair))}
          data-testid={`studio-ost-look-${id}`}
          className="rounded-lg border border-border/60 bg-card/40 px-1.5 py-1 text-[10px] disabled:opacity-70"
        >
          {OST_HEADLINE_LOOKS[id].label}
        </button>
      ))}
    </div>
  );
}

function OstHeadlineEditor({
  index,
  headline,
  pair,
  readOnly,
  voiceDurationSeconds,
  onChange,
}: {
  index: 0 | 1;
  headline: OstHeadline;
  pair: OstHeadlinePair;
  readOnly: boolean;
  voiceDurationSeconds?: number;
  onChange: (next: OstHeadlinePair) => void;
}) {
  const suffix = index === 0 ? "-h1" : "-h2";
  const max =
    index === 0 ? OST_HEADLINE_TEXT_MAX_H1 : OST_HEADLINE_TEXT_MAX_H2;
  const size = resolveOstHeadlineSize(headline.size);
  const weight = resolveOstHeadlineWeight(headline.weight);
  const pairRef = useRef(pair);
  pairRef.current = pair;

  function patch(partial: Partial<OstHeadline>) {
    const current = pairRef.current;
    const next: OstHeadlinePair =
      index === 0
        ? [{ ...current[0], ...partial }, current[1]]
        : [current[0], { ...current[1], ...partial }];
    pairRef.current = next;
    onChange(next);
  }

  return (
    <div className="space-y-1.5 border-t border-border/40 pt-2" data-testid={`studio-ost-headline-${index + 1}`}>
      <span className="text-[10px] font-medium uppercase tracking-[0.08em] text-text-muted">
        {index === 0 ? "Headline 1" : "Headline 2"}
      </span>
      <textarea
        className="min-h-[3.5rem] w-full resize-y rounded-lg border border-border bg-background px-2 py-1.5 text-xs leading-relaxed disabled:opacity-70"
        value={headline.text}
        rows={3}
        readOnly={readOnly}
        disabled={readOnly}
        maxLength={max}
        onChange={(e) => patch({ text: e.target.value.slice(0, max) })}
        data-testid={`studio-ost-headline-${index + 1}-field`}
        style={{ whiteSpace: "pre-wrap" }}
      />
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[10px] font-medium uppercase tracking-[0.08em] text-text-muted">
          Weight
        </span>
        {(["regular", "bold"] as const).map((w) => (
          <button
            key={w}
            type="button"
            disabled={readOnly}
            onClick={() => patch({ weight: w })}
            data-testid={`studio-ost-weight-${w}${suffix}`}
            data-selected={weight === w ? "true" : "false"}
            className={cn(
              "rounded-lg border px-1.5 py-0.5 text-[10px] disabled:opacity-70",
              weight === w
                ? "border-ring bg-background"
                : "border-border/60 bg-card/40"
            )}
          >
            {w === "bold" ? "Bold" : "Regular"}
          </button>
        ))}
        <span className="ml-1 text-[10px] font-medium uppercase tracking-[0.08em] text-text-muted">
          Size
        </span>
        {(["s", "m", "l"] as OstHeadlineSize[]).map((s) => (
          <button
            key={s}
            type="button"
            disabled={readOnly}
            onClick={() => patch({ size: s })}
            data-testid={`studio-ost-size-${s}${suffix}`}
            data-selected={size === s ? "true" : "false"}
            className={cn(
              "rounded-lg border px-1.5 py-0.5 text-[10px] uppercase disabled:opacity-70",
              size === s
                ? "border-ring bg-background"
                : "border-border/60 bg-card/40"
            )}
          >
            {s}
          </button>
        ))}
      </div>
      <OstCueInputs
        appearAfter={headline.appearAfterSeconds ?? null}
        hideAt={headline.hideAtSeconds ?? null}
        voiceDurationSeconds={voiceDurationSeconds}
        readOnly={readOnly}
        testIdSuffix={suffix}
        onAppearAfterChange={(v) => patch({ appearAfterSeconds: v })}
        onHideAtChange={(v) => patch({ hideAtSeconds: v })}
      />
      <OstColorPresets
        value={headline.color ?? "sage"}
        customHex={headline.colorHex ?? null}
        readOnly={readOnly}
        testIdSuffix={suffix}
        onChange={(color) => patch({ color, colorHex: null })}
        onHexChange={(colorHex) => patch({ colorHex })}
      />
    </div>
  );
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
  emptyExcerpt?: string;
  afterField?: ReactNode;
  hideField?: boolean;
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
  emptyExcerpt,
  afterField,
  hideField,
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
              {value.trim() ? excerpt(value) : (emptyExcerpt ?? excerpt(value))}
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
          {hideField ? null : (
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
          )}
          <button
            type="button"
            className="inline-flex items-center gap-1 text-[10px] text-text-muted underline-offset-2 hover:underline"
            onClick={onExpand}
            data-testid={`studio-prompt-accordion-${id}-expand`}
          >
            <Expand className="h-3 w-3" aria-hidden />
            Expand
          </button>
          {afterField}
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
  onSceneOstAppearAfterChange: _onSceneOstAppearAfterChange,
  onSceneOstHideAtChange: _onSceneOstHideAtChange,
  onSceneOstTitleColorChange: _onSceneOstTitleColorChange,
  onSceneOstTitleColorHexChange: _onSceneOstTitleColorHexChange,
  onSceneOstHeadlinesChange,
  onSceneMotionPromptChange,
  savedSnapshot = null,
  importedStill = false,
  voiceDurationSeconds,
}: PromptFieldAccordionProps) {
  const [openId, setOpenId] = useState<PromptSectionId | null>("visualPrompt");
  const [sheetId, setSheetId] = useState<PromptSectionId | null>(null);

  const showMotion = sceneEdits.assetType === ("video" as SceneAssetType);

  function toggle(id: PromptSectionId) {
    setOpenId((prev) => (prev === id ? null : id));
  }

  function isDirty(id: PromptSectionId): boolean {
    if (!savedSnapshot) return false;
    if (id === "onScreenText") {
      return (
        sceneEdits.onScreenText !== savedSnapshot.onScreenText ||
        sceneEdits.ostAppearAfterSeconds !==
          savedSnapshot.ostAppearAfterSeconds ||
        sceneEdits.ostHideAtSeconds !== savedSnapshot.ostHideAtSeconds ||
        sceneEdits.ostTitleColor !== savedSnapshot.ostTitleColor ||
        sceneEdits.ostTitleColorHex !== savedSnapshot.ostTitleColorHex ||
        !ostHeadlinesEq(sceneEdits.ostHeadlines, savedSnapshot.ostHeadlines)
      );
    }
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
        emptyExcerpt={
          importedStill
            ? "Optional — you uploaded the still"
            : "Required to generate an image"
        }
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
        value={
          deriveOnScreenTextFromHeadlines(sceneEdits.ostHeadlines) ||
          sceneEdits.onScreenText
        }
        maxChars={SCENE_ON_SCREEN_TEXT_MAX_CHARS}
        dirty={isDirty("onScreenText")}
        readOnly={fieldsReadOnly}
        onChange={onSceneOnScreenTextChange}
        onExpand={() => setSheetId("onScreenText")}
        copyTestId="studio-copy-scene-onscreen"
        preserveWhitespace
        hideField
        afterField={
          <>
            <OstLookChips
              pair={padOstHeadlines(sceneEdits.ostHeadlines)}
              readOnly={fieldsReadOnly}
              onChange={(next) => {
                onSceneOstHeadlinesChange(next);
                onSceneOnScreenTextChange(
                  deriveOnScreenTextFromHeadlines(next)
                );
              }}
            />
            <OstHeadlineEditor
              index={0}
              headline={padOstHeadlines(sceneEdits.ostHeadlines)[0]}
              pair={padOstHeadlines(sceneEdits.ostHeadlines)}
              readOnly={fieldsReadOnly}
              voiceDurationSeconds={voiceDurationSeconds}
              onChange={(next) => {
                onSceneOstHeadlinesChange(next);
                onSceneOnScreenTextChange(
                  deriveOnScreenTextFromHeadlines(next)
                );
              }}
            />
            <OstHeadlineEditor
              index={1}
              headline={padOstHeadlines(sceneEdits.ostHeadlines)[1]}
              pair={padOstHeadlines(sceneEdits.ostHeadlines)}
              readOnly={fieldsReadOnly}
              voiceDurationSeconds={voiceDurationSeconds}
              onChange={(next) => {
                onSceneOstHeadlinesChange(next);
                onSceneOnScreenTextChange(
                  deriveOnScreenTextFromHeadlines(next)
                );
              }}
            />
          </>
        }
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
