"use client";

type PreviewSyncControlsProps = {
  onPlayFromStart: () => void;
  onPause: () => void;
};

/**
 * Draft A/V transport — lives under the frame (voice strip), never over OST.
 */
export function PreviewSyncControls({
  onPlayFromStart,
  onPause,
}: PreviewSyncControlsProps) {
  return (
    <div
      className="mb-1.5 flex gap-1"
      data-testid="studio-preview-sync-controls"
    >
      <button
        type="button"
        className="rounded bg-foreground/90 px-2.5 py-1 text-[10px] font-medium text-background hover:bg-foreground"
        data-testid="studio-preview-play-synced"
        onClick={onPlayFromStart}
      >
        Play from start
      </button>
      <button
        type="button"
        className="rounded border border-border bg-card px-2.5 py-1 text-[10px] text-text-secondary hover:bg-subtle"
        data-testid="studio-preview-pause-synced"
        onClick={onPause}
      >
        Pause
      </button>
    </div>
  );
}
