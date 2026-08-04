import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isStaleBundleApply } from "./use-studio-bundle";

describe("stale bundle guard", () => {
  const applied = { atomId: "atom_1", generation: 7 };

  it("drops a package captured before Reset Studio", () => {
    assert.equal(
      isStaleBundleApply(applied, { atomId: "atom_1", generation: 6 }),
      true
    );
  });

  it("keeps the reset itself and anything after it", () => {
    assert.equal(
      isStaleBundleApply(applied, { atomId: "atom_1", generation: 7 }),
      false
    );
    assert.equal(
      isStaleBundleApply(applied, { atomId: "atom_1", generation: 8 }),
      false
    );
  });

  it("never blocks a different atom or a first load", () => {
    assert.equal(
      isStaleBundleApply(applied, { atomId: "atom_2", generation: 1 }),
      false
    );
    assert.equal(
      isStaleBundleApply(null, { atomId: "atom_1", generation: 1 }),
      false
    );
  });

  it("keeps bundles with no generation stamp", () => {
    assert.equal(
      isStaleBundleApply(applied, { atomId: "atom_1", generation: null }),
      false,
      "older bundles predate studioGeneration — dropping them would freeze the UI"
    );
  });
});
