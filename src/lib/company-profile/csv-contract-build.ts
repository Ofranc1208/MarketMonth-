/**
 * CSV v2 row builders — company profile discovery export.
 */
import type { BrandProfile } from "@/engine/discovery/brand-profile";
import type { OfferHint } from "@/engine/discovery/extract-offers";
import type { BrandSignals, FaqEntry } from "@/engine/discovery/types";
import type {
  CrawlMeta,
  DiscoveryEvidence,
} from "@/lib/discovery/evidence.schema";
import type { GroundedOnlineMarketingStrategy } from "@/lib/discovery/strategy.schema";

import {
  DISCOVERY_CSV_SCHEMA_VERSION,
  clip,
  csvRow,
  serializeDiscoveryCsv,
  type DiscoveryCsvRow,
} from "./csv-contract-core";

export function buildBrandProfileCsvRows(input: {
  profile: BrandProfile;
  sourceUrl: string;
  retrievedAt: string;
  notes?: string;
}): DiscoveryCsvRow[] {
  const notes = input.notes ?? "Exported from discovery analysis";
  const { profile, sourceUrl, retrievedAt } = input;
  const derived = new Set(profile.derivedFieldNames ?? []);
  const prov = (field: string, fallback: string) =>
    derived.has(field) ? "inferred" : fallback;

  const fields: [string, string, string, string][] = [
    ["schemaVersion", DISCOVERY_CSV_SCHEMA_VERSION, "observed", "high"],
    ["businessName", profile.businessName, "observed", "high"],
    ["website", profile.website, "observed", "high"],
    ["description", profile.description, prov("description", "inferred"), "medium"],
    ["audience", profile.audience, prov("audience", "inferred"), "medium"],
    ["products", JSON.stringify(profile.products), prov("products", "inferred"), "medium"],
    ["services", JSON.stringify(profile.services), prov("services", "inferred"), "medium"],
    [
      "indexedProducts",
      JSON.stringify(profile.indexedProducts ?? []),
      "observed",
      "high",
    ],
    [
      "valueProposition",
      profile.valueProposition,
      prov("valueProposition", "inferred"),
      "medium",
    ],
    ["brandVoice", profile.brandVoice, prov("brandVoice", "inferred"), "medium"],
    [
      "marketingOpportunity",
      profile.marketingOpportunity,
      prov("marketingOpportunity", "recommended"),
      "medium",
    ],
    ["colors", JSON.stringify(profile.colors), "inferred", "low"],
    ["socialProfiles", JSON.stringify(profile.socialProfiles), "observed", "high"],
    ["competitors", JSON.stringify(profile.competitors), "inferred", "low"],
    [
      "seo.metadataCompleteness",
      profile.seoSummary.metadataCompleteness,
      "inferred",
      "medium",
    ],
    ["seo.pageSpeedNote", profile.seoSummary.pageSpeedNote, "inferred", "low"],
    [
      "seo.technicalObservations",
      JSON.stringify(profile.seoSummary.technicalObservations),
      "inferred",
      "low",
    ],
    [
      "seo.contentOpportunities",
      JSON.stringify(profile.seoSummary.contentOpportunities),
      "recommended",
      "medium",
    ],
    [
      "derivedFieldNames",
      JSON.stringify(profile.derivedFieldNames ?? []),
      "observed",
      "high",
    ],
  ];

  return fields.map(([field, value, evidence_type, confidence]) =>
    csvRow(
      {
        record_type: "brand_profile",
        field,
        value,
        source_url: sourceUrl,
        evidence_type,
        confidence,
        source_snippet: "",
        notes,
      },
      retrievedAt
    )
  );
}

