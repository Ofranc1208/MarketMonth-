import { useState } from "react";

import type { ContentUniverse } from "@/lib/discovery/discovery-narrative.schema";
import { platformDisplayName } from "@/lib/discovery/platform-names";

const COLLAPSED_COUNT = 3;

export function ContentUniversePreview({
  universe,
}: {
  universe: ContentUniverse;
}) {
  const [expanded, setExpanded] = useState(false);
  const allPieces = universe.pieces.slice(0, 6);
  const visiblePieces = expanded
    ? allPieces
    : allPieces.slice(0, COLLAPSED_COUNT);
  const hiddenCount = Math.max(0, allPieces.length - COLLAPSED_COUNT);

  return (
    <div className="space-y-1.5">
      <ol className="space-y-1.5">
        {visiblePieces.map((piece) => (
          <li
            key={`${piece.dayOffset}-${piece.platform}-${piece.format}`}
            className="rounded-lg border border-border/60 bg-card/80 px-2.5 py-1.5 text-xs leading-snug"
          >
            <span className="font-semibold text-foreground">
              Day {piece.dayOffset}
            </span>
            <span className="text-text-muted">
              {" "}
              · {platformDisplayName(piece.platform)} · {piece.format}
            </span>
            <span className="mt-0.5 block text-text-secondary">
              {piece.hook}
            </span>
          </li>
        ))}
      </ol>
      {hiddenCount > 0 ? (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="text-[11px] font-medium text-primary hover:underline"
        >
          {expanded
            ? "Show fewer"
            : `Show all ${allPieces.length} days (+${hiddenCount})`}
        </button>
      ) : null}
    </div>
  );
}


