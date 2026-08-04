/**
 * CSV v2 parser — company profile projection.
 */
import { createHash } from "node:crypto";

import { assertCsvRectangular, parseCsv } from "@/lib/dev/parse-csv";

import type {
  CompanyProfileProjection,
  ProjectionEvidence,
} from "./projection.schema";
import { companyProfileProjectionSchema } from "./projection.schema";
import {
  artifactHashOfCsv,
  assertDiscoveryCsvHeader,
  assertDiscoveryCsvSchemaVersion,
  type DiscoveryCsvRow,
} from "./csv-contract-core";

function parseJsonArray(raw?: string): string[] {
  if (!raw?.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === "string");
  } catch {
    return [];
  }
}

function parseNotesMeta(notes: string): { id?: string; sourcePageType?: string } {
  try {
    const parsed = JSON.parse(notes) as { id?: string; sourcePageType?: string | null };
    if (parsed && typeof parsed === "object") {
      return {
        id: typeof parsed.id === "string" ? parsed.id : undefined,
        sourcePageType:
          typeof parsed.sourcePageType === "string"
            ? parsed.sourcePageType
            : undefined,
      };
    }
  } catch {
    /* plain notes */
  }
  return {};
}

function toConfidence(raw: string, fallback: "high" | "medium" | "low") {
  const v = raw.trim().toLowerCase();
  return v === "high" || v === "medium" || v === "low" ? v : fallback;
}

