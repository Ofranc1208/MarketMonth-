"use client";

import { UserPlus, UserRound } from "lucide-react";

import type { PrimaryCharacterDraft } from "../../hooks/use-atom-content-studio";

export type SceneCharacterLinkProps = {
  /** Short-level profile (WHO). No profile → nothing to add to a scene. */
  character: PrimaryCharacterDraft | undefined;
  /** The scene's current link (SceneEditFields.characterId). */
  linkedId: string;
  disabled: boolean;
  onChange: (characterId: string) => void;
};

/**
 * Per-scene character presence. The identity text lives once on the Short-level
 * profile; a scene either links to it or does not. Unlinked scenes render with
 * no character wording at all, which keeps product shots and text slides clean.
 */
export function SceneCharacterLink({
  character,
  linkedId,
  disabled,
  onChange,
}: SceneCharacterLinkProps) {
  const characterId = character?.id.trim() ?? "";
  const hasProfile = Boolean(
    characterId ||
      character?.name.trim() ||
      character?.identityPrompt.trim()
  );
  if (!character || !hasProfile) return null;

  const linked = linkedId.trim().length > 0 && linkedId.trim() === characterId;
  const name = character.name.trim() || "Character";

  return (
    <div className="studio-asset-panel__section" data-testid="studio-scene-character">
      <div className="studio-asset-panel__row-label">
        <p className="studio-asset-panel__section-label">Character</p>
        <p className="studio-asset-panel__helper studio-asset-panel__helper--inline">
          Is {name} in this scene?
        </p>
      </div>
      <div className="studio-asset-inline">
        {linked ? (
          <>
            <span
              className="studio-asset-inline__label"
              data-testid="studio-scene-character-linked"
            >
              <UserRound className="h-3 w-3" aria-hidden />
              {name} is in this scene
            </span>
            <button
              type="button"
              className="studio-asset-btn studio-asset-btn--ghost studio-asset-btn--compact"
              disabled={disabled}
              data-testid="studio-scene-character-remove"
              onClick={() => onChange("")}
            >
              Remove from scene
            </button>
          </>
        ) : (
          <button
            type="button"
            className="studio-asset-btn studio-asset-btn--compact"
            disabled={disabled || !characterId}
            title={
              characterId
                ? undefined
                : "Save the character profile first"
            }
            data-testid="studio-scene-character-add"
            onClick={() => onChange(characterId)}
          >
            <UserPlus className="mr-1.5 h-3 w-3" aria-hidden />
            Add {name} to this scene
          </button>
        )}
      </div>
      <p className="studio-asset-panel__hint">
        {linked
          ? `${name}'s identity and continuity text is added to this scene's image prompt.`
          : "This scene renders with no character wording — right for product shots and text slides."}
      </p>
    </div>
  );
}
