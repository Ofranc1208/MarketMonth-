import {
  loadProductionBundle,
  saveProductionBundle,
} from "@/brain/content-studio/bundle-store";
import type {
  ContentProductionBundle,
  YouTubeShortFormatPackage,
} from "@/brain/content-studio/schemas/format-package";

import {
  packageMutationLockKey,
  withRenderStepLock,
} from "./render-step-lock";
import { shortPipelineTrace } from "./short-pipeline-trace";

export class StalePackagePersistError extends Error {
  readonly code = "short_package.stale_generation";

  constructor(message: string) {
    super(message);
    this.name = "StalePackagePersistError";
  }
}

export function readStudioGeneration(
  pkg: YouTubeShortFormatPackage | undefined
): number {
  const g = pkg?.studioGeneration;
  if (typeof g === "number" && Number.isFinite(g) && g >= 0) {
    return Math.floor(g);
  }
  return 0;
}

/** Replace the Short package in the bundle and persist (no CAS). */
export async function persistShortPackage(
  bundle: ContentProductionBundle,
  shortPkg: YouTubeShortFormatPackage
): Promise<ContentProductionBundle> {
  const next: ContentProductionBundle = {
    ...bundle,
    packages: bundle.packages.map((p) =>
      p.formatId === "youtube_short" ? shortPkg : p
    ),
    updatedAt: new Date().toISOString(),
  };
  await saveProductionBundle(next);
  return next;
}

export type PersistShortPackageMutationInput = {
  atomId: string;
  atomRevision: number;
  /** Generation captured when the render/mutation started. */
  expectedStudioGeneration: number;
  /** When set, abort if this scene id is missing from the latest package. */
  sceneId?: string;
  mutate: (latest: YouTubeShortFormatPackage) => YouTubeShortFormatPackage;
};

/**
 * Per-atom locked CAS persist: reload latest Short, verify studioGeneration
 * (+ optional sceneId), apply mutate onto latest, then save.
 */
export async function persistShortPackageMutation(
  input: PersistShortPackageMutationInput
): Promise<{
  bundle: ContentProductionBundle;
  shortPkg: YouTubeShortFormatPackage;
}> {
  return withRenderStepLock(packageMutationLockKey(input.atomId), async () => {
    const latest = loadProductionBundle(input.atomId, input.atomRevision);
    if (!latest || latest.atomRevision !== input.atomRevision) {
      throw new StalePackagePersistError(
        "Production bundle changed — discard stale render result"
      );
    }
    const short = latest.packages.find(
      (p): p is YouTubeShortFormatPackage => p.formatId === "youtube_short"
    );
    if (!short) {
      throw new StalePackagePersistError(
        "youtube_short package missing — discard stale render result"
      );
    }
    if (readStudioGeneration(short) !== input.expectedStudioGeneration) {
      shortPipelineTrace(
        "short.render.superseded",
        {
          atomId: input.atomId,
          atomRevision: input.atomRevision,
          sceneId: input.sceneId,
          expectedStudioGeneration: input.expectedStudioGeneration,
          currentStudioGeneration: readStudioGeneration(short),
          reason: "studio_generation_mismatch",
        },
        "fail"
      );
      throw new StalePackagePersistError(
        "Studio package was reset or restructured — discard stale render result"
      );
    }
    if (
      input.sceneId &&
      !short.scenes.some((s) => s.id === input.sceneId)
    ) {
      shortPipelineTrace(
        "short.render.superseded",
        {
          atomId: input.atomId,
          atomRevision: input.atomRevision,
          sceneId: input.sceneId,
          reason: "scene_missing",
        },
        "fail"
      );
      throw new StalePackagePersistError(
        `Scene ${input.sceneId} no longer exists — discard stale render result`
      );
    }

    const nextPkg = input.mutate(short);
    const nextBundle = await persistShortPackage(latest, {
      ...nextPkg,
      studioGeneration: readStudioGeneration(short),
    });
    return { bundle: nextBundle, shortPkg: nextPkg };
  });
}
