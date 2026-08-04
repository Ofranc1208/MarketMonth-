"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ClipboardPaste, Copy } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

type PromptFieldSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label: string;
  value: string;
  maxChars: number;
  /** Preserve exact whitespace (onScreenText). */
  preserveWhitespace?: boolean;
  readOnly?: boolean;
  onApply: (next: string) => void;
};

export function PromptFieldSheet({
  open,
  onOpenChange,
  label,
  value,
  maxChars,
  preserveWhitespace = false,
  readOnly = false,
  onApply,
}: PromptFieldSheetProps) {
  const [draft, setDraft] = useState(value);
  const [copied, setCopied] = useState(false);
  const [pasteHint, setPasteHint] = useState<string | null>(null);
  const [validation, setValidation] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    };
  }, []);

  function handleOpenChange(next: boolean) {
    if (next) {
      setDraft(value);
      setPasteHint(null);
      setValidation(null);
    }
    onOpenChange(next);
  }

  const dirty = draft !== value;
  const overLimit = draft.length > maxChars;

  async function copyField() {
    if (!draft) return;
    try {
      await navigator.clipboard.writeText(draft);
      setCopied(true);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  async function pasteField() {
    setPasteHint(null);
    try {
      if (!navigator.clipboard?.readText) {
        textareaRef.current?.focus();
        setPasteHint("Press Ctrl+V to paste");
        return;
      }
      const text = await navigator.clipboard.readText();
      setDraft(text);
    } catch {
      textareaRef.current?.focus();
      setPasteHint("Press Ctrl+V to paste");
    }
  }

  function apply() {
    if (overLimit) {
      setValidation(`${label} exceeds ${maxChars.toLocaleString()} characters`);
      return;
    }
    onApply(draft);
    handleOpenChange(false);
  }

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent
        side="right"
        className="sm:max-w-lg"
        data-testid="studio-prompt-field-sheet"
        data-field={label}
      >
        <SheetHeader>
          <SheetTitle>{label}</SheetTitle>
          <SheetDescription>
            Full editor — Apply updates the Manual draft. Save Scene persists.
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-2 px-4">
          <div className="flex items-center justify-between gap-2 text-[10px] text-text-muted">
            <span data-testid="studio-prompt-field-count">
              {draft.length.toLocaleString()} / {maxChars.toLocaleString()}
            </span>
            {dirty ? (
              <span data-testid="studio-prompt-field-unsaved">Unsaved</span>
            ) : null}
          </div>
          <textarea
            ref={textareaRef}
            className="min-h-[320px] w-full flex-1 resize-y rounded-lg border border-border bg-background px-3 py-2 text-xs leading-relaxed"
            value={draft}
            readOnly={readOnly}
            onChange={(e) => setDraft(e.target.value)}
            data-testid="studio-prompt-field-textarea"
            style={
              preserveWhitespace
                ? { whiteSpace: "pre-wrap" }
                : undefined
            }
          />
          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              variant="outline"
              className="h-8 rounded-xl px-2.5 text-xs"
              onClick={() => {
                void copyField();
              }}
              disabled={!draft}
              data-testid="studio-prompt-field-copy"
            >
              {copied ? (
                <Check className="mr-1.5 h-3.5 w-3.5" aria-hidden />
              ) : (
                <Copy className="mr-1.5 h-3.5 w-3.5" aria-hidden />
              )}
              Copy
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-8 rounded-xl px-2.5 text-xs"
              onClick={() => {
                void pasteField();
              }}
              disabled={readOnly}
              data-testid="studio-prompt-field-paste"
            >
              <ClipboardPaste className="mr-1.5 h-3.5 w-3.5" aria-hidden />
              Paste
            </Button>
          </div>
          {pasteHint ? (
            <p className="text-[11px] text-text-muted" role="status">
              {pasteHint}
            </p>
          ) : null}
          {validation ? (
            <p
              className="text-[11px] text-destructive"
              role="alert"
              data-testid="studio-prompt-field-validation"
            >
              {validation}
            </p>
          ) : null}
        </div>

        <SheetFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => handleOpenChange(false)}
            data-testid="studio-prompt-field-cancel"
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={readOnly || overLimit}
            onClick={apply}
            data-testid="studio-prompt-field-apply"
          >
            Apply Changes
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
