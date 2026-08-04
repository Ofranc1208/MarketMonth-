import { and, eq } from "drizzle-orm";

import type {
  BrandProfile,
  StrategyIntent,
  StrategyPreview,
} from "@/engine/discovery/brand-profile";
import { normalizeWebsiteUrl } from "@/engine/discovery/normalize-url";
import { getDb } from "@/db";
import {
  brandProfiles,
  brands,
  strategyPreviews,
  websiteAnalyses,
} from "@/db/schema";
import {
  DEV_ZYNAVA_BRAND_KEY,
  ZYNAVA_NAME,
  ZYNAVA_WEBSITE,
} from "@/lib/dev/zynava-constants";

/**
 * Persist discovery under the owned Zynava brand.
 * Never reassigns a brand owned by another user.
 * neon-http has no transactions — operations are sequential with ownership checks.
 */
export async function persistUnderOwnedBrand(input: {
  brandId: string;
  brandProfile: BrandProfile;
  strategyPreview: StrategyPreview | null;
  intent?: StrategyIntent;
}): Promise<void> {
  const db = getDb();
  const normalizedUrl = normalizeWebsiteUrl(ZYNAVA_WEBSITE);

  // Guard: owned brand still ours
  const [owned] = await db
    .select()
    .from(brands)
    .where(
      and(eq(brands.id, input.brandId), eq(brands.devKey, DEV_ZYNAVA_BRAND_KEY))
    )
    .limit(1);
  if (!owned?.userId) {
    throw new Error("Owned Zynava brand missing; aborting persist.");
  }

  // If an analysis exists for this URL and points at a foreign-owned brand, do not steal it.
  const [existingAnalysis] = await db
    .select()
    .from(websiteAnalyses)
    .where(eq(websiteAnalyses.normalizedUrl, normalizedUrl))
    .limit(1);

  let analysisId: string;

  if (existingAnalysis) {
    let foreignOwned = false;
    if (
      existingAnalysis.brandId &&
      existingAnalysis.brandId !== input.brandId
    ) {
      const [linked] = await db
        .select()
        .from(brands)
        .where(eq(brands.id, existingAnalysis.brandId))
        .limit(1);
      foreignOwned = Boolean(
        linked?.userId && linked.userId !== owned.userId
      );
    }

    if (foreignOwned) {
      // Never claim foreign brand — copy into a dedicated owned analysis URL
      const ownedUrl = `${normalizedUrl.replace(/\/$/, "")}/__dev_zynava`;
      const [ownedAnalysis] = await db
        .select()
        .from(websiteAnalyses)
        .where(eq(websiteAnalyses.normalizedUrl, ownedUrl))
        .limit(1);
      if (ownedAnalysis) {
        analysisId = ownedAnalysis.id;
        await db
          .update(websiteAnalyses)
          .set({ brandId: input.brandId })
          .where(eq(websiteAnalyses.id, analysisId));
      } else {
        const [created] = await db
          .insert(websiteAnalyses)
          .values({
            brandId: input.brandId,
            normalizedUrl: ownedUrl,
            crawlMeta: { source: "dev-bootstrap", intent: input.intent },
          })
          .returning();
        analysisId = created.id;
      }
    } else {
      // Orphan, unowned, or already our brand — attach safely
      analysisId = existingAnalysis.id;
      await db
        .update(websiteAnalyses)
        .set({ brandId: input.brandId })
        .where(eq(websiteAnalyses.id, analysisId));
    }
  } else {
    const [created] = await db
      .insert(websiteAnalyses)
      .values({
        brandId: input.brandId,
        normalizedUrl,
        crawlMeta: { source: "dev-bootstrap", intent: input.intent },
      })
      .returning();
    analysisId = created.id;
  }

  const profile = {
    ...input.brandProfile,
    businessName: input.brandProfile.businessName || ZYNAVA_NAME,
    website: ZYNAVA_WEBSITE,
  };

  const [profileRow] = await db
    .insert(brandProfiles)
    .values({
      analysisId,
      brandId: input.brandId,
      profile,
      evidence: [],
    })
    .returning();

  if (input.strategyPreview) {
    await db.insert(strategyPreviews).values({
      brandProfileId: profileRow.id,
      preview: input.strategyPreview,
    });
  }
}
