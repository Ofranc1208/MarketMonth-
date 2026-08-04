import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import {
  REPO_COMPOSE_FONT_FAMILY,
  REPO_COMPOSE_FONT_RELATIVE,
  stageComposeFont,
} from "./resolve-compose-font";

describe("stageComposeFont", () => {
  it("prefers repo-vendored Bricolage Grotesque when present", () => {
    const repoFont = path.join(process.cwd(), REPO_COMPOSE_FONT_RELATIVE);
    assert.ok(
      existsSync(repoFont),
      `expected vendored font at ${REPO_COMPOSE_FONT_RELATIVE}`
    );

    const workRoot = mkdtempSync(path.join(tmpdir(), "mm-compose-font-"));
    const prevFile = process.env.MM_COMPOSE_FONT_FILE;
    const prevFamily = process.env.MM_COMPOSE_FONT_FAMILY;
    try {
      delete process.env.MM_COMPOSE_FONT_FILE;
      delete process.env.MM_COMPOSE_FONT_FAMILY;

      const staged = stageComposeFont(workRoot);
      assert.equal(staged.family, REPO_COMPOSE_FONT_FAMILY);
      assert.equal(staged.fontsDirRelative, "fonts");
      const stagedFiles = readdirSync(path.join(workRoot, "fonts"));
      assert.ok(
        stagedFiles.some((f) => f.toLowerCase().includes("bricolage")),
        `expected staged Bricolage file, got ${stagedFiles.join(", ")}`
      );
    } finally {
      if (prevFile === undefined) delete process.env.MM_COMPOSE_FONT_FILE;
      else process.env.MM_COMPOSE_FONT_FILE = prevFile;
      if (prevFamily === undefined) delete process.env.MM_COMPOSE_FONT_FAMILY;
      else process.env.MM_COMPOSE_FONT_FAMILY = prevFamily;
      rmSync(workRoot, { recursive: true, force: true });
    }
  });
});
