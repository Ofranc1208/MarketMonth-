import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { SceneCard } from "@/brain/content-studio/schemas/format-package";
import {
  OST_LAYOUT_VERSION,
  resolveOstAnimationPreset,
} from "@/brain/content-studio/on-screen-text-layout-metrics";

import {
  computePackageAssemblyReadiness,
  computeSceneReadiness,
  manualScenePromptComplete,
  narrationExceedsSingleClipBudget,
} from "./compute-scene-readiness";

function scene(overrides: Partial<SceneCard> = {}): SceneCard {
  return {
    id: "s1",
    order: 0,
    durationSeconds: 5,
    narration: "Hello",
    visualPrompt: "A desk",
    assetType: "image",
    onScreenText: "HI",
    ...overrides,
  };
}

function readyAssets(overrides: Partial<SceneCard> = {}): Partial<SceneCard> {
  return {
    render: {
      status: "succeeded",
      assetUrl: "https://cdn.example.com/still.png",
      visualPromptUsed: "A desk",
      assetTypeUsed: "image",
    },
    voice: {
      status: "succeeded",
      assetUrl: "https://cdn.example.com/v.mp3",
      durationSeconds: 2,
      scriptUsed: "Hello",
    },
    composedVideo: {
      status: "succeeded",
      assetUrl: "https://cdn.example.com/c.mp4",
      onScreenTextUsed: "HI",
      voiceScriptUsed: "Hello",
      ostLayoutVersion: OST_LAYOUT_VERSION,
      ostAnimationPreset: resolveOstAnimationPreset(),
    },
    ...overrides,
  };
}

