import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

function walkTs(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      out.push(...walkTs(full));
    } else if (name.endsWith(".ts") && !name.endsWith(".test.ts")) {
      out.push(full);
    }
  }
  return out;
}

describe("video engine import boundary", () => {
  it("H3 modules import nothing named veo", () => {
    const dir = path.join(process.cwd(), "src/brain/render/video-engines/comfy-h3");
    for (const file of walkTs(dir)) {
      const text = readFileSync(file, "utf8");
      assert.doesNotMatch(
        text,
        /veo/i,
        `${path.relative(process.cwd(), file)} mentions veo`
      );
    }
  });

  it("error classifiers never import each other", () => {
    const veo = readFileSync(
      path.join(
        process.cwd(),
        "src/brain/channels/youtube-short/render-saved-scene-video/classify-video-provider-error.ts"
      ),
      "utf8"
    );
    const h3 = readFileSync(
      path.join(
        process.cwd(),
        "src/brain/render/video-engines/comfy-h3/classify-error.ts"
      ),
      "utf8"
    );
    assert.doesNotMatch(veo, /classify-comfy-provider-error|comfy-h3\/classify-error/);
    assert.doesNotMatch(h3, /classify-video-provider-error/);
  });
});
