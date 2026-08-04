"use client";

import { ChevronRight, UserRound } from "lucide-react";

import type { PrimaryCharacterDraft } from "../../hooks/use-atom-content-studio";

export type CharacterStatusLabel =
  | "Needs setup"
  | "Reference selected"
  | "Identity locked";

export function characterStatusLabel(
  character: PrimaryCharacterDraft
): CharacterStatusLabel {
  if (character.status === "locked" && character.identityPrompt.trim()) {
    return "Identity locked";
  }
  if (character.referenceImageUrl.trim() || character.referenceAssetRef.trim()) {
    return "Reference selected";
  }
  if (!character.id.trim() && !character.name.trim() && !character.identityPrompt.trim()) {
    return "Needs setup";
  }
  if (character.identityPrompt.trim() || character.name.trim()) {
    return character.referenceImageUrl.trim()
      ? "Reference selected"
      : "Needs setup";
  }
  return "Needs setup";
}

type CharacterProfileCardProps = {
  character: PrimaryCharacterDraft;
  onOpen: () => void;
  readOnly?: boolean;
};

export function CharacterProfileCard({
  character,
  onOpen,
  readOnly = false,
}: CharacterProfileCardProps) {
  const status = characterStatusLabel(character);
  const name =
    character.name.trim() ||
    (status === "Needs setup" ? "Add recurring character" : "Unnamed character");
  const thumb = character.referenceImageUrl.trim();

  return (
    <button
      type="button"
      className="flex w-full items-center gap-2 rounded-xl border border-border/60 bg-card/40 px-2.5 py-1.5 text-left transition-colors hover:bg-card/70 disabled:opacity-70"
      onClick={onOpen}
      disabled={readOnly}
      data-testid="studio-character-card"
      aria-label={`Character: ${name}. ${status}. Open editor.`}
    >
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border/50 bg-background"
        data-testid="studio-character-thumb"
      >
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element -- remote CDN still URL
          <img
            src={thumb}
            alt=""
            className="h-full w-full object-cover"
          />
        ) : (
          <UserRound className="h-4 w-4 text-text-muted" aria-hidden />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[10px] font-medium uppercase tracking-[0.1em] text-text-muted">
          Character
        </span>
        <span
          className="block truncate text-xs font-medium text-foreground"
          data-testid="studio-character-name"
        >
          {name}
        </span>
        <span
          className="block truncate text-[10px] text-text-muted"
          data-testid="studio-character-status"
        >
          {status}
        </span>
      </span>
      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-text-muted" aria-hidden />
    </button>
  );
}
