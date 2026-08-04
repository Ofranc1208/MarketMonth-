import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  accentWordFromTitle,
  buildOnScreenTextLayout,
  normalizeDisclaimer,
  normalizeSupportLines,
  normalizeTitleLines,
  OST_DISCLAIMER_CANONICAL,
  splitOnScreenTextBlocks,
} from "./on-screen-text-layout";

const MAGNESIUM_OST =
  "Why is\nmagnesium\nattracting attention?\n\nEspecially before bed.\n\nEducational only • not medical advice";

describe("on-screen-text-layout (shared DOM/compose)", () => {
  it("forces four headline lines and two support lines for magnesium hook", () => {
    const layout = buildOnScreenTextLayout({
      onScreenText: MAGNESIUM_OST,
      sceneOrder: 0,
    });
    assert.deepEqual(layout.titleLines, [
      "Why is",
      "magnesium",
      "attracting",
      "attention?",
    ]);
    assert.deepEqual(layout.supportLines, ["Especially before bed."]);
    assert.equal(layout.disclaimer, OST_DISCLAIMER_CANONICAL);
    assert.equal(layout.accentLine, "magnesium");
    assert.equal(accentWordFromTitle(layout.title), "magnesium");
  });

  it("normalizes legacy educational disclaimer copy", () => {
    assert.equal(
      normalizeDisclaimer("Educational only • not medical advice"),
      OST_DISCLAIMER_CANONICAL
    );
  });

  it("defaults showSceneBadge to false (product frame has no chips)", () => {
    const layout = buildOnScreenTextLayout({
      onScreenText: MAGNESIUM_OST,
      sceneOrder: 0,
    });
    assert.equal(layout.showSceneBadge, false);
    assert.equal(layout.sceneLabel, "");
    assert.equal(layout.roleBadge, "hook");
  });

  it("can opt in to badges", () => {
    const layout = buildOnScreenTextLayout({
      onScreenText: MAGNESIUM_OST,
      sceneOrder: 0,
      showSceneBadge: true,
    });
    assert.equal(layout.showSceneBadge, true);
    assert.equal(layout.sceneLabel, "Scene 1");
  });

  it("normalizeTitleLines splits attracting attention? when needed", () => {
    assert.deepEqual(
      normalizeTitleLines("Why is magnesium attracting attention?", [
        "Why is",
        "magnesium",
        "attracting attention?",
      ]),
      ["Why is", "magnesium", "attracting", "attention?"]
    );
  });

  it("normalizeSupportLines keeps Especially before bed. on one line", () => {
    assert.deepEqual(normalizeSupportLines("Especially before bed."), [
      "Especially before bed.",
    ]);
  });

  it("splits blank-line OST blocks consistently", () => {
    const blocks = splitOnScreenTextBlocks(
      "Why is\nmagnesium\nattracting\nattention?\n\nEspecially\nbefore bed.\n\nEducational only • not medical advice"
    );
    assert.match(blocks.title, /magnesium/i);
    assert.match(blocks.support ?? "", /Especially/i);
    assert.match(blocks.disclaimer ?? "", /educational/i);
  });
});