export function buildEvidenceCsvRows(input: {
  evidence: DiscoveryEvidence[];
  fallbackSourceUrl: string;
  retrievedAt: string;
  notes?: string;
}): DiscoveryCsvRow[] {
  const notes = input.notes ?? "Website evidence from discovery crawl";
  return input.evidence.map((ev) =>
    csvRow(
      {
        record_type: "evidence",
        field: ev.field,
        value: ev.value,
        source_url: ev.sourceUrl || input.fallbackSourceUrl,
        evidence_type: ev.kind,
        confidence: ev.confidence,
        source_snippet: clip(ev.value, 180),
        notes: JSON.stringify({
          id: ev.id,
          sourcePageType: ev.sourcePageType ?? null,
          base: notes,
        }),
      },
      input.retrievedAt
    )
  );
}

export function buildSignalCsvRows(input: {
  signals: BrandSignals;
  sourceUrl: string;
  retrievedAt: string;
}): DiscoveryCsvRow[] {
  const { signals, sourceUrl, retrievedAt } = input;
  const out: DiscoveryCsvRow[] = [];
  const push = (field: string, value: string, url = sourceUrl) => {
    if (!value?.trim()) return;
    out.push(
      csvRow(
        {
          record_type: "signal",
          field,
          value: value.trim(),
          source_url: url,
          evidence_type: "observed",
          confidence: "high",
          source_snippet: clip(value, 120),
          notes: "crawl signal",
        },
        retrievedAt
      )
    );
  };

  push("title", signals.title);
  push("meta_description", signals.metaDescription);
  push("about_text", signals.aboutText);
  push("product_text", signals.productText);
  push("body_sample", signals.bodySample);
  push("testimonial_text", signals.testimonialText);
  if (signals.logoUrl) push("logo_url", signals.logoUrl);
  for (const h of signals.headings) push("heading", h);
  for (const c of signals.ctaTexts) push("cta", c);
  for (const c of signals.colors) push("color", c);
  for (const e of signals.contactEmails) push("contact_email", e);
  for (const p of signals.contactPhones) push("contact_phone", p);
  for (const l of signals.locationHints) push("location_hint", l);
  if (signals.organization?.name) {
    push("organization_name", signals.organization.name, signals.organization.sourceUrl);
  }
  if (signals.organization?.sameAs?.length) {
    push(
      "organization_same_as",
      JSON.stringify(signals.organization.sameAs),
      signals.organization.sourceUrl
    );
  }
  return out;
}

export function buildFaqCsvRows(input: {
  faqs: FaqEntry[];
  fallbackSourceUrl: string;
  retrievedAt: string;
}): DiscoveryCsvRow[] {
  return input.faqs.map((faq) =>
    csvRow(
      {
        record_type: "faq",
        field: "entry",
        value: JSON.stringify({
          question: faq.question,
          answer: faq.answer,
        }),
        source_url: faq.sourceUrl || input.fallbackSourceUrl,
        evidence_type: "observed",
        confidence: "high",
        source_snippet: clip(`Q: ${faq.question}`, 160),
        notes: "structured faq",
      },
      input.retrievedAt
    )
  );
}

export function buildOfferCsvRows(input: {
  offers: OfferHint[];
  fallbackSourceUrl: string;
  retrievedAt: string;
}): DiscoveryCsvRow[] {
  return input.offers.map((o) =>
    csvRow(
      {
        record_type: "offer",
        field: "hint",
        value: o.label,
        source_url: o.sourceUrl || "",
        evidence_type: "observed",
        confidence: o.sourceUrl ? "high" : "low",
        source_snippet: clip(o.label, 120),
        notes: "precomputed offer hint",
      },
      input.retrievedAt
    )
  );
}

