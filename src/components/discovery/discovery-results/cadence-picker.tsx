import type { CadenceLevel } from "@/lib/discovery/discovery-narrative.schema";
import { cn } from "@/lib/utils";

const OPTIONS: Array<{ level: CadenceLevel; label: string; detail: string }> = [
  { level: "light", label: "Light", detail: "Two posts per week" },
  {
    level: "consistent",
    label: "Consistent",
    detail: "One post every 2–3 days",
  },
  { level: "active", label: "Active", detail: "Four to five posts per week" },
  { level: "daily", label: "Daily", detail: "Five to seven posts per week" },
];

export function CadencePicker({
  recommended,
  selected,
  onSelect,
  disabled,
}: {
  recommended: CadenceLevel;
  selected?: CadenceLevel;
  onSelect: (level: CadenceLevel) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-semibold tracking-[0.06em] text-text-muted uppercase">
        Publishing cadence
      </p>
      <div className="grid grid-cols-2 gap-1.5">
        {OPTIONS.map((opt) => {
          const isSelected = selected === opt.level;
          const isRec = recommended === opt.level;
          return (
            <button
              key={opt.level}
              type="button"
              disabled={disabled}
              onClick={() => onSelect(opt.level)}
              aria-pressed={isSelected}
              className={cn(
                "rounded-xl border px-2.5 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                isSelected
                  ? "border-primary bg-primary/5 shadow-soft"
                  : "border-border hover:border-border"
              )}
            >
              <span className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold text-foreground">
                  {opt.label}
                </span>
                {isRec ? (
                  <span className="shrink-0 rounded-full bg-primary/10 px-1.5 py-0.5 text-[9px] font-semibold tracking-wide text-primary uppercase">
                    Rec
                  </span>
                ) : null}
              </span>
              <span className="mt-0.5 block text-[11px] leading-snug text-text-secondary">
                {opt.detail}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

