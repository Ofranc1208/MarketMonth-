import { Check } from "lucide-react";

import type { ContentPillar } from "@/lib/discovery/discovery-narrative.schema";
import { cn } from "@/lib/utils";

export function PillarsList({
  pillars,
  selectedId,
  onSelect,
  selectable,
}: {
  pillars: ContentPillar[];
  selectedId?: string;
  onSelect?: (id: string) => void;
  selectable?: boolean;
}) {
  return (
    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
      {pillars.map((pillar) => {
        const selected = selectedId === pillar.id;
        const Tag = selectable ? "button" : "div";
        return (
          <Tag
            key={pillar.id}
            type={selectable ? "button" : undefined}
            onClick={
              selectable && onSelect ? () => onSelect(pillar.id) : undefined
            }
            aria-pressed={selectable ? selected : undefined}
            className={cn(
              "rounded-xl border px-3 py-2 text-left transition-colors",
              selectable
                ? selected
                  ? "border-primary bg-primary/5 shadow-soft"
                  : "border-border/80 bg-card/80 hover:border-border"
                : "border-border/70 bg-background/60"
            )}
          >
            <span className="flex items-center justify-between gap-1.5">
              <span className="text-xs font-semibold text-foreground sm:text-[13px]">
                {pillar.name}
              </span>
              {selected ? (
                <Check className="size-3.5 shrink-0 text-primary" aria-hidden />
              ) : null}
            </span>
            <span className="mt-0.5 line-clamp-2 block text-[11.5px] leading-snug text-text-secondary">
              {pillar.description}
            </span>
          </Tag>
        );
      })}
    </div>
  );
}

