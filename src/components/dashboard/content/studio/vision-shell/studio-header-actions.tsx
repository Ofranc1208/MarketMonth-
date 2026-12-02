"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Copy, Download, FolderPlus, RefreshCw } from "lucide-react";

import type { ContentAtom } from "@/brain/atom";
import {
  computePackageAssemblyReadiness,
  type ContentFormatPackage,
} from "@/brain/content-studio";
import { openScratchStudioRequest } from "../../hooks/use-atom-content-studio/studio-production-api";
import { Button } from "@/components/ui/button";
import { MARKETING_TOPIC_HREF } from "@/lib/routes/dashboard";

import type {
  GenerateAllPhase,
  GenerateAllProgress,
} from "../../hooks/use-atom-content-studio/use-studio-edit-actions";

import { buildExternalVideoPrompt } from "../build-external-prompt";

/** Deep-link that reopens this atom. Starting a new project must not change it. */
export function studioAtomKeepPath(atomId: string): string {
  return `/content?atomId=${encodeURIComponent(atomId.trim())}`;
}

export function useCopyChatGptPrompt(args: {
  atom: ContentAtom;
  activePackage: ContentFormatPackage | null;
  imagePrompt: string;
  voiceoverPrompt: string;
  script: string;
}) {
  const [promptCopied, setPromptCopied] = useState(false);

  async function copyChatGptPrompt() {
    const text = buildExternalVideoPrompt({
      atom: args.atom,
      pkg: args.activePackage,
      imagePrompt: args.imagePrompt,
      voiceoverPrompt: args.voiceoverPrompt,
      script: args.script,
    });
    try {
      await navigator.clipboard.writeText(text);
      setPromptCopied(true);
      window.setTimeout(() => setPromptCopied(false), 2000);
    } catch {
      setPromptCopied(false);
    }
  }

  return { promptCopied, copyChatGptPrompt };
}

type StudioHeaderActionsProps = {
  atomId: string;
  strategyOpen: boolean;
  onOpenStrategy: () => void;
  onRegenerate: () => void;
  productionLocked: boolean;
  bundleLoading: boolean;
  promptCopied: boolean;
  onCopyExternalPrompt: () => void;
  activePackage?: ContentFormatPackage | null;
  assembleBusy?: boolean;
  onAssembleFinalShort?: () => void | Promise<boolean>;
  generateAllBusy?: boolean;
  generateAllProgress?: GenerateAllProgress | null;
  onGenerateAllScenes?: () => void | Promise<boolean>;
};

const PHASE_LABEL: Record<GenerateAllPhase, string> = {
  still: "image",
  voice: "voice",
  motion: "motion",
  compose: "MP4",
};

function buildFullVideoLabel(
  progress: GenerateAllProgress | null | undefined
): string {
  if (!progress?.active) return "Build Full Video";
  if (progress.assembling) return "Stitching final MP4…";
  if (!progress.phase) return "Building…";
  return `Scene ${progress.sceneNumber}/${progress.totalScenes} · ${PHASE_LABEL[progress.phase]}…`;
}

