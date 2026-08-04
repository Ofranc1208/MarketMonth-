import type { BrandProfile, StrategyPreview } from "@/engine/discovery/brand-profile";
import type { CreatePlanRequest } from "@/lib/dev/create-plan-request";
import { tryLoadCompanyBrand } from "@/lib/company-profile/load-company-brand";
import { toDashboardBrand } from "@/lib/dev/to-dashboard-brand";
import {
  DEV_USER_NAME,
  DEV_ZYNAVA_BRAND_KEY,
  ZYNAVA_NAME,
  ZYNAVA_WEBSITE,
} from "@/lib/dev/zynava-constants";

import { resolveFromPayload } from "./resolve-discovery";
import type { DevWorkspaceHandoff, ResolvedDiscovery } from "./types";

export function handoffFrom(
  brandId: string,
  brandProfile: BrandProfile | null,
  strategyPreview: StrategyPreview | null
): DevWorkspaceHandoff {
  const hasProfile = Boolean(brandProfile);
  const hasStrategy = Boolean(strategyPreview);
  return {
    brandId,
    companyName: brandProfile?.businessName?.trim() || ZYNAVA_NAME,
    website: brandProfile?.website?.trim() || ZYNAVA_WEBSITE,
    userName: DEV_USER_NAME,
    hasProfile,
    hasStrategy,
    suggestedPhase: "marketing-topic",
    dashboardBrand: toDashboardBrand(brandProfile),
  };
}

export function resolveLocalOnly(
  data: CreatePlanRequest,
  resolved: ResolvedDiscovery | null
): DevWorkspaceHandoff {
  let next = resolved ?? resolveFromPayload(data);
  if (!next?.brandProfile) {
    const fixture = tryLoadCompanyBrand("zynava.com");
    if (fixture) {
      next = {
        brandProfile: fixture.brandProfile,
        strategyPreview: fixture.strategyPreview,
        source: "fixture",
      };
    }
  }
  if (!next?.brandProfile) {
    throw new Error(
      "No Zynava research found. Analyze https://zynava.com first, or ensure data/companies/zynava.com/approved.csv exists."
    );
  }
  return handoffFrom(
    `fixture:${DEV_ZYNAVA_BRAND_KEY}`,
    next.brandProfile,
    next.strategyPreview
  );
}
