"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ClipboardPaste, Copy } from "lucide-react";

import {
  PRIMARY_CHARACTER_CONTINUITY_MAX_CHARS,
  PRIMARY_CHARACTER_IDENTITY_MAX_CHARS,
  PRIMARY_CHARACTER_NAME_MAX_CHARS,
} from "@/brain/content-studio";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

import type { PrimaryCharacterDraft } from "../../hooks/use-atom-content-studio";

type CharacterProfileSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: PrimaryCharacterDraft;
  onChange: (next: PrimaryCharacterDraft) => void;
  onSave: (draft: PrimaryCharacterDraft) => void | Promise<boolean>;
  approvedSceneImageUrl?: string | null;
  approvedSceneAssetRef?: string | null;
  busy?: boolean;
  readOnly?: boolean;
};

export function CharacterProfileSheet({
  open,
  onOpenChange,
  value,
  onChange,
  onSave,
  approvedSceneImageUrl,
  approvedSceneAssetRef,
  busy = false,
  readOnly = false,
}: CharacterProfileSheetProps) {
  const [draft, setDraft] = useState(value);
  const [copied, setCopied] = useState(false);
  const [pasteHint, setPasteHint] = useState<string | null>(null);
  const identityRef = useRef<HTMLTextAreaElement>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    };
  }, []);

  function handleOpenChange(next: boolean) {
    if (busy) return;
    if (next) {
      setDraft(value);
      setPasteHint(null);
    }
    onOpenChange(next);
  }

  function update(partial: Partial<PrimaryCharacterDraft>) {
    setDraft((prev) => ({ ...prev, ...partial }));
  }

  async function copyPrompt() {
    const text = [draft.identityPrompt, draft.continuityPrompt]
      .map((s) => s.trim())
      .filter(Boolean)
      .join("\n\n");
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  async function pasteIntoIdentity() {
    setPasteHint(null);
    try {
      if (!navigator.clipboard?.readText) {
        identityRef.current?.focus();
        setPasteHint("Press Ctrl+V to paste into Identity Prompt");
        return;
      }
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        identityRef.current?.focus();
        setPasteHint("Clipboard empty — press Ctrl+V after copying");
        return;
      }
      update({ identityPrompt: text });
      onChange({ ...draft, identityPrompt: text });
    } catch {
      identityRef.current?.focus();
      setPasteHint("Press Ctrl+V to paste into Identity Prompt");
    }
  }

  function useApprovedReference() {
    if (!approvedSceneImageUrl?.trim() && !approvedSceneAssetRef?.trim()) {
      return;
    }
    const next = {
      ...draft,
      ...(approvedSceneImageUrl?.trim()
        ? { referenceImageUrl: approvedSceneImageUrl.trim() }
        : {}),
      ...(approvedSceneAssetRef?.trim()
        ? { referenceAssetRef: approvedSceneAssetRef.trim() }
        : {}),
    };
    setDraft(next);
    onChange(next);
  }

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent
        side="right"
        className="sm:max-w-md"
        data-testid="studio-character-sheet"
      >
        <SheetHeader>
          <SheetTitle>Character Profile</SheetTitle>
          <SheetDescription>
            Define the recurring person once for this Short. Scenes reference
            this profile — they do not store a full copy of the Character
            Prompt.
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 pb-2">
          <label className="space-y-1">
            <span className="text-[10px] font-medium uppercase tracking-[0.1em] text-text-muted">
              Character name
            </span>
            <input
              className="h-8 w-full rounded-lg border border-border bg-background px-2 text-xs"
              value={draft.name}
              disabled={readOnly || busy}
              maxLength={PRIMARY_CHARACTER_NAME_MAX_CHARS}
              placeholder="e.g. Nighttime Woman"
              onChange={(e) => update({ name: e.target.value })}
              data-testid="studio-character-name-input"
            />
          </label>

          <div className="space-y-1">
            <span className="text-[10px] font-medium uppercase tracking-[0.1em] text-text-muted">
              Reference image
            </span>
            <div
              className="flex h-28 items-center justify-center overflow-hidden rounded-lg border border-border/60 bg-background"
              data-testid="studio-character-reference-preview"
            >
              {draft.referenceImageUrl.trim() ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={draft.referenceImageUrl}
                  alt=""
                  className="h-full w-full object-contain"
                />
              ) : (
                <span className="px-3 text-center text-[10px] text-text-muted">
                  No reference selected
                </span>
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              className="h-8 w-full rounded-xl text-xs"
              disabled={
                readOnly ||
                busy ||
                (!approvedSceneImageUrl?.trim() &&
                  !approvedSceneAssetRef?.trim())
              }
              onClick={useApprovedReference}
              data-testid="studio-character-use-scene-image"
            >
              Use current approved scene image as reference
            </Button>
          </div>

          <label className="space-y-1">
            <span className="text-[10px] font-medium uppercase tracking-[0.1em] text-text-muted">
              Identity Prompt
            </span>
            <textarea
              ref={identityRef}
              className="min-h-[120px] w-full resize-y rounded-lg border border-border bg-background px-2 py-1.5 text-xs leading-relaxed"
              value={draft.identityPrompt}
              disabled={readOnly || busy}
              maxLength={PRIMARY_CHARACTER_IDENTITY_MAX_CHARS}
              onChange={(e) => update({ identityPrompt: e.target.value })}
              data-testid="studio-character-identity-input"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-medium uppercase tracking-[0.1em] text-text-muted">
              Continuity Prompt
            </span>
            <textarea
              className="min-h-[96px] w-full resize-y rounded-lg border border-border bg-background px-2 py-1.5 text-xs leading-relaxed"
              value={draft.continuityPrompt}
              disabled={readOnly || busy}
              maxLength={PRIMARY_CHARACTER_CONTINUITY_MAX_CHARS}
              onChange={(e) => update({ continuityPrompt: e.target.value })}
              data-testid="studio-character-continuity-input"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-medium uppercase tracking-[0.1em] text-text-muted">
              Status
            </span>
            <select
              className="h-8 w-full rounded-lg border border-border bg-background px-2 text-xs"
              value={draft.status}
              disabled={readOnly || busy}
              onChange={(e) =>
                update({
                  status: e.target.value === "locked" ? "locked" : "draft",
                })
              }
              data-testid="studio-character-status-select"
            >
              <option value="draft">draft</option>
              <option value="locked">locked</option>
            </select>
          </label>

          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              variant="outline"
              className="h-8 rounded-xl px-2.5 text-xs"
              onClick={() => {
                void copyPrompt();
              }}
              disabled={!draft.identityPrompt.trim() && !draft.continuityPrompt.trim()}
              data-testid="studio-character-copy"
            >
              {copied ? (
                <Check className="mr-1.5 h-3.5 w-3.5" aria-hidden />
              ) : (
                <Copy className="mr-1.5 h-3.5 w-3.5" aria-hidden />
              )}
              Copy Prompt
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-8 rounded-xl px-2.5 text-xs"
              onClick={() => {
                void pasteIntoIdentity();
              }}
              disabled={readOnly || busy}
              data-testid="studio-character-paste"
            >
              <ClipboardPaste className="mr-1.5 h-3.5 w-3.5" aria-hidden />
              Paste
            </Button>
          </div>
          {pasteHint ? (
            <p
              className="text-[11px] text-text-muted"
              data-testid="studio-character-paste-hint"
              role="status"
            >
              {pasteHint}
            </p>
          ) : null}
        </div>

        <SheetFooter>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => handleOpenChange(false)}
            data-testid="studio-character-cancel"
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={readOnly || busy}
            onClick={() => {
              void (async () => {
                const ok = await onSave(draft);
                if (ok) handleOpenChange(false);
              })();
            }}
            data-testid="studio-character-save"
          >
            {busy ? "Saving…" : "Save Character"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
