import type { CreatePlanRequest } from "@/lib/dev/create-plan-request";
import { tryLoadCompanyBrand } from "@/lib/company-profile/load-company-brand";

import { ensureDevUserAndBrand } from "./ensure-dev-user-brand";
import { handoffFrom, resolveLocalOnly } from "./handoff";
import { persistUnderOwnedBrand } from "./persist-owned-brand";
import {
  fetchByIds,
  loadOwnedDiscovery,
  resolveFromPayload,
} from "./resolve-discovery";
import type { DevWorkspaceHandoff, ResolvedDiscovery } from "./types";
import { hasDatabase } from "./zynava-guards";

/**
 * Bootstrap the development Zynava workspace.
 * Precedence: validated IDs → validated payload → owned DB → CSV fixture → error.
 * If Neon is unreachable or schema is not migrated, fall back to fixture/cookie path
 * so Create Plan still opens the Zynava dashboard in local development.
 */
export async function bootstrapDevWorkspace(
  data: CreatePlanRequest
): Promise<DevWorkspaceHandoff> {
  let resolved: ResolvedDiscovery | null = null;
  try {
    resolved = (await fetchByIds(data)) ?? resolveFromPayload(data);
  } catch {
    resolved = resolveFromPayload(data);
  }

  if (!hasDatabase()) {
    return resolveLocalOnly(data, resolved);
  }

  try {
    const owned = await ensureDevUserAndBrand();
    const brandId = owned.brandId;

    if (!resolved?.brandProfile) {
      const fromOwned = await loadOwnedDiscovery(brandId);
      if (fromOwned) resolved = fromOwned;
    }

    if (!resolved?.brandProfile) {
      const fixture = tryLoadCompanyBrand("zynava.com");
      if (fixture) {
        resolved = {
          brandProfile: fixture.brandProfile,
          strategyPreview: fixture.strategyPreview,
          source: "fixture",
        };
      }
    }

    if (!resolved?.brandProfile) {
      throw new Error(
        "No Zynava research found. Analyze https://zynava.com first, or run npm run seed:dev-company -- --company zynava.com."
      );
    }

    if (resolved.source !== "owned_db") {
      try {
        await persistUnderOwnedBrand({
          brandId,
          brandProfile: resolved.brandProfile,
          strategyPreview: resolved.strategyPreview,
          intent: data.intent,
        });
      } catch {
        // Cookie + session handoff still work without persist
      }
    }

    return handoffFrom(
      brandId,
      resolved.brandProfile,
      resolved.strategyPreview
    );
  } catch {
    return resolveLocalOnly(data, resolved);
  }
}
