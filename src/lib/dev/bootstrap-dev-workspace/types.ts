import type { BrandProfile, StrategyPreview } from "@/engine/discovery/brand-profile";
import { toDashboardBrand } from "@/lib/dev/to-dashboard-brand";

export type DevWorkspaceHandoff = {
  brandId: string;
  companyName: string;
  website: string;
  userName: string;
  hasProfile: boolean;
  hasStrategy: boolean;
  suggestedPhase: "marketing-topic";
  dashboardBrand: ReturnType<typeof toDashboardBrand>;
};

export type ResolvedDiscovery = {
  brandProfile: BrandProfile | null;
  strategyPreview: StrategyPreview | null;
  source: "ids" | "payload" | "owned_db" | "fixture";
};
