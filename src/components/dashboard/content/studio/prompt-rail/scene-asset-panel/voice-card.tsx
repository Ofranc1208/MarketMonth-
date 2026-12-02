"use client";

import { useEffect, useState } from "react";
import { Mic } from "lucide-react";

import {
  narratorById,
  narratorSampleUrl,
  resolveNarratorId,
  voicesForGender,
} from "@/brain/render/voice-library";

import type { AssetActionState } from "./asset-action-state";
import { StatusBadge } from "./status-badge";

/** One element so starting a sample stops the previous one. */
let sharedSample: HTMLAudioElement | null = null;
let sampleToken = 0;

export type VoiceCardProps = {
  state: AssetActionState;
  fieldsReadOnly?: boolean;
  projectNarrator?: string;
  sceneNarrator?: string;
  onProjectNarratorChange?: (voiceId: string) => void;
  onSceneNarratorChange?: (voiceId: string) => void;
  onGenerateSceneVoice?: () => void | Promise<boolean>;
  onClearSceneVoice?: () => void | Promise<boolean>;
};

export function VoiceCard({
  state,
  fieldsReadOnly = false,
  projectNarrator = "",
  sceneNarrator = "",
  onProjectNarratorChange,
  onSceneNarratorChange,
  onGenerateSceneVoice,
  onClearSceneVoice,
}: VoiceCardProps) {
  const {
    hasVoiceAudio,
    durableVoice,
    voiceStatus,
    voiceDisabled,
    voiceDisabledReason,
    voiceLabel,
    voiceBusy,
    voiceFailed,
    voiceErrorMessage,
  } = state;

  const resolvedId = resolveNarratorId({
    scene: sceneNarrator,
    project: projectNarrator,
  });
  const resolved = narratorById(resolvedId)!;
  const sceneOnly = sceneNarrator.trim().length > 0;
  const choices = voicesForGender(resolved.gender);
  const savedVoice = durableVoice?.voiceNameUsed?.trim() ?? "";
  const [sampleError, setSampleError] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      sharedSample?.pause();
    };
  }, []);

  const applyVoice = (id: string, only = sceneOnly) => {
    if (only) {
      onSceneNarratorChange?.(id);
      return;
    }
    onProjectNarratorChange?.(id);
    if (sceneNarrator.trim()) onSceneNarratorChange?.("");
  };

  const playSample = () => {
    setSampleError(null);
    const token = ++sampleToken;
    if (!sharedSample) sharedSample = new Audio();
    const audio = sharedSample;
    audio.pause();
    audio.onerror = null;
    audio.src = narratorSampleUrl(resolved.id);
    setPlayingId(resolved.id);
    audio.onended = () => {
      if (token !== sampleToken) return;
      setPlayingId(null);
    };
    audio.onerror = () => {
      if (token !== sampleToken) return;
      setPlayingId(null);
      setSampleError("Sample unavailable");
    };
    void audio.play().catch(() => {
      if (token !== sampleToken) return;
      setPlayingId(null);
      setSampleError("Sample unavailable");
    });
  };

  return (
    <div className="studio-asset-card" data-testid="studio-voiceover-card">
      <div className="studio-asset-card__head">
        <span className="studio-asset-card__icon" aria-hidden>
          <Mic className="h-3 w-3" />
        </span>
        <h3 className="studio-asset-card__title">Voiceover</h3>
        <StatusBadge
          tone={voiceStatus.tone}
          testId={
            hasVoiceAudio &&
            durableVoice?.durationSeconds != null &&
            durableVoice.durationSeconds > 0
              ? "studio-voice-duration"
              : hasVoiceAudio && durableVoice?.durationSeconds == null
                ? "studio-voice-duration-unverified"
                : undefined
          }
        >
          {voiceStatus.label}
        </StatusBadge>
      </div>

      {hasVoiceAudio && durableVoice?.assetUrl ? (
        <audio
          controls
          preload="metadata"
          src={durableVoice.assetUrl}
          className="studio-asset-audio__player"
          data-testid="studio-voice-audio"
        />
      ) : null}

      <div className="studio-narrator" data-testid="studio-narrator">
        <p className="studio-asset-panel__section-label">Voice type</p>
        <div
          className="studio-asset-type"
          role="group"
          aria-label="Voice type"
          data-testid="studio-narrator-gender"
        >
          {(["male", "female"] as const).map((gender) => (
            <button
              key={gender}
              type="button"
              className="studio-asset-type__btn"
              data-active={resolved.gender === gender ? "true" : "false"}
              aria-pressed={resolved.gender === gender}
              disabled={fieldsReadOnly}
              onClick={() => {
                if (resolved.gender === gender) return;
                const next = voicesForGender(gender)[0];
                if (next) applyVoice(next.id);
              }}
            >
              {gender === "male" ? "Male" : "Female"}
            </button>
          ))}
        </div>
        <label className="studio-narrator__select" htmlFor="studio-narrator-voice">
          <span className="studio-asset-panel__section-label">Select narrator</span>
          <select
            id="studio-narrator-voice"
            data-testid="studio-narrator-voice"
            value={resolved.id}
            disabled={fieldsReadOnly}
            onChange={(event) => applyVoice(event.target.value)}
          >
            {choices.map((voice) => (
              <option key={voice.id} value={voice.id}>
                {voice.id}
              </option>
            ))}
          </select>
        </label>
        <div className="studio-narrator__meta">
          <p className="studio-narrator__label">
            {resolved.id}
            <span>{resolved.label}</span>
          </p>
          <button
            type="button"
            className="studio-asset-btn studio-asset-btn--compact studio-narrator__listen"
            data-testid="studio-narrator-listen"
            disabled={fieldsReadOnly}
            onClick={playSample}
          >
            {playingId === resolved.id ? "Playing" : "Listen"}
          </button>
        </div>
        <label className="studio-narrator__scene-only">
          <input
            type="checkbox"
            data-testid="studio-narrator-scene-only"
            checked={sceneOnly}
            disabled={fieldsReadOnly}
            onChange={(event) => {
              if (event.target.checked) {
                onSceneNarratorChange?.(resolved.id);
                return;
              }
              onProjectNarratorChange?.(resolved.id);
              onSceneNarratorChange?.("");
            }}
          />
          This scene only
        </label>
        {sampleError ? (
          <p className="studio-asset-panel__hint" data-testid="studio-narrator-sample-error">
            {sampleError}
          </p>
        ) : null}
        {savedVoice && savedVoice !== resolved.id ? (
          <p className="studio-asset-panel__hint" data-testid="studio-narrator-saved-voice">
            Saved voiceover uses {savedVoice}. Generate Voice to apply {resolved.id}.
          </p>
        ) : null}
      </div>

      <div className="studio-asset-card__actions studio-asset-card__actions--row">
        <button
          type="button"
          className="studio-asset-btn studio-asset-btn--compact"
          disabled={voiceDisabled}
          title={voiceDisabledReason ?? undefined}
          data-testid="studio-generate-voice"
          onClick={() => {
            void onGenerateSceneVoice?.();
          }}
        >
          {voiceLabel}
        </button>
        {hasVoiceAudio && onClearSceneVoice ? (
          <button
            type="button"
            className="studio-asset-btn studio-asset-btn--ghost studio-asset-btn--compact"
            disabled={voiceBusy}
            title="Remove the current scene voice from the package"
            data-testid="studio-clear-voice"
            onClick={() => {
              void onClearSceneVoice();
            }}
          >
            Clear
          </button>
        ) : null}
      </div>

      {durableVoice?.status === "stubbed" ? (
        <p
          className="studio-asset-panel__hint"
          data-testid="studio-voice-stub-hint"
        >
          Voice stubbed — set MM_VOICE_RENDER=live for TTS
        </p>
      ) : null}
      {voiceFailed && voiceErrorMessage ? (
        <p
          className="studio-asset-panel__error studio-asset-panel__error--clamp"
          data-testid="studio-voice-error"
          title={voiceErrorMessage}
        >
          {voiceErrorMessage}
        </p>
      ) : null}
    </div>
  );
}
