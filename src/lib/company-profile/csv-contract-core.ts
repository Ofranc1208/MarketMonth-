/**
 * CSV v2 contract core — headers, schemas, serialize, assert helpers.
 */
import { createHash } from "node:crypto";

import { z } from "zod";

export const DISCOVERY_CSV_SCHEMA_VERSION = "2.0";

export const DISCOVERY_CSV_HEADERS = [
  "record_type",
  "field",
  "value",
  "source_url",
  "evidence_type",
  "confidence",
  "source_snippet",
  "notes",
  "retrieved_at",
] as const;

export type DiscoveryCsvRow = {
  record_type: string;
  field: string;
  value: string;
  source_url: string;
  evidence_type: string;
  confidence: string;
  source_snippet: string;
  notes: string;
  retrieved_at: string;
};

export type DiscoveryCsvContractIssue = {
  code: string;
  message: string;
};

export function clip(value: string, max = 220): string {
  const cleaned = value.replace(/\s+/g, " ").trim();
  return cleaned.length > max ? `${cleaned.slice(0, max - 1)}…` : cleaned;
}

function q(value: string): string {
  return `"${String(value).replace(/"/g, '""')}"`;
}

export function csvRow(
  partial: Omit<DiscoveryCsvRow, "retrieved_at"> & { retrieved_at?: string },
  retrievedAt: string
): DiscoveryCsvRow {
  return { ...partial, retrieved_at: partial.retrieved_at ?? retrievedAt };
}

export function serializeDiscoveryCsv(rows: DiscoveryCsvRow[]): string {
  const lines = [DISCOVERY_CSV_HEADERS.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.record_type,
        r.field,
        r.value,
        r.source_url,
        r.evidence_type,
        r.confidence,
        r.source_snippet,
        r.notes,
        r.retrieved_at,
      ]
        .map(q)
        .join(",")
    );
  }
  return `${lines.join("\n")}\n`;
}

export function artifactHashOfCsv(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

export function assertDiscoveryCsvHeader(
  headerCells: string[]
): DiscoveryCsvContractIssue[] {
  const normalized = headerCells.map((h) => h.trim().toLowerCase());
  const expected = [...DISCOVERY_CSV_HEADERS];
  if (normalized.length !== expected.length) {
    return [
      {
        code: "HEADER_WIDTH",
        message: `Expected ${expected.length} columns, got ${normalized.length}`,
      },
    ];
  }
  const issues: DiscoveryCsvContractIssue[] = [];
  for (let i = 0; i < expected.length; i++) {
    if (normalized[i] !== expected[i]) {
      issues.push({
        code: "HEADER_NAME",
        message: `Column ${i} expected "${expected[i]}", got "${normalized[i] ?? ""}"`,
      });
    }
  }
  return issues;
}

export function assertDiscoveryCsvSchemaVersion(
  rows: DiscoveryCsvRow[]
): DiscoveryCsvContractIssue[] {
  const versionRow = rows.find(
    (r) => r.record_type === "brand_profile" && r.field === "schemaVersion"
  );
  if (!versionRow) {
    return [
      {
        code: "SCHEMA_VERSION_MISSING",
        message: "brand_profile.schemaVersion row is required",
      },
    ];
  }
  if (versionRow.value !== DISCOVERY_CSV_SCHEMA_VERSION) {
    return [
      {
        code: "SCHEMA_VERSION_MISMATCH",
        message: `Expected schemaVersion ${DISCOVERY_CSV_SCHEMA_VERSION}, got ${versionRow.value} (v1 not accepted)`,
      },
    ];
  }
  return [];
}

export const discoveryCsvEvidenceTypeSchema = z.enum([
  "observed",
  "inferred",
  "recommended",
  "industry_research",
]);

export const discoveryCsvConfidenceSchema = z.enum(["high", "medium", "low"]);

export const discoveryCsvRowSchema = z.object({
  record_type: z.string().min(1),
  field: z.string().min(1),
  value: z.string(),
  source_url: z.string(),
  evidence_type: z.string().min(1),
  confidence: z.string().min(1),
  source_snippet: z.string(),
  notes: z.string(),
  retrieved_at: z.string().min(1),
});

/** Validate row shape (soft on evidence_type/confidence enums for forward compat). */
export function validateDiscoveryCsvRows(
  rows: DiscoveryCsvRow[]
): DiscoveryCsvContractIssue[] {
  const issues: DiscoveryCsvContractIssue[] = [];
  for (let i = 0; i < rows.length; i++) {
    const parsed = discoveryCsvRowSchema.safeParse(rows[i]);
    if (!parsed.success) {
      issues.push({
        code: "ROW_SHAPE",
        message: `Row ${i + 1}: ${parsed.error.issues[0]?.message ?? "invalid"}`,
      });
    }
  }
  return issues;
}

function indexedProductNamesFromRows(rows: DiscoveryCsvRow[]): Set<string> {
  const names = new Set<string>();
  for (const r of rows) {
    if (
      r.record_type === "evidence" &&
      (r.field === "indexedProduct" || r.field === "catalogProduct")
    ) {
      const name = r.value.trim();
      if (name) names.add(name.toLowerCase());
    }
    if (r.record_type === "brand_profile" && r.field === "indexedProducts") {
      try {
        const parsed = JSON.parse(r.value) as Array<{ name?: string }>;
        for (const p of parsed) {
          const name = p.name?.trim();
          if (name) names.add(name.toLowerCase());
        }
      } catch {
        // malformed JSON handled elsewhere
      }
    }
  }
  return names;
}

/**
 * Published-artifact guard: offer rows must never duplicate catalog SKUs.
 * Unit tests on extract-offers catch generation-time leaks; this catches CSV drift.
 */
export function assertOfferRowsDisjointFromCatalog(
  rows: DiscoveryCsvRow[]
): DiscoveryCsvContractIssue[] {
  const catalog = indexedProductNamesFromRows(rows);
  const issues: DiscoveryCsvContractIssue[] = [];
  for (const r of rows) {
    if (r.record_type !== "offer") continue;
    const value = r.value.trim();
    if (!value) continue;
    if (catalog.has(value.toLowerCase())) {
      issues.push({
        code: "OFFER_EQUALS_CATALOG_PRODUCT",
        message: `Offer row "${value}" matches an indexed catalog product for this company`,
      });
    }
  }
  return issues;
}

export function assertDiscoveryCsvContract(input: {
  headerCells: string[];
  rows: DiscoveryCsvRow[];
}): DiscoveryCsvContractIssue[] {
  return [
    ...assertDiscoveryCsvHeader(input.headerCells),
    ...validateDiscoveryCsvRows(input.rows),
    ...assertDiscoveryCsvSchemaVersion(input.rows),
    ...assertOfferRowsDisjointFromCatalog(input.rows),
  ];
}
