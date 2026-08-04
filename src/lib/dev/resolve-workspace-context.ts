import { and, desc, eq } from "drizzle-orm";

import { getDb } from "@/db";
import { brandProfiles, brands } from "@/db/schema";
import { brandProfileSchema } from "@/engine/discovery/brand-profile";
import type { ActiveBrandCookiePayload } from "@/lib/dev/active-brand-cookie";
import { toDashboardBrand } from "@/lib/dev/to-dashboard-brand";
import { tryLoadCompanyBrand } from "@/lib/company-profile/load-company-brand";
import {
  DEV_USER_NAME,
  DEV_ZYNAVA_BRAND_KEY,
  ZYNAVA_NAME,
  ZYNAVA_WEBSITE,
} from "@/lib/dev/zynava-constants";

export type WorkspaceContextResult =
  | { ok: true; active: false }
  | {
      ok: true;
      active: true;
      companyName: string;
      website: string;
      userName: string;
      brandId: string;
      hasProfile: boolean;
      hasStrategy: boolean;
      suggestedPhase: "marketing-topic";
      dashboardBrand: ReturnType<typeof toDashboardBrand>;
    };

async function dashboardBrandFromCookie(cookie: ActiveBrandCookiePayload) {
  let dashboardBrand = toDashboardBrand({
    businessName: cookie.companyName,
    website: cookie.website,
    description: `${cookie.companyName} development workspace.`,
    audience: "Primary audience",
    products: [],
    services: [],
    indexedProducts: [],
    valueProposition: "",
    brandVoice: "",
    marketingOpportunity: "",
    colors: [],
    socialProfiles: [],
    seoSummary: {
      metadataCompleteness: "partial",
      pageSpeedNote: "",
      technicalObservations: [],
      contentOpportunities: [],
    },
    competitors: [],
  });

  if (
    process.env.DATABASE_URL &&
    cookie.brandId &&
    !cookie.brandId.startsWith("fixture:")
  ) {
    try {
      const db = getDb();
      const [owned] = await db
        .select()
        .from(brands)
        .where(
          and(
            eq(brands.id, cookie.brandId),
            eq(brands.devKey, DEV_ZYNAVA_BRAND_KEY)
          )
        )
        .limit(1);
      if (owned) {
        const [profileRow] = await db
          .select()
          .from(brandProfiles)
          .where(eq(brandProfiles.brandId, owned.id))
          .orderBy(desc(brandProfiles.createdAt))
          .limit(1);
        if (profileRow) {
          const parsed = brandProfileSchema.safeParse(profileRow.profile);
          if (parsed.success) {
            dashboardBrand = toDashboardBrand(parsed.data);
          }
        }
      }
    } catch {
      // keep cookie-derived stub
    }
  }

  return dashboardBrand;
}

export async function resolveWorkspaceContext(
  cookie: ActiveBrandCookiePayload | null
): Promise<WorkspaceContextResult> {
  if (cookie) {
    const dashboardBrand = await dashboardBrandFromCookie(cookie);
    return {
      ok: true,
      active: true,
      companyName: cookie.companyName,
      website: cookie.website,
      userName: cookie.userName,
      brandId: cookie.brandId,
      hasProfile: cookie.hasProfile,
      hasStrategy: cookie.hasStrategy,
      suggestedPhase: "marketing-topic",
      dashboardBrand,
    };
  }

  const fixture = tryLoadCompanyBrand("zynava.com");
  if (fixture) {
    const dashboardBrand = toDashboardBrand(fixture.brandProfile);
    return {
      ok: true,
      active: true,
      companyName: fixture.brandProfile.businessName || ZYNAVA_NAME,
      website: fixture.brandProfile.website || ZYNAVA_WEBSITE,
      userName: DEV_USER_NAME,
      brandId: `fixture:${DEV_ZYNAVA_BRAND_KEY}`,
      hasProfile: true,
      hasStrategy: Boolean(fixture.strategyPreview),
      suggestedPhase: "marketing-topic",
      dashboardBrand,
    };
  }

  return { ok: true, active: false };
}
