import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const headerSrc = readFileSync(
  path.join(
    process.cwd(),
    "src/components/dashboard/content/studio/vision-shell/studio-header-actions.tsx"
  ),
  "utf8"
);
const scratchClientSrc = readFileSync(
  path.join(
    process.cwd(),
    "src/components/dashboard/content/hooks/use-atom-content-studio/studio-production-api/open-scratch-studio.ts"
  ),
  "utf8"
);

describe("studioAtomKeepPath", () => {
  it("builds the atom deep-link without touching Reset Studio", () => {
    assert.match(
      headerSrc,
      /return `\/content\?atomId=\$\{encodeURIComponent\(atomId\.trim\(\)\)\}`/
    );
  });
});

describe("Start new project header action", () => {
  it("opens a blank Studio on a new atom and never resets the current atom", () => {
    assert.match(headerSrc, /data-testid="studio-start-new-project"/);
    assert.match(headerSrc, /Open blank Studio/);
    assert.match(headerSrc, /Starting new does not wipe it/);
    assert.match(headerSrc, /openScratchStudioRequest/);
    assert.match(
      scratchClientSrc,
      /\/api\/brain\/content\/production\/scratch-studio/
    );
    assert.equal(headerSrc.includes("resetCleanSlate"), false);
    assert.equal(headerSrc.includes("resetStudioCleanSlate"), false);
    assert.equal(headerSrc.includes("reset-clean-slate"), false);
    assert.equal(headerSrc.includes("@/brain/use-cases"), false);
  });
});
