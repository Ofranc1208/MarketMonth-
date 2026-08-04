import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import { buildOnScreenTextLayout } from "@/brain/content-studio/on-screen-text-layout";
import { computeOnScreenTextTiming } from "@/brain/content-studio/on-screen-text-spec";

import { buildTitleAssOverlay, escapeAss, formatAssTime } from "./build-title-ass";

const OST =
  "Why is\nmagnesium\nattracting attention?\n\nEspecially before bed.\n\nEducational only • not medical advice";

function magnesiumAss(opts?: {
  durationSeconds?: number;
  animationPreset?: "static" | "stagger-fade-slide";
  showSceneBadge?: boolean;
}): string {
  const layout = buildOnScreenTextLayout({
    onScreenText: OST,
    sceneOrder: 0,
    showSceneBadge: opts?.showSceneBadge === true,
  });
  return buildTitleAssOverlay({
    overlay: {
      titleLines: layout.titleLines,
      supportingText: layout.support,
      supportingLines: layout.supportLines,
      disclaimer: layout.disclaimer,
      sceneLabel: layout.sceneLabel,
      roleBadge: layout.roleBadge,
      showSceneBadge: layout.showSceneBadge,
      accentLine: layout.accentLine,
    },
    durationSeconds: opts?.durationSeconds ?? 8.38,
    width: 1080,
    height: 1920,
    fontFamily: "Bricolage Grotesque 96pt ExtraBold",
    animationPreset: opts?.animationPreset,
  });
}

describe("buildTitleAssOverlay (title parity)", () => {
  it("omits Scene/hook badges by default", () => {
    const ass = magnesiumAss();
    assert.doesNotMatch(ass, /Dialogue:.*BadgeScene/);
    assert.doesNotMatch(ass, /Dialogue:.*BadgeRole/);
    assert.match(ass, /Style: Title,Bricolage Grotesque 96pt ExtraBold,/);
    assert.match(ass, /Style: Title,[^,]+,131,/);
    assert.match(ass, /Style: Title,[^,]+,[^,]+,[^,]+,[^,]+,[^,]+,[^,]+,[^,]+,[^,]+,[^,]+,[^,]+,[^,]+,[^,]+,[^,]+,[^,]+,1,0,1,/);
  });

  it("renders badges when showSceneBadge is true", () => {
    const ass = magnesiumAss({ showSceneBadge: true });
    assert.match(ass, /Dialogue:.*BadgeScene.*,Scene 1/);
    assert.match(ass, /Dialogue:.*BadgeRole.*,hook/);
  });

  it("does not hard-code Scene 1 in the ASS builder source", () => {
    const src = readFileSync(
      path.join(process.cwd(), "src/brain/render/adapters/build-title-ass.ts"),
      "utf8"
    );
    assert.doesNotMatch(src, /Scene 1/);
  });

  it("preserves four title lines and two support lines", () => {
    const layout = buildOnScreenTextLayout({
      onScreenText: OST,
      sceneOrder: 0,
    });
    assert.deepEqual(layout.titleLines, [
      "Why is",
      "magnesium",
      "attracting",
      "attention?",
    ]);
    assert.deepEqual(layout.supportLines, ["Especially before bed."]);
    assert.equal(layout.accentLine, "magnesium");
  });

  it("emits four title Dialogues with magnesium line accent only", () => {
    const ass = magnesiumAss();
    const titleDialogueLines = ass
      .split("\n")
      .filter((line) => /^Dialogue: 0,.*,Title,/.test(line));
    assert.equal(titleDialogueLines.length, 4);
    assert.match(titleDialogueLines[0]!, /Why is/);
    assert.doesNotMatch(titleDialogueLines[0]!, /\\c&H006EAB9A/);
    assert.match(titleDialogueLines[1]!, /\\c&H006EAB9A&\}magnesium/);
    assert.match(ass, /attracting/);
    assert.match(ass, /attention\?/);
  });

  it("emits staggered \\move + \\fad with reference timing (no \\pos)", () => {
    const ass = magnesiumAss({ durationSeconds: 8.38 });
    const timing = computeOnScreenTextTiming(8.38, 4);
    assert.match(ass, /\\fad\(/);
    assert.match(ass, /\\move\(/);
    assert.doesNotMatch(ass, /\\pos\(/);
    assert.match(
      ass,
      new RegExp(
        `\\\\fad\\(${timing.entranceFadeMs},${timing.exitFadeMs}\\)`
      )
    );
    assert.match(
      ass,
      new RegExp(`\\\\move\\([^)]+,0,${timing.entranceDurationMs}\\)`)
    );
    assert.match(ass, /Title,,\d+,\d+,0,,\{\\fad/);

    const supportMatch = ass.match(
      /Dialogue: 0,([^,]+),([^,]+),Support,/
    );
    assert.ok(supportMatch, "support Dialogue present");
    assert.equal(
      supportMatch![1],
      formatAssTime(timing.supportStartMs / 1000)
    );
    assert.equal(
      supportMatch![2],
      formatAssTime(timing.eventEndMs / 1000)
    );
    assert.equal(timing.visibleUntilMs, 7900);
    assert.equal(timing.eventEndMs, 8350);
    assert.ok(timing.entranceEndMs <= 900, "all title lines done by 0.9s");
    assert.ok(
      timing.supportStartMs + timing.entranceDurationMs <= 1400,
      "support visible ~1.4s"
    );

    assert.match(ass, /Especially before bed\./);
    assert.doesNotMatch(ass, /Especially\\Nbefore/);
    assert.match(
      ass,
      /Disclaimer,,[\d,]+,,.*For entertainment and educational purposes only\./
    );
  });

  it("static preset emits full-duration, no animation", () => {
    const ass = magnesiumAss({ animationPreset: "static", durationSeconds: 6 });
    assert.doesNotMatch(ass, /\\move\(/);
    assert.doesNotMatch(ass, /\\fad\(/);
    assert.match(ass, /0:00:06\.00/);
  });

  it("escapeAss strips braces, keeps backslashes, maps newline to \\N", () => {
    assert.equal(escapeAss("a{b}c"), "abc");
    assert.equal(escapeAss("C:\\path"), "C:\\path");
    assert.equal(escapeAss("line1\nline2"), "line1\\Nline2");
  });

  it("formatAssTime clamps centiseconds to ≤99 and floors", () => {
    assert.match(formatAssTime(3.999), /:03\.99$/);
    assert.doesNotMatch(formatAssTime(3.999), /\.100/);
    assert.equal(formatAssTime(0), "0:00:00.00");
    assert.match(formatAssTime(65.5), /1:05\.50/);
  });
});