export function buildCrawlMetaCsvRows(input: {
  crawlMeta?: CrawlMeta | Record<string, unknown> | null;
  fallbackSourceUrl: string;
  retrievedAt: string;
}): DiscoveryCsvRow[] {
  const meta = input.crawlMeta as CrawlMeta | null | undefined;
  if (!meta) return [];
  const retrievedAt = input.retrievedAt;
  const out: DiscoveryCsvRow[] = [];
  const push = (field: string, value: string, url = input.fallbackSourceUrl) => {
    out.push(
      csvRow(
        {
          record_type: "crawl_meta",
          field,
          value,
          source_url: url,
          evidence_type: "observed",
          confidence: "high",
          source_snippet: "",
          notes: "crawl telemetry",
        },
        retrievedAt
      )
    );
  };
  if (typeof meta.pageCount === "number") push("pageCount", String(meta.pageCount));
  if (typeof meta.fetchAttempts === "number") {
    push("fetchAttempts", String(meta.fetchAttempts));
  }
  for (const u of meta.failedUrls ?? []) push("failedUrl", u);
  for (const k of meta.kinds ?? []) push("pageKind", k);
  for (const m of meta.collectionMethods ?? []) push("collectionMethod", m);
  if (meta.acceptanceGate) {
    push("acceptanceGate", JSON.stringify(meta.acceptanceGate));
  }
  for (const loc of meta.detectedLocations ?? []) {
    const parts = [
      loc.formattedAddress,
      [loc.city, loc.region, loc.country].filter(Boolean).join(", "),
    ].filter(Boolean);
    push("detectedLocation", parts[0] || parts[1] || "unknown", loc.sourceUrl);
  }
  return out;
}

export function buildStrategyCsvRow(input: {
  preview: GroundedOnlineMarketingStrategy;
  sourceUrl: string;
  retrievedAt: string;
  notes?: string;
}): DiscoveryCsvRow {
  return csvRow(
    {
      record_type: "strategy_preview",
      field: "json",
      value: JSON.stringify(input.preview),
      source_url: input.sourceUrl,
      evidence_type: "inferred",
      confidence: "medium",
      source_snippet: "",
      notes: input.notes ?? "Strategy preview from discovery",
    },
    input.retrievedAt
  );
}

/** Full company CSV v2 from analysis inputs. */
export function buildDiscoveryCsvDocument(input: {
  profile: BrandProfile;
  evidence?: DiscoveryEvidence[];
  crawlMeta?: CrawlMeta | Record<string, unknown> | null;
  strategyPreview?: GroundedOnlineMarketingStrategy | null;
  signals?: BrandSignals | null;
  faqs?: FaqEntry[];
  offers?: OfferHint[];
  sourceUrl: string;
  retrievedAt?: string;
  notes?: string;
}): string {
  const retrievedAt = input.retrievedAt ?? new Date().toISOString();
  const notes = input.notes;
  const rows: DiscoveryCsvRow[] = [
    ...buildBrandProfileCsvRows({
      profile: input.profile,
      sourceUrl: input.sourceUrl,
      retrievedAt,
      notes,
    }),
    ...buildEvidenceCsvRows({
      evidence: input.evidence ?? [],
      fallbackSourceUrl: input.sourceUrl,
      retrievedAt,
      notes,
    }),
  ];
  if (input.signals) {
    rows.push(
      ...buildSignalCsvRows({
        signals: input.signals,
        sourceUrl: input.sourceUrl,
        retrievedAt,
      })
    );
  }
  const faqs = input.faqs ?? input.signals?.faqs ?? [];
  if (faqs.length) {
    rows.push(
      ...buildFaqCsvRows({
        faqs,
        fallbackSourceUrl: input.sourceUrl,
        retrievedAt,
      })
    );
  }
  if (input.offers?.length) {
    rows.push(
      ...buildOfferCsvRows({
        offers: input.offers,
        fallbackSourceUrl: input.sourceUrl,
        retrievedAt,
      })
    );
  }
  rows.push(
    ...buildCrawlMetaCsvRows({
      crawlMeta: input.crawlMeta,
      fallbackSourceUrl: input.sourceUrl,
      retrievedAt,
    })
  );
  if (input.strategyPreview) {
    rows.push(
      buildStrategyCsvRow({
        preview: input.strategyPreview,
        sourceUrl: input.sourceUrl,
        retrievedAt,
        notes,
      })
    );
  }
  return serializeDiscoveryCsv(rows);
}