describe("computeSceneReadiness", () => {
  it("marks image scene ready when all required assets are current", () => {
    const r = computeSceneReadiness({
      promptSaved: true,
      scene: scene(readyAssets()),
    });
    assert.equal(r.motion, "not_applicable");
    assert.equal(r.sceneReady, true);
  });

  it("does not treat failed status with retained URL as Ready", () => {
    const r = computeSceneReadiness({
      promptSaved: true,
      scene: scene(
        readyAssets({
          voice: {
            status: "failed",
            assetUrl: "https://cdn.example.com/old.mp3",
            durationSeconds: 2,
            scriptUsed: "Hello",
          },
        })
      ),
    });
    assert.equal(r.voice, "failed");
    assert.equal(r.sceneReady, false);
  });

  it("marks voice outdated when narration drifts from scriptUsed", () => {
    const r = computeSceneReadiness({
      promptSaved: true,
      scene: scene(
        readyAssets({
          narration: "Changed",
          voice: {
            status: "succeeded",
            assetUrl: "https://cdn.example.com/v.mp3",
            durationSeconds: 2,
            scriptUsed: "Hello",
          },
        })
      ),
    });
    assert.equal(r.voice, "outdated");
    assert.equal(r.sceneReady, false);
  });

  it("blocks assembly when composed is stale", () => {
    const r = computeSceneReadiness({
      promptSaved: true,
      scene: scene(
        readyAssets({
          composedVideo: {
            status: "stale",
            assetUrl: "https://cdn.example.com/c.mp4",
          },
        })
      ),
    });
    assert.equal(r.composed, "outdated");
    assert.equal(r.sceneReady, false);
  });

  it("marks composed outdated when ostLayoutVersion is missing", () => {
    const r = computeSceneReadiness({
      promptSaved: true,
      scene: scene(
        readyAssets({
          composedVideo: {
            status: "succeeded",
            assetUrl: "https://cdn.example.com/c.mp4",
            onScreenTextUsed: "HI",
            voiceScriptUsed: "Hello",
          },
        })
      ),
    });
    assert.equal(r.composed, "outdated");
    assert.equal(r.sceneReady, false);
  });

  it("marks composed outdated when ostLayoutVersion is behind", () => {
    const r = computeSceneReadiness({
      promptSaved: true,
      scene: scene(
        readyAssets({
          composedVideo: {
            status: "succeeded",
            assetUrl: "https://cdn.example.com/c.mp4",
            onScreenTextUsed: "HI",
            voiceScriptUsed: "Hello",
            ostLayoutVersion: 2,
            ostAnimationPreset: resolveOstAnimationPreset(),
          },
        })
      ),
    });
    assert.equal(r.composed, "outdated");
    assert.equal(r.sceneReady, false);
  });

  it("requires motion for video assetType", () => {
    const r = computeSceneReadiness({
      promptSaved: true,
      scene: scene(
        readyAssets({
          assetType: "video",
          motionPrompt: "Gentle pan",
          render: {
            status: "succeeded",
            assetUrl: "https://cdn.example.com/still.png",
            visualPromptUsed: "A desk",
            assetTypeUsed: "video",
          },
        })
      ),
    });
    assert.equal(r.motion, "missing");
    assert.equal(r.sceneReady, false);
  });

  it("marks prompt Missing when empty and saved", () => {
    const empty = scene({
      visualPrompt: "",
      narration: "",
      onScreenText: "",
      motionPrompt: "",
    });
    assert.equal(manualScenePromptComplete(empty), false);
    const r = computeSceneReadiness({
      promptSaved: true,
      scene: empty,
    });
    assert.equal(r.promptSaved, "missing");
  });

  it("marks prompt Ready when complete and saved", () => {
    const r = computeSceneReadiness({
      promptSaved: true,
      scene: scene(),
    });
    assert.equal(r.promptSaved, "ready");
  });

  it("marks prompt Missing when complete but dirty (unsaved)", () => {
    const r = computeSceneReadiness({
      promptSaved: false,
      scene: scene(),
    });
    assert.equal(r.promptSaved, "missing");
  });

  it("marks prompt Missing for video without Motion Prompt", () => {
    const r = computeSceneReadiness({
      promptSaved: true,
      scene: scene({
        assetType: "video",
        motionPrompt: "",
      }),
    });
    assert.equal(r.promptSaved, "missing");
  });

  it("marks prompt Ready for image without Motion Prompt", () => {
    const r = computeSceneReadiness({
      promptSaved: true,
      scene: scene({
        assetType: "image",
        motionPrompt: "",
      }),
    });
    assert.equal(r.promptSaved, "ready");
  });

  it("marks motion Ready from last-good when latest attempt failed", () => {
    const r = computeSceneReadiness({
      promptSaved: true,
      scene: scene({
        assetType: "video",
        motionPrompt: "Gentle pan",
        ...readyAssets({
          render: {
            status: "succeeded",
            assetUrl: "https://cdn.example.com/still.png",
            assetRef: "still-ref",
            visualPromptUsed: "A desk",
            assetTypeUsed: "video",
          },
          video: {
            status: "failed",
            lastSuccessfulAsset: {
              assetUrl: "https://cdn.example.com/motion.mp4",
              sourceImageUrl: "https://cdn.example.com/still.png",
              motionPromptUsed: "Gentle pan",
            },
            error: { code: "x", message: "empty", retryable: true },
          },
        }),
      }),
    });
    assert.equal(r.motion, "ready");
    assert.equal(r.motionLatestAttemptFailed, true);
  });

  it("marks motion outdated when last-good prompt no longer matches", () => {
    const r = computeSceneReadiness({
      promptSaved: true,
      scene: scene({
        assetType: "video",
        motionPrompt: "New motion",
        ...readyAssets({
          render: {
            status: "succeeded",
            assetUrl: "https://cdn.example.com/still.png",
            visualPromptUsed: "A desk",
            assetTypeUsed: "video",
          },
          video: {
            status: "failed",
            lastSuccessfulAsset: {
              assetUrl: "https://cdn.example.com/motion.mp4",
              sourceImageUrl: "https://cdn.example.com/still.png",
              motionPromptUsed: "Old motion",
            },
          },
        }),
      }),
    });
    assert.equal(r.motion, "outdated");
    assert.equal(r.motionLatestAttemptFailed, false);
  });

  it("marks motion not_applicable when assetType is image (draft overlay case)", () => {
    const r = computeSceneReadiness({
      promptSaved: true,
      scene: scene({
        assetType: "image",
        motionPrompt: "",
        video: {
          status: "failed",
          error: { code: "x", message: "missing", retryable: false },
        },
      }),
    });
    assert.equal(r.motion, "not_applicable");
  });

  it("marks prompt Missing for whitespace-only required fields", () => {
    assert.equal(
      computeSceneReadiness({
        promptSaved: true,
        scene: scene({ visualPrompt: "   " }),
      }).promptSaved,
      "missing"
    );
    assert.equal(
      computeSceneReadiness({
        promptSaved: true,
        scene: scene({ narration: "\n\t" }),
      }).promptSaved,
      "missing"
    );
  });

  it("marks Path B prompt Ready with imported still and empty visual", () => {
    const imported = scene({
      visualPrompt: "",
      narration: "Same mineral. Different price.",
      onScreenText: "",
      assetType: "video",
      motionPrompt: "Slow push-in. Hold all on-plate text.",
      render: {
        status: "succeeded",
        provider: "operator_import",
        assetUrl: "https://cdn.example.com/import.png",
      },
    });
    assert.equal(manualScenePromptComplete(imported), true);
    const r = computeSceneReadiness({
      promptSaved: true,
      scene: imported,
    });
    assert.equal(r.promptSaved, "ready");
    assert.equal(r.still, "ready");
  });

  it("marks Path C prompt Ready with imported clip and empty motion prompt", () => {
    const imported = scene({
      visualPrompt: "",
      narration: "Same mineral. Different price.",
      onScreenText: "",
      assetType: "video",
      motionPrompt: "",
      render: {
        status: "succeeded",
        provider: "operator_import",
        assetUrl: "https://cdn.example.com/import.png",
      },
      video: {
        status: "succeeded",
        provider: "operator_import",
        assetUrl: "https://cdn.example.com/clip.mp4",
        sourceImageUrl: "https://cdn.example.com/import.png",
        lastSuccessfulAsset: {
          assetUrl: "https://cdn.example.com/clip.mp4",
          sourceImageUrl: "https://cdn.example.com/import.png",
        },
      },
    });
    assert.equal(manualScenePromptComplete(imported), true);
    const r = computeSceneReadiness({
      promptSaved: true,
      scene: imported,
    });
    assert.equal(r.promptSaved, "ready");
    assert.equal(r.still, "ready");
    assert.equal(r.motion, "ready");
  });

  it("treats a stale operator import as a current plate after Motion video switch", () => {
    const imported = scene({
      visualPrompt: "",
      narration: "Before you buy—check this.",
      onScreenText: "",
      assetType: "video",
      motionPrompt: "Warm backlight pulses from frame one.",
      render: {
        status: "stale",
        provider: "operator_import",
        assetUrl: "https://cdn.example.com/import.png",
        assetTypeUsed: "image",
      },
    });
    assert.equal(manualScenePromptComplete(imported), true);
    const r = computeSceneReadiness({
      promptSaved: true,
      scene: imported,
    });
    assert.equal(r.promptSaved, "ready");
    assert.equal(r.still, "ready");
  });

  it("does not stale an operator import when Visual Prompt is empty", () => {
    const r = computeSceneReadiness({
      promptSaved: true,
      scene: scene({
        visualPrompt: "",
        narration: "Spoken line",
        render: {
          status: "succeeded",
          provider: "operator_import",
          assetUrl: "https://cdn.example.com/import.png",
          visualPromptUsed: "",
          assetTypeUsed: "image",
        },
      }),
    });
    assert.equal(r.still, "ready");
  });

  it("marks prompt Ready when on-screen text is empty but visual and narration are set", () => {
    assert.equal(
      manualScenePromptComplete(
        scene({
          visualPrompt: "A desk",
          narration: "Spoken line",
          onScreenText: "",
        })
      ),
      true
    );
    assert.equal(
      computeSceneReadiness({
        promptSaved: true,
        scene: scene({
          visualPrompt: "A desk",
          narration: "Spoken line",
          onScreenText: "  ",
        }),
      }).promptSaved,
      "ready"
    );
  });

  it("surfaces advisory narration budget hint for long video-scene narration", () => {
    const long =
      "But here's what most people miss: Magnesium isn't all the same. " +
      "Glycinate is often chosen for calm; citrate, for digestion. Extra words here.";
    assert.equal(narrationExceedsSingleClipBudget(long), true);
    const r = computeSceneReadiness({
      promptSaved: true,
      scene: scene({
        assetType: "video",
        narration: long,
        motionPrompt: "gentle pan",
        video: {
          status: "succeeded",
          assetUrl: "https://cdn.example.com/m.mp4",
        },
        voice: {
          status: "succeeded",
          assetUrl: "https://cdn.example.com/v.mp3",
          durationSeconds: 10,
          scriptUsed: long,
        },
        composedVideo: {
          status: "succeeded",
          assetUrl: "https://cdn.example.com/c.mp4",
          onScreenTextUsed: "HI",
          voiceScriptUsed: long,
          ostLayoutVersion: OST_LAYOUT_VERSION,
          ostAnimationPreset: resolveOstAnimationPreset(),
        },
        render: {
          status: "succeeded",
          assetUrl: "https://cdn.example.com/still.png",
          visualPromptUsed: "A desk",
          assetTypeUsed: "video",
        },
      }),
    });
    assert.match(r.narrationBudgetHint ?? "", /8s motion-clip budget/i);
  });

  it("omits narration budget hint for short narration or image scenes", () => {
    assert.equal(narrationExceedsSingleClipBudget("Short line."), false);
    assert.equal(
      computeSceneReadiness({
        promptSaved: true,
        scene: scene(readyAssets()),
      }).narrationBudgetHint,
      null
    );
  });
});

