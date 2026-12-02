import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  DEFAULT_NARRATOR_VOICE,
  narratorSampleUrl,
  resolveNarratorId,
  voicesForGender,
} from "./voice-library";

describe("voice library", () => {
  it("defaults new projects to Achird", () => {
    assert.equal(DEFAULT_NARRATOR_VOICE, "Achird");
    assert.equal(resolveNarratorId({}), "Achird");
    assert.equal(resolveNarratorId({ project: "Kore", scene: "" }), "Achird");
  });

  it("groups voices by the Voice Library gender", () => {
    const male = voicesForGender("male").map((voice) => voice.id);
    const female = voicesForGender("female").map((voice) => voice.id);
    assert.deepEqual(male, ["Achird", "Charon", "Puck", "Orus"]);
    assert.ok(female.includes("Aoede"));
    assert.ok(female.includes("Zephyr"));
    assert.equal(male.includes("Aoede"), false);
  });

  it("prefers a scene override, then the project narrator", () => {
    assert.equal(
      resolveNarratorId({ scene: "Puck", project: "Achird" }),
      "Puck"
    );
    assert.equal(resolveNarratorId({ project: "chiron" }), "Achird");
    assert.equal(resolveNarratorId({ project: "Charon" }), "Charon");
  });

  it("points samples at static public files", () => {
    assert.equal(narratorSampleUrl("Achird"), "/voice-samples/achird.mp3");
  });
});
