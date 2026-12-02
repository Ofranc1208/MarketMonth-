/**
 * Discovery narrative Hook - three strategic rewards, then investment.
 * Formats grounded narrative only; does not invent options.
 */
import { useMemo, useState, type ReactNode } from "react";
import {
  CalendarRange,
  ChevronDown,
  Layers3,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";

import {
  REVEAL_ORDER,
  shouldSuppressInsight,
  toDiscoveryActivation,
  type DiscoveryInvestments,
  type DiscoveryRevealId,
} from "@/components/discovery/activation";
import { CadencePicker } from "@/components/discovery/discovery-results/cadence-picker";
import { ChannelPicker } from "@/components/discovery/discovery-results/channel-picker";
import { ContentUniversePreview } from "@/components/discovery/discovery-results/content-universe-preview";
import { DiscoveryEvidenceAccordion } from "@/components/discovery/discovery-results/discovery-evidence-accordion";
import { PillarsList } from "@/components/discovery/discovery-results/pillars";
import type { DiscoveryResultsProps } from "@/components/discovery/discovery-results/types";
import type { CadenceLevel } from "@/lib/discovery/discovery-narrative.schema";
import { platformDisplayName } from "@/lib/discovery/platform-names";
import { cn } from "@/lib/utils";

type PlaySectionId = "pillars" | "plan" | "sequence";

function PlayAccordionCard({
  id,
  title,
  tag,
  summary,
  icon,
  expanded,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  tag?: string;
  summary: string;
  icon: ReactNode;
  expanded: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const panelId = `play-${id}-panel`;
  const buttonId = `play-${id}-button`;

  return (
    <div
      className={cn(
        "rounded-xl border transition-colors",
        expanded
          ? "border-primary/25 bg-primary/[0.04]"
          : "border-border/80 bg-background/90 hover:border-border"
      )}
    >
      <button
        id={buttonId}
        type="button"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={onToggle}
        className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left"
      >
        <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-2">
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-[13px] font-semibold leading-snug text-foreground sm:text-sm">
                {title}
              </span>
              {tag ? (
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium tracking-wide text-primary">
                  {tag}
                </span>
              ) : null}
            </span>
            <ChevronDown
              aria-hidden
              className={cn(
                "mt-0.5 size-3.5 shrink-0 text-text-muted transition-transform duration-200 motion-reduce:transition-none",
                expanded && "rotate-180"
              )}
            />
          </span>
          <span className="mt-0.5 line-clamp-1 block text-[12.5px] leading-snug text-text-secondary sm:text-[13px]">
            {summary}
          </span>
        </span>
      </button>

      <div
        id={panelId}
        role="region"
        aria-labelledby={buttonId}
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
          expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="border-t border-border/60 px-3 pb-3 pt-2.5">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

export function DiscoveryResults({
  profile,
  discoveryNarrative,
  onContinue,
  onTryAnother,
  voice = "you",
}: DiscoveryResultsProps) {
  const activation = useMemo(
    () =>
      toDiscoveryActivation(discoveryNarrative, {
        voice,
        businessName: profile.businessName,
      }),
    [discoveryNarrative, voice, profile.businessName]
  );

  const [activeIndex, setActiveIndex] = useState(0);
  const [viewed, setViewed] = useState<Record<DiscoveryRevealId, boolean>>({
    "doing-well": true,
    win: false,
    "content-play": false,
  });
  const [openPlaySection, setOpenPlaySection] =
    useState<PlaySectionId | null>("pillars");
  const [cadenceLevel, setCadenceLevel] = useState<CadenceLevel | undefined>(
    discoveryNarrative.cadence.level
  );
  const [channels, setChannels] = useState<string[]>(() =>
    discoveryNarrative.detectedChannels
      .filter((c) => c.status === "link-detected")
      .map((c) => c.platform)
  );
  const [pillarId, setPillarId] = useState<string | undefined>(
    discoveryNarrative.contentPillars[0]?.id
  );

  const activeId = REVEAL_ORDER[activeIndex]!;
  const reveal = activation.reveals[activeIndex]!;
  const stepLabel = `YOUR DISCOVERY · ${activeIndex + 1} OF 3`;
  const lowEvidenceHeader =
    activation.headerEvidenceLevel === "low" ||
    activation.evidenceQuality === "low";
  const onContentPlay = activeId === "content-play";
  const allRewardsViewed =
    viewed["doing-well"] && viewed.win && viewed["content-play"];

  const firstObserved = reveal.evidence.find((e) => e.kind === "observed")?.text;
  const showInsight =
    Boolean(reveal.insight.trim()) &&
    !shouldSuppressInsight(reveal.insight, firstObserved);

  function goTo(index: number) {
    const next = Math.max(0, Math.min(REVEAL_ORDER.length - 1, index));
    const id = REVEAL_ORDER[next]!;
    setActiveIndex(next);
    setViewed((prev) => ({ ...prev, [id]: true }));
  }

  function markVisitedAndNext() {
    if (activeIndex < REVEAL_ORDER.length - 1) {
      goTo(activeIndex + 1);
    }
  }

  function toggleChannel(platform: string) {
    setChannels((prev) =>
      prev.includes(platform)
        ? prev.filter((p) => p !== platform)
        : [...prev, platform]
    );
  }

  function togglePlaySection(section: PlaySectionId) {
    setOpenPlaySection((prev) => (prev === section ? null : section));
  }

  const investmentsReady =
    allRewardsViewed &&
    Boolean(cadenceLevel) &&
    channels.length > 0 &&
    Boolean(pillarId);

  const investments: DiscoveryInvestments | null = investmentsReady
    ? {
        cadenceLevel: cadenceLevel!,
        channels,
        pillarId,
      }
    : null;

  function onFooterRight() {
    if (!onContentPlay) {
      markVisitedAndNext();
      return;
    }
    if (investments) onContinue(investments);
  }

  const rightDisabled = onContentPlay ? !investments : false;
  const rightLabel = !onContentPlay
    ? "Continue →"
    : discoveryNarrative.primaryCta || "Build my content month";

  const selectedPillar =
    discoveryNarrative.contentPillars.find((p) => p.id === pillarId) ??
    discoveryNarrative.contentPillars[0];

  const cadenceTag = cadenceLevel
    ? cadenceLevel.charAt(0).toUpperCase() + cadenceLevel.slice(1)
    : undefined;

  const channelSummary = channels.length
    ? channels.map(platformDisplayName).join(", ")
    : "Select at least one channel";

  return (
    <div className="flex flex-col animate-fade-in">
      <header className="shrink-0 space-y-1">
        <p className="text-[10px] font-semibold tracking-[0.12em] text-primary uppercase">
          {stepLabel}
        </p>
        <h2 className="font-serif text-[1.2rem] font-semibold leading-snug tracking-[-0.02em] text-foreground sm:text-[1.3rem]">
          {activation.introHeadline ||
            (lowEvidenceHeader
              ? "Your website gives us a starting point."
              : "Your website gives us a strong foundation.")}
        </h2>
        <p className="max-w-[48ch] text-[13px] leading-snug text-text-secondary">
          {activation.introDescription ||
            (lowEvidenceHeader
              ? "Help us sharpen the decisions that will shape what you publish this month."
              : "We studied your business and found the strongest social-media story already inside it.")}
        </p>
      </header>

      <nav
        aria-label="Discovery sections"
        className="mt-3 flex flex-wrap gap-1.5"
      >
        {activation.reveals.map((r, index) => {
          const selected = index === activeIndex;
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => goTo(index)}
              aria-current={selected ? "step" : undefined}
              className={cn(
                "relative z-10 min-h-8 rounded-full border px-2.5 py-1.5 text-left transition-colors sm:px-3",
                selected
                  ? "border-primary bg-primary/12 font-semibold text-primary shadow-[inset_0_0_0_1px_rgba(49,105,90,0.12)]"
                  : "border-border/80 bg-subtle/70 text-text-secondary hover:border-border hover:text-foreground"
              )}
            >
              <span className="text-[11px] font-semibold sm:text-xs">
                {r.label}
              </span>
            </button>
          );
        })}
      </nav>

      <div className="mt-3 space-y-2">
        {showInsight ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-primary/15 bg-primary/[0.08] px-3 py-2.5">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
              <Sparkles className="size-3.5" aria-hidden />
            </span>
            <p className="min-w-0 flex-1 text-[13.5px] leading-snug font-semibold text-foreground sm:text-[14px]">
              {reveal.insight}
            </p>
          </div>
        ) : null}

        {reveal.clarification ? (
          <p className="rounded-lg bg-subtle/80 px-3 py-2 text-xs text-text-secondary">
            {reveal.clarification}
          </p>
        ) : null}

        {!onContentPlay ? (
          <DiscoveryEvidenceAccordion
            key={reveal.id}
            items={reveal.evidenceItems}
          />
        ) : (
          <div className="space-y-1.5" role="list" aria-label="Your content play">
            <div role="listitem">
              <PlayAccordionCard
                id="pillars"
                title="Content pillar"
                tag={selectedPillar?.name}
                summary={
                  selectedPillar?.description ??
                  "Choose the primary pillar to anchor your month."
                }
                icon={<Layers3 className="size-3.5" aria-hidden />}
                expanded={openPlaySection === "pillars"}
                onToggle={() => togglePlaySection("pillars")}
              >
                <PillarsList
                  pillars={discoveryNarrative.contentPillars}
                  selectedId={pillarId}
                  onSelect={setPillarId}
                  selectable={allRewardsViewed}
                />
              </PlayAccordionCard>
            </div>

            <div role="listitem">
              <PlayAccordionCard
                id="plan"
                title="Publishing cadence & channels"
                tag={cadenceTag}
                summary={channelSummary}
                icon={<SlidersHorizontal className="size-3.5" aria-hidden />}
                expanded={openPlaySection === "plan"}
                onToggle={() => togglePlaySection("plan")}
              >
                {allRewardsViewed ? (
                  <div className="space-y-3">
                    <CadencePicker
                      recommended={discoveryNarrative.cadence.level}
                      selected={cadenceLevel}
                      onSelect={setCadenceLevel}
                    />
                    <ChannelPicker
                      channels={discoveryNarrative.detectedChannels}
                      selected={channels}
                      onToggle={toggleChannel}
                    />
                  </div>
                ) : (
                  <p className="text-xs text-text-muted">
                    Review all three sections to unlock cadence and channel
                    selection.
                  </p>
                )}
              </PlayAccordionCard>
            </div>

            <div role="listitem">
              <PlayAccordionCard
                id="sequence"
                title="Example multi-day sequence"
                tag="6-day rollout"
                summary={discoveryNarrative.contentUniversePreview.coreTopic}
                icon={<CalendarRange className="size-3.5" aria-hidden />}
                expanded={openPlaySection === "sequence"}
                onToggle={() => togglePlaySection("sequence")}
              >
                <ContentUniversePreview
                  universe={discoveryNarrative.contentUniversePreview}
                />
              </PlayAccordionCard>
            </div>
          </div>
        )}
      </div>

      <div className="mt-3.5 flex flex-col-reverse items-stretch gap-2 border-t border-border/70 pt-3.5 sm:flex-row sm:items-center sm:justify-between">
        {activeIndex === 0 ? (
          <button
            type="button"
            onClick={onTryAnother}
            className="inline-flex h-10 items-center justify-center rounded-lg px-2 text-[13px] font-medium text-text-muted transition-colors hover:text-text-secondary"
          >
            {discoveryNarrative.secondaryCta || "Try another website"}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => goTo(activeIndex - 1)}
            className="inline-flex h-10 items-center justify-center rounded-lg px-2 text-[13px] font-medium text-text-muted transition-colors hover:text-text-secondary"
          >
            Back
          </button>
        )}
        <div className="flex w-full flex-col items-stretch gap-1 sm:w-auto sm:items-end">
          <button
            type="button"
            disabled={rightDisabled}
            aria-disabled={rightDisabled}
            onClick={onFooterRight}
            className={cn(
              "inline-flex h-10 w-full items-center justify-center rounded-xl bg-primary px-5 text-[13px] font-semibold text-primary-foreground shadow-soft transition-colors hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-ring/40 disabled:cursor-not-allowed sm:min-w-[9.5rem] sm:w-auto",
              rightDisabled ? "bg-primary/35 text-primary-foreground" : null
            )}
          >
            {rightLabel}
          </button>
          {rightDisabled && onContentPlay ? (
            <p className="text-[11px] text-text-muted">
              Choose cadence and at least one channel to continue
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export type { DiscoveryResultsProps };
export type { DiscoveryRevealId };