describe("computePackageAssemblyReadiness", () => {
  it("blocks until every scene is ready", () => {
    const ready = scene({
      id: "a",
      order: 0,
      ...readyAssets({
        render: {
          status: "succeeded",
          assetUrl: "https://cdn.example.com/a.png",
          visualPromptUsed: "A desk",
          assetTypeUsed: "image",
        },
        voice: {
          status: "succeeded",
          assetUrl: "https://cdn.example.com/a.mp3",
          durationSeconds: 1,
          scriptUsed: "Hello",
        },
        composedVideo: {
          status: "succeeded",
          assetUrl: "https://cdn.example.com/a.mp4",
          onScreenTextUsed: "HI",
          voiceScriptUsed: "Hello",
          ostLayoutVersion: OST_LAYOUT_VERSION,
          ostAnimationPreset: resolveOstAnimationPreset(),
        },
      }),
    });
    const notReady = scene({
      id: "b",
      order: 1,
      render: {
        status: "succeeded",
        assetUrl: "https://cdn.example.com/b.png",
        visualPromptUsed: "A desk",
        assetTypeUsed: "image",
      },
    });
    const partial = computePackageAssemblyReadiness([ready, notReady]);
    assert.equal(partial.allReady, false);
    assert.equal(partial.readyScenes, 1);
    assert.match(partial.label, /1 of 2/);

    const full = computePackageAssemblyReadiness([
      ready,
      {
        ...notReady,
        voice: {
          status: "succeeded",
          assetUrl: "https://cdn.example.com/b.mp3",
          durationSeconds: 1,
          scriptUsed: "Hello",
        },
        composedVideo: {
          status: "succeeded",
          assetUrl: "https://cdn.example.com/b.mp4",
          onScreenTextUsed: "HI",
          voiceScriptUsed: "Hello",
          ostLayoutVersion: OST_LAYOUT_VERSION,
          ostAnimationPreset: resolveOstAnimationPreset(),
        },
      },
    ]);
    assert.equal(full.allReady, true);
    assert.equal(full.label, "Ready to assemble");
  });

  it("skips blank scaffold slots — one ready scene + one empty slot assembles", () => {
    const ready = scene({
      id: "a",
      order: 0,
      ...readyAssets({
        render: {
          status: "succeeded",
          assetUrl: "https://cdn.example.com/a.png",
          visualPromptUsed: "A desk",
          assetTypeUsed: "image",
        },
        voice: {
          status: "succeeded",
          assetUrl: "https://cdn.example.com/a.mp3",
          durationSeconds: 1,
          scriptUsed: "Hello",
        },
        composedVideo: {
          status: "succeeded",
          assetUrl: "https://cdn.example.com/a.mp4",
          onScreenTextUsed: "HI",
          voiceScriptUsed: "Hello",
          ostLayoutVersion: OST_LAYOUT_VERSION,
          ostAnimationPreset: resolveOstAnimationPreset(),
        },
      }),
    });
    const blank = scene({
      id: "b",
      order: 1,
      narration: "",
      visualPrompt: "",
      onScreenText: "",
    });
    const r = computePackageAssemblyReadiness([ready, blank]);
    assert.equal(r.allReady, true);
    assert.equal(r.totalScenes, 1);
    assert.equal(r.blankScenes, 1);
    assert.deepEqual(r.sceneIds, ["a"]);
    assert.match(r.label, /Ready to assemble · 1 empty slot skipped/);

    // A slot with any text is filled, not blank — it must still block.
    const halfFilled = computePackageAssemblyReadiness([
      ready,
      { ...blank, narration: "Only narration so far" },
    ]);
    assert.equal(halfFilled.allReady, false);
    assert.equal(halfFilled.blankScenes, 0);
    assert.match(halfFilled.label, /1 of 2/);

    // All blank → still not ready (nothing to assemble).
    const allBlank = computePackageAssemblyReadiness([
      blank,
      { ...blank, id: "c", order: 2 },
    ]);
    assert.equal(allBlank.allReady, false);
    assert.equal(allBlank.label, "Not ready");
  });
});
