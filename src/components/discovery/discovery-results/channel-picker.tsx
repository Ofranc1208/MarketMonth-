import { Check } from "lucide-react";

import type { DetectedChannel } from "@/lib/discovery/discovery-narrative.schema";
import { platformDisplayName } from "@/lib/discovery/platform-names";
import { cn } from "@/lib/utils";

const labelPlatform = platformDisplayName;

export function ChannelPicker({
  channels,
  selected,
  onToggle,
  disabled,
}: {
  channels: DetectedChannel[];
  selected: string[];
  onToggle: (platform: string) => void;
  disabled?: boolean;
}) {
  const options = (
    channels.length
      ? [...channels].sort((a, b) => {
          if (a.status === b.status) return 0;
          return a.status === "link-detected" ? -1 : 1;
        })
      : ([
          { platform: "facebook", status: "link-not-detected" },
          { platform: "linkedin", status: "link-not-detected" },
          { platform: "youtube", status: "link-not-detected" },
        ] as DetectedChannel[])
  );

  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-semibold tracking-[0.06em] text-text-muted uppercase">
        Publishing channels
      </p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((c) => {
          const on = selected.includes(c.platform);
          const detected = c.status === "link-detected";
          return (
            <button
              key={c.platform}
              type="button"
              disabled={disabled}
              onClick={() => onToggle(c.platform)}
              aria-pressed={on}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                on
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border text-text-secondary hover:text-foreground"
              )}
            >
              {on ? <Check className="size-3" aria-hidden /> : null}
              <span>{labelPlatform(c.platform)}</span>
              {detected ? (
                <span className="font-normal text-text-muted">· linked</span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

