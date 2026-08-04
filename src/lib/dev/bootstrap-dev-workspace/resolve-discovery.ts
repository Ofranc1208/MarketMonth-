import { desc, eq } from "drizzle-orm";

import {
  brandProfileSchema,
  strategyPreviewSchema,
} from "@/engine/discovery/brand-profile";
import { getDb } from "@/db";
import {
  brandProfiles,
  strategyPreviews,
  websiteAnalyses,
} from "@/db/schema";
import type { CreatePlanRequest } from "@/lib/dev/create-plan-request";

import type { ResolvedDiscovery } from "./types";
import { hasDatabase, isZynavaUrl } from "./zynava-guards";

export async function fetchByIds(
  data: CreatePlanRequest
): Promise<ResolvedDiscovery | null> {
  if (!hasDatabase()) return null;
  if (!data.analysisId && !data.brandProfileId && !data.strategyPreviewId) {
    return null;
  }

  const db = getDb();
  let brandProfile: ResolvedDiscovery["brandProfile"] = null;
  let strategyPreview: ResolvedDiscovery["strategyPreview"] = null;
  let analysisNormalizedUrl: string | null = null;

  if (data.brandProfileId) {
    const [row] = await db
      .select()
      .from(brandProfiles)
      .where(eq(brandProfiles.id, data.brandProfileId))
      .limit(1);
    if (row) {
      const parsed = brandProfileSchema.safeParse(row.profile);
      if (parsed.success) brandProfile = parsed.data;
      const [analysis] = await db
        .select()
        .from(websiteAnalyses)
        .where(eq(websiteAnalyses.id, row.analysisId))
        .limit(1);
      analysisNormalizedUrl = analysis?.normalizedUrl ?? null;
    }
  } else if (data.analysisId) {
    const [analysis] = await db
      .select()
      .from(websiteAnalyses)
      .where(eq(websiteAnalyses.id, data.analysisId))
      .limit(1);
    if (analysis) {
      analysisNormalizedUrl = analysis.normalizedUrl;
      const [row] = await db
        .select()
        .from(brandProfiles)
        .where(eq(brandProfiles.analysisId, analysis.id))
        .orderBy(desc(brandProfiles.createdAt))
        .limit(1);
      if (row) {
        const parsed = brandProfileSchema.safeParse(row.profile);
        if (parsed.success) brandProfile = parsed.data;
      }
    }
  }

  if (data.strategyPreviewId) {
    const [row] = await db
      .select()
      .from(strategyPreviews)
      .where(eq(strategyPreviews.id, data.strategyPreviewId))
      .limit(1);
    if (row) {
      const parsed = strategyPreviewSchema.safeParse(row.preview);
      if (parsed.success) strategyPreview = parsed.data;
      if (!brandProfile) {
        const [bp] = await db
          .select()
          .from(brandProfiles)
          .where(eq(brandProfiles.id, row.brandProfileId))
          .limit(1);
        if (bp) {
          const parsedBp = brandProfileSchema.safeParse(bp.profile);
          if (parsedBp.success) brandProfile = parsedBp.data;
          const [analysis] = await db
            .select()
            .from(websiteAnalyses)
            .where(eq(websiteAnalyses.id, bp.analysisId))
            .limit(1);
          analysisNormalizedUrl = analysis?.normalizedUrl ?? null;
        }
      }
    }
  }

  if (!brandProfile && !strategyPreview) return null;

  // Do not use foreign-owned rows as the sole source unless URL is Zynava
  // (we will copy into owned brand, never reassign foreign ownership).
  const urlOk =
    (brandProfile && isZynavaUrl(brandProfile.website)) ||
    (analysisNormalizedUrl && isZynavaUrl(analysisNormalizedUrl));

  if (!urlOk && brandProfile) {
    // Still allow if business name is Zynava from current session path
    if (brandProfile.businessName.trim().toLowerCase() !== "zynava") {
      return null;
    }
  }

  return { brandProfile, strategyPreview, source: "ids" };
}

export function resolveFromPayload(
  data: CreatePlanRequest
): ResolvedDiscovery | null {
  if (!data.brandProfile && !data.strategyPreview) return null;
  const brandProfile = data.brandProfile
    ? brandProfileSchema.parse(data.brandProfile)
    : null;
  const strategyPreview = data.strategyPreview
    ? strategyPreviewSchema.parse(data.strategyPreview)
    : null;
  return { brandProfile, strategyPreview, source: "payload" };
}

export async function loadOwnedDiscovery(
  brandId: string
): Promise<ResolvedDiscovery | null> {
  if (!hasDatabase()) return null;
  const db = getDb();
  const [analysis] = await db
    .select()
    .from(websiteAnalyses)
    .where(eq(websiteAnalyses.brandId, brandId))
    .orderBy(desc(websiteAnalyses.createdAt))
    .limit(1);

  if (!analysis) return null;

  const [profileRow] = await db
    .select()
    .from(brandProfiles)
    .where(eq(brandProfiles.brandId, brandId))
    .orderBy(desc(brandProfiles.createdAt))
    .limit(1);

  if (!profileRow) return null;

  const brandProfile = brandProfileSchema.safeParse(profileRow.profile);
  if (!brandProfile.success) return null;

  const [strategyRow] = await db
    .select()
    .from(strategyPreviews)
    .where(eq(strategyPreviews.brandProfileId, profileRow.id))
    .orderBy(desc(strategyPreviews.createdAt))
    .limit(1);

  const strategyPreview = strategyRow
    ? strategyPreviewSchema.safeParse(strategyRow.preview)
    : null;

  return {
    brandProfile: brandProfile.data,
    strategyPreview: strategyPreview?.success ? strategyPreview.data : null,
    source: "owned_db",
  };
}