/** Parse CSV v2 text into a typed projection. Fails closed on v1. */
export function parseCompanyCsv(text: string): CompanyProfileProjection {
  const grid = parseCsv(text);
  if (grid.length < 2) {
    throw new Error("Company CSV is empty");
  }
  assertCsvRectangular(grid);
  const header = grid[0].map((h) => h.trim().toLowerCase());
  const headerIssues = assertDiscoveryCsvHeader(header);
  if (headerIssues.length) {
    throw new Error(
      `Discovery CSV header contract failed: ${headerIssues.map((i) => i.message).join("; ")}`
    );
  }
  const idx = (name: string) => header.indexOf(name);
  const rows: DiscoveryCsvRow[] = [];
  for (let r = 1; r < grid.length; r++) {
    const line = grid[r];
    if (!line || line.every((c) => !c?.trim())) continue;
    rows.push({
      record_type: (line[idx("record_type")] ?? "").trim(),
      field: (line[idx("field")] ?? "").trim(),
      value: (line[idx("value")] ?? "").trim(),
      source_url: (line[idx("source_url")] ?? "").trim(),
      evidence_type: (line[idx("evidence_type")] ?? "").trim(),
      confidence: (line[idx("confidence")] ?? "").trim(),
      source_snippet: (line[idx("source_snippet")] ?? "").trim(),
      notes: (line[idx("notes")] ?? "").trim(),
      retrieved_at: (line[idx("retrieved_at")] ?? "").trim(),
    });
  }

  const versionIssues = assertDiscoveryCsvSchemaVersion(rows);
  if (versionIssues.length) {
    throw new Error(versionIssues.map((i) => i.message).join("; "));
  }

  const profile = new Map<string, { value: string; evidence_type: string; source_url: string }>();
  const headings: string[] = [];
  const ctaTexts: string[] = [];
  const colors: string[] = [];
  const contactEmails: string[] = [];
  const contactPhones: string[] = [];
  const locationHints: string[] = [];
  let title = "";
  let metaDescription = "";
  let aboutText = "";
  let productText = "";
  let bodySample = "";
  let testimonialText = "";
  let logoUrl: string | undefined;
  let orgName: string | undefined;
  let orgSameAs: string[] = [];
  let orgSourceUrl: string | undefined;
  const faqs: CompanyProfileProjection["faqs"] = [];
  const offers: CompanyProfileProjection["offers"] = [];
  const evidence: ProjectionEvidence[] = [];
  const failedUrls: string[] = [];
  const pageKinds: string[] = [];
  const collectionMethods: string[] = [];
  const detectedLocations: CompanyProfileProjection["crawlMeta"]["detectedLocations"] =
    [];
  let pageCount: number | undefined;
  let fetchAttempts: number | undefined;
  let acceptanceGate: string | undefined;

  for (const r of rows) {
    if (r.record_type === "brand_profile") {
      profile.set(r.field, {
        value: r.value,
        evidence_type: r.evidence_type,
        source_url: r.source_url,
      });
      continue;
    }
    if (r.record_type === "signal") {
      switch (r.field) {
        case "title":
          title = r.value;
          break;
        case "meta_description":
          metaDescription = r.value;
          break;
        case "about_text":
          aboutText = r.value;
          break;
        case "product_text":
          productText = r.value;
          break;
        case "body_sample":
          bodySample = r.value;
          break;
        case "testimonial_text":
          testimonialText = r.value;
          break;
        case "logo_url":
          logoUrl = r.value;
          break;
        case "heading":
          headings.push(r.value);
          break;
        case "cta":
          ctaTexts.push(r.value);
          break;
        case "color":
          colors.push(r.value);
          break;
        case "contact_email":
          contactEmails.push(r.value);
          break;
        case "contact_phone":
          contactPhones.push(r.value);
          break;
        case "location_hint":
          locationHints.push(r.value);
          break;
        case "organization_name":
          orgName = r.value;
          orgSourceUrl = r.source_url || undefined;
          break;
        case "organization_same_as":
          orgSameAs = parseJsonArray(r.value);
          orgSourceUrl = r.source_url || orgSourceUrl;
          break;
        default:
          break;
      }
      continue;
    }
    if (r.record_type === "faq" && r.field === "entry") {
      try {
        const parsed = JSON.parse(r.value) as {
          question?: string;
          answer?: string;
        };
        if (parsed.question && parsed.answer) {
          faqs.push({
            question: parsed.question,
            answer: parsed.answer,
            sourceUrl: r.source_url || undefined,
          });
          const meta = parseNotesMeta(r.notes);
          evidence.push({
            id: meta.id ?? `faq_${createHash("sha256").update(r.value).digest("hex").slice(0, 12)}`,
            field: "faq",
            value: `Q: ${parsed.question} A: ${parsed.answer}`,
            kind: r.evidence_type || "observed",
            confidence: toConfidence(r.confidence, "high"),
            sourceUrl: r.source_url || undefined,
            recordType: "faq",
          });
        }
      } catch {
        /* skip malformed */
      }
      continue;
    }
    if (r.record_type === "offer" && r.field === "hint") {
      offers.push({
        label: r.value,
        sourceUrl: r.source_url || undefined,
      });
      continue;
    }
    if (r.record_type === "crawl_meta") {
      if (r.field === "pageCount") pageCount = Number(r.value) || undefined;
      else if (r.field === "fetchAttempts") {
        fetchAttempts = Number(r.value) || undefined;
      } else if (r.field === "failedUrl") failedUrls.push(r.value);
      else if (r.field === "pageKind") pageKinds.push(r.value);
      else if (r.field === "collectionMethod") collectionMethods.push(r.value);
      else if (r.field === "acceptanceGate") acceptanceGate = r.value;
      else if (r.field === "detectedLocation") {
        detectedLocations.push({
          value: r.value,
          sourceUrl: r.source_url || undefined,
          confidence: r.confidence,
        });
      }
      continue;
    }
    if (r.record_type === "evidence") {
      const meta = parseNotesMeta(r.notes);
      evidence.push({
        id:
          meta.id ??
          `ev_${createHash("sha256").update(`${r.field}|${r.value}|${r.source_url}`).digest("hex").slice(0, 12)}`,
        field: r.field,
        value: r.value,
        kind: r.evidence_type || "observed",
        confidence: toConfidence(r.confidence, "medium"),
        sourceUrl: r.source_url || undefined,
        sourcePageType: meta.sourcePageType,
        recordType: "evidence",
      });
    }
  }

  const businessName = profile.get("businessName")?.value?.trim();
  const website = profile.get("website")?.value?.trim();
  if (!businessName || !website) {
    throw new Error("Company CSV missing businessName or website");
  }

  let companyId = "";
  try {
    companyId = new URL(website).hostname.replace(/^www\./, "");
  } catch {
    companyId = website.replace(/^https?:\/\//, "").split("/")[0] ?? website;
  }

  const normalizeEvidenceType = (
    raw: string
  ): "observed" | "inferred" | "recommended" => {
    const t = raw.trim().toLowerCase();
    if (t === "observed") return "observed";
    if (t === "recommended") return "recommended";
    // CSV may still use legacy "derived"; treat as inferred.
    return "inferred";
  };

  const fieldOf = (name: string) => {
    const p = profile.get(name);
    if (!p?.value?.trim()) return undefined;
    const evidenceType = normalizeEvidenceType(p.evidence_type);
    return {
      value: p.value,
      evidenceType,
      provenance: evidenceType,
      sourceUrl: p.source_url || undefined,
    };
  };

  const projection = companyProfileProjectionSchema.parse({
    companyId,
    schemaVersion: "2.0",
    artifactHash: artifactHashOfCsv(text),
    website,
    businessName,
    description: fieldOf("description"),
    audience: fieldOf("audience"),
    valueProposition: fieldOf("valueProposition"),
    brandVoice: fieldOf("brandVoice"),
    marketingOpportunity: fieldOf("marketingOpportunity"),
    products: parseJsonArray(profile.get("products")?.value),
    services: parseJsonArray(profile.get("services")?.value),
    indexedProducts: (() => {
      try {
        const raw = profile.get("indexedProducts")?.value;
        if (!raw) return [];
        const parsed = JSON.parse(raw) as unknown;
        if (!Array.isArray(parsed)) return [];
        return parsed.filter(
          (p): p is { name: string; price?: string; sourceUrl?: string } =>
            !!p && typeof p === "object" && typeof (p as { name?: unknown }).name === "string"
        );
      } catch {
        return [];
      }
    })(),
    colors: parseJsonArray(profile.get("colors")?.value).length
      ? parseJsonArray(profile.get("colors")?.value)
      : colors,
    socialProfiles: (() => {
      try {
        return JSON.parse(profile.get("socialProfiles")?.value || "[]") as unknown[];
      } catch {
        return [];
      }
    })(),
    competitors: (() => {
      try {
        return JSON.parse(profile.get("competitors")?.value || "[]") as unknown[];
      } catch {
        return [];
      }
    })(),
    contentOpportunities: parseJsonArray(
      profile.get("seo.contentOpportunities")?.value
    ),
    seo: {
      metadataCompleteness: profile.get("seo.metadataCompleteness")?.value,
      pageSpeedNote: profile.get("seo.pageSpeedNote")?.value,
      technicalObservations: parseJsonArray(
        profile.get("seo.technicalObservations")?.value
      ),
    },
    signals: {
      title,
      metaDescription,
      headings,
      ctaTexts,
      productText,
      aboutText,
      bodySample,
      testimonialText,
      colors,
      contactEmails,
      contactPhones,
      logoUrl,
      locationHints,
      organization: orgName
        ? { name: orgName, sameAs: orgSameAs, sourceUrl: orgSourceUrl }
        : null,
    },
    faqs,
    offers,
    crawlMeta: {
      pageCount,
      fetchAttempts,
      failedUrls,
      pageKinds,
      collectionMethods,
      acceptanceGate,
      detectedLocations,
    },
    evidence,
    derivedFieldNames: parseJsonArray(profile.get("derivedFieldNames")?.value),
  });

  return projection;
}