export function StudioHeaderActions({
  atomId,
  strategyOpen,
  onOpenStrategy,
  onRegenerate,
  productionLocked,
  bundleLoading,
  promptCopied,
  onCopyExternalPrompt,
  activePackage = null,
  assembleBusy = false,
  onAssembleFinalShort,
  generateAllBusy = false,
  generateAllProgress = null,
  onGenerateAllScenes,
}: StudioHeaderActionsProps) {
  const router = useRouter();
  const [startNewOpen, setStartNewOpen] = useState(false);
  const [keepLinkCopied, setKeepLinkCopied] = useState(false);
  const [openingScratch, setOpeningScratch] = useState(false);
  const [scratchError, setScratchError] = useState<string | null>(null);
  const keepPath = studioAtomKeepPath(atomId);
  const scratchMode = process.env.NODE_ENV !== "production";

  useEffect(() => {
    if (!startNewOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !openingScratch) setStartNewOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [startNewOpen, openingScratch]);

  async function copyKeepLink(): Promise<boolean> {
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}${keepPath}`
        : keepPath;
    try {
      await navigator.clipboard.writeText(url);
      setKeepLinkCopied(true);
      window.setTimeout(() => setKeepLinkCopied(false), 2000);
      return true;
    } catch {
      setKeepLinkCopied(false);
      return false;
    }
  }

  async function continueToNewProject() {
    void copyKeepLink();
    if (!scratchMode) {
      setStartNewOpen(false);
      router.push(MARKETING_TOPIC_HREF);
      return;
    }
    setScratchError(null);
    setOpeningScratch(true);
    const result = await openScratchStudioRequest({ sourceAtomId: atomId });
    setOpeningScratch(false);
    if (!result.ok) {
      setScratchError(result.error);
      return;
    }
    setStartNewOpen(false);
    router.push(result.studioPath);
  }
  const isShort = activePackage?.formatId === "youtube_short";
  const readiness =
    isShort && activePackage
      ? computePackageAssemblyReadiness(
          activePackage.scenes,
          undefined,
          activePackage
        )
      : null;
  const finalShort =
    isShort && activePackage && "finalShort" in activePackage
      ? activePackage.finalShort
      : undefined;
  /** Download only when fingerprint matches current scene composition. */
  const finalReady = Boolean(readiness?.finalShortCurrent);
  const finalStale =
    finalShort?.status === "stale" ||
    (finalShort?.status === "succeeded" && !finalReady);

  return (
    <div className="studio-header__actions">
      <Button
        type="button"
        variant="outline"
        onClick={onOpenStrategy}
        aria-haspopup="dialog"
        aria-expanded={strategyOpen}
        title="Strategy / Content Atom"
        data-testid="studio-strategy-toggle"
      >
        Strategy
        <ChevronDown className="ml-0.5 h-3 w-3 text-text-muted" aria-hidden />
      </Button>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          void onCopyExternalPrompt();
        }}
        data-testid="studio-copy-chatgpt-prompt"
        title="Copy a ChatGPT-ready prompt from this atom + draft"
      >
        <Copy className="mr-1 h-3 w-3" aria-hidden />
        {promptCopied ? "Copied" : "Prompt"}
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={!productionLocked || bundleLoading}
        onClick={onRegenerate}
        title="Regenerate format packages"
        data-testid="studio-regenerate"
      >
        <RefreshCw className="mr-1 h-3 w-3" aria-hidden />
        Regen
      </Button>
      <Button
        type="button"
        variant="outline"
        title="Keep this atom. Open a blank Studio on a new atom."
        data-testid="studio-start-new-project"
        aria-haspopup="dialog"
        aria-expanded={startNewOpen}
        onClick={() => {
          setScratchError(null);
          setStartNewOpen(true);
        }}
      >
        <FolderPlus className="mr-1 h-3 w-3" aria-hidden />
        Start new project
      </Button>

      {startNewOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/30 p-3 sm:items-center"
          role="presentation"
          onClick={() => {
            if (!openingScratch) setStartNewOpen(false);
          }}
          data-testid="studio-start-new-project-overlay"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="studio-start-new-project-title"
            className="flex w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-soft"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-b border-border px-4 py-3">
              <h2
                id="studio-start-new-project-title"
                className="font-heading text-base font-semibold text-foreground"
              >
                Start a new project
              </h2>
            </div>
            <div className="space-y-3 px-4 py-3 text-sm text-text-secondary">
              <p data-testid="studio-start-new-project-keep-copy">
                This project stays at{" "}
                <code className="break-all text-foreground">{keepPath}</code>.
                Starting new does not wipe it.
              </p>
              <p>
                {scratchMode
                  ? "Opens a new Studio atom with this brand. Scenes start blank. This project is unchanged."
                  : "Marketing Topic will build and lock a different atom. Reset Studio only on that new atom if you want a blank Manual slate."}
              </p>
              {scratchError ? (
                <p
                  className="text-danger"
                  role="alert"
                  data-testid="studio-start-new-project-error"
                >
                  {scratchError}
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-4 py-3">
              <Button
                type="button"
                variant="ghost"
                className="h-8 px-2 text-xs"
                data-testid="studio-start-new-project-cancel"
                disabled={openingScratch}
                onClick={() => setStartNewOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-8 px-2 text-xs"
                data-testid="studio-copy-atom-keep-link"
                onClick={() => {
                  void copyKeepLink();
                }}
              >
                <Copy className="mr-1 h-3 w-3" aria-hidden />
                {keepLinkCopied ? "Copied" : "Copy project link"}
              </Button>
              <Button
                type="button"
                className="h-8 px-3 text-xs"
                data-testid="studio-start-new-project-continue"
                disabled={openingScratch}
                onClick={() => {
                  void continueToNewProject();
                }}
              >
                {openingScratch
                  ? "Opening…"
                  : scratchMode
                    ? "Open blank Studio"
                    : "Continue to Marketing Topic"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {isShort && readiness ? (
        <div
          className="flex items-center gap-1.5"
          data-testid="studio-export-controls"
        >
          {!readiness.allReady ? (
            <Button
              type="button"
              disabled={generateAllBusy || assembleBusy || !onGenerateAllScenes}
              title={`${readiness.label} — generates every missing step, then stitches one MP4`}
              data-testid="studio-generate-all-scenes"
              onClick={() => {
                void onGenerateAllScenes?.();
              }}
            >
              {generateAllBusy
                ? buildFullVideoLabel(generateAllProgress)
                : "Build Full Video"}
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              disabled={assembleBusy || !onAssembleFinalShort}
              title="Assemble all scene MP4s into one Short"
              data-testid="studio-assemble-final-short"
              onClick={() => {
                void onAssembleFinalShort?.();
              }}
            >
              {assembleBusy
                ? "Assembling…"
                : finalStale || !finalReady
                  ? "Assemble Final Short"
                  : "Reassemble Final Short"}
            </Button>
          )}
          {finalReady && finalShort?.assetUrl ? (
            <>
              <a
                href={finalShort.assetUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center rounded-md border border-border px-2 text-xs text-text-secondary hover:bg-muted"
                data-testid="studio-preview-full-short"
              >
                Preview Full Short
              </a>
              <a
                href={finalShort.assetUrl}
                target="_blank"
                rel="noreferrer"
                download
                className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-2 text-xs text-text-secondary hover:bg-muted"
                data-testid="studio-download-final-short"
                title="Download for manual YouTube upload"
              >
                <Download className="h-3 w-3" aria-hidden />
                Download for manual YouTube upload
              </a>
            </>
          ) : null}
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="opacity-60"
          disabled
          title="Export is available for YouTube Short packages"
          data-testid="studio-export-disabled"
        >
          Export
        </Button>
      )}
    </div>
  );
}
