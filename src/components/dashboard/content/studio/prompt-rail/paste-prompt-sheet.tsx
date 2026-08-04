"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

type PastePromptSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sceneLabel: string;
  busy?: boolean;
  error?: string | null;
  /** Fill succeeded, but something needs the user's attention. */
  notice?: string | null;
  onFillScene: (
    prompt: string
  ) => void | Promise<void | boolean | { ok: boolean; error?: string }>;
};

export function PastePromptSheet({
  open,
  onOpenChange,
  sceneLabel,
  busy = false,
  error = null,
  notice = null,
  onFillScene,
}: PastePromptSheetProps) {
  const [prompt, setPrompt] = useState("");

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (!next) setPrompt("");
        onOpenChange(next);
      }}
    >
      <SheetContent
        side="right"
        className="sm:max-w-md"
        data-testid="studio-paste-prompt-sheet"
      >
        <SheetHeader>
          <SheetTitle>Paste scene prompt</SheetTitle>
          <SheetDescription>
            Paste a labeled master brief for {sceneLabel} with optional
            CHARACTER / CHARACTER PROMPT / CHARACTER IDENTITY, CHARACTER
            CONTINUITY / CHARACTER CONTINUITY PROMPT, Visual Prompt, Narration,
            Voice Direction, On-Screen Text, ASSET TYPE (image or video), and
            Motion Prompt (when ASSET TYPE is video). Voice Direction is TTS delivery style
            only — not spoken. A CHARACTER block puts the character in this
            scene, and defines the Short-level Character Profile when none
            exists yet. Fields are filled for review — nothing is generated
            until you Save Scene and run each asset step.
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-1 flex-col gap-2 px-4">
          <textarea
            className="min-h-[220px] w-full resize-y rounded-lg border border-border bg-card px-3 py-2 text-xs text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={`SCENE 1\n\nCHARACTER NAME\n…\n\nCHARACTER IDENTITY\n…\n\nCHARACTER CONTINUITY PROMPT\n…\n\nVISUAL PROMPT\n…\n\nNARRATION\n…\n\nVOICE DIRECTION\n…\n\nON-SCREEN TEXT\n…\n\nASSET TYPE\nvideo\n\nMOTION PROMPT\n…`}
            disabled={busy}
            data-testid="studio-paste-prompt-textarea"
          />
          {error ? (
            <p
              className="text-[11px] text-destructive"
              data-testid="studio-paste-prompt-error"
              role="alert"
            >
              {error}
            </p>
          ) : null}
          {!error && notice ? (
            <p
              className="text-[11px] text-text-muted"
              data-testid="studio-paste-prompt-notice"
              role="status"
            >
              {notice}
            </p>
          ) : null}
        </div>
        <SheetFooter>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
            data-testid="studio-paste-prompt-cancel"
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={busy || !prompt.trim()}
            onClick={() => {
              void onFillScene(prompt.trim());
            }}
            data-testid="studio-paste-prompt-fill"
          >
            {busy ? "Extracting…" : "Fill Scene"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
