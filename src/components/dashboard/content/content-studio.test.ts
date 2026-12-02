import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import {
  PLATFORM_REGISTRY,
  defaultFormatIdsForYoutube,
  listActiveFormatsForPlatform,
} from "@/brain/content-studio";

import { buildExternalVideoPrompt } from "./studio/build-external-prompt";

const root = process.cwd();

/** Concatenate .ts/.tsx files in a folder (non-recursive) for structural asserts. */
function readFolderSurface(dir: string): string {
  return readdirSync(dir)
    .filter((name) => /\.(ts|tsx)$/.test(name) && !name.includes(".test."))
    .sort()
    .map((name) => readFileSync(path.join(dir, name), "utf8"))
    .join("\n");
}

/** Concatenate studio hook modules so structural asserts survive folder splits. */
function readStudioHookSurface(): string {
  const dir = path.join(
    root,
    "src/components/dashboard/content/hooks/use-atom-content-studio"
  );
  const editActions = readFolderSurface(
    path.join(dir, "use-studio-edit-actions")
  );
  const topLevel = [
    "use-atom-content-studio.ts",
    "use-studio-bundle.ts",
    "studio-scene-actions.ts",
    "seed-short-editors.ts",
    "package-edit-helpers.ts",
    "types.ts",
  ]
    .map((name) => readFileSync(path.join(dir, name), "utf8"))
    .join("\n");
  return `${topLevel}\n${editActions}`;
}

/** Concatenate vision-shell folder so structural asserts survive the split. */
function readVisionShellSurface(): string {
  return readFolderSurface(
    path.join(root, "src/components/dashboard/content/studio/vision-shell")
  );
}

/** Orchestra + sibling folder for scene-asset-panel thin-split. */
function readSceneAssetPanelSurface(): string {
  const orchestra = readFileSync(
    path.join(
      root,
      "src/components/dashboard/content/studio/prompt-rail/scene-asset-panel.tsx"
    ),
    "utf8"
  );
  const folder = readFolderSurface(
    path.join(
      root,
      "src/components/dashboard/content/studio/prompt-rail/scene-asset-panel"
    )
  );
  return `${orchestra}\n${folder}`;
}

/** Orchestra + sibling folder for studio-production-api thin-split. */
function readStudioProductionApiSurface(): string {
  const dir = path.join(
    root,
    "src/components/dashboard/content/hooks/use-atom-content-studio"
  );
  const orchestra = readFileSync(
    path.join(dir, "studio-production-api.ts"),
    "utf8"
  );
  const folder = readFolderSurface(path.join(dir, "studio-production-api"));
  return `${orchestra}\n${folder}`;
}

describe("Content Studio atomId-only entry", () => {
  it("routes atomId to vision shell and bare /content to empty state", () => {
    const studio = readFileSync(
      path.join(root, "src/components/dashboard/content/content-studio.tsx"),
      "utf8"
    );
    assert.match(studio, /AtomDeepLinkStudio/);
    assert.match(studio, /ContentEmptyState/);
    assert.equal(studio.includes("LegacyHandoffContentStudio"), false);
    assert.equal(studio.includes("useContentStudio"), false);
    assert.equal(studio.includes("use-content-studio"), false);
    assert.equal(studio.includes("promptInspectorEnabled"), false);
  });

  it("ships dense vision shell: toolbar, header actions, overlay atom, prompt rail", () => {
    const shell = readVisionShellSurface();
    assert.match(shell, /StudioPlatformToolbar/);
    assert.match(shell, /StudioPromptRail/);
    assert.match(shell, /StudioPreviewCanvas/);
    assert.match(shell, /StudioStoryboard/);
    assert.match(shell, /studio-header/);
    assert.match(shell, /studio-header__brand/);
    assert.match(shell, /studio-header__actions/);
    assert.match(shell, /studio-header__platforms/);
    assert.match(shell, /studio-workspace/);
    assert.match(shell, /studio-strategy-toggle/);
    assert.match(shell, /studio-strategy-overlay/);
    assert.match(shell, /studio-copy-chatgpt-prompt/);
    assert.match(shell, /studio-regenerate/);
    assert.match(shell, /studio-start-new-project/);
    assert.match(shell, /Open blank Studio/);
    assert.match(shell, /studio-export-controls|studio-export-disabled|Assemble Final Short/);
    assert.match(shell, /data-studio-shell/);
    assert.match(shell, /AtomReviewPanel/);
    assert.match(shell, /buildExternalVideoPrompt/);
    assert.match(shell, /\n\s*Strategy\n/);
    assert.match(shell, /promptCopied \? "Copied" : "Prompt"/);
    assert.match(shell, /\n\s*Regen\n/);
    assert.match(shell, /title="Strategy \/ Content Atom"/);
    assert.equal(shell.includes(">Strategy / Content Atom<"), false);
    assert.equal(shell.includes("ChatGPT prompt"), false);
    assert.equal(shell.includes("StudioPlatformTabs"), false);
    assert.equal(shell.includes("StudioFormatTabs"), false);
    assert.equal(shell.includes("h-[248px]"), false);
    assert.equal(shell.includes("100dvh"), false);
    assert.equal(
      existsSync(
        path.join(
          root,
          "src/components/dashboard/content/studio/production-inspector.tsx"
        )
      ),
      false
    );

    const canvas = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/preview/studio-preview-canvas.tsx"
      ),
      "utf8"
    );
    assert.equal(canvas.includes("studio-export-disabled"), false);
    assert.equal(canvas.includes("Regenerate"), false);

    const toolbar = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/platform-toolbar.tsx"
      ),
      "utf8"
    );
    assert.match(toolbar, /studio-format-tabs/);
    assert.match(toolbar, /format-tab-\$\{f\.id\}/);
    assert.match(toolbar, /YOUTUBE_SHORT_FORMAT/);
    assert.match(toolbar, /YOUTUBE_VIDEO_FORMAT/);
  });

  it("does not keep deleted legacy UI modules", () => {
    assert.equal(
      existsSync(
        path.join(root, "src/components/dashboard/content/hooks/use-content-studio.ts")
      ),
      false
    );
    assert.equal(
      existsSync(
        path.join(root, "src/components/dashboard/content/studio-channels.ts")
      ),
      false
    );
    assert.equal(
      existsSync(
        path.join(root, "src/components/dashboard/content/prompt-inspector")
      ),
      false
    );
  });

  it("wraps Content Studio in Suspense for useSearchParams", () => {
    const page = readFileSync(
      path.join(root, "src/app/(app)/content/page.tsx"),
      "utf8"
    );
    assert.match(page, /Suspense/);
    assert.match(page, /ContentStudio/);
  });

  it("exports only ContentStudio from the dashboard content barrel", () => {
    const barrel = readFileSync(
      path.join(root, "src/components/dashboard/content/index.ts"),
      "utf8"
    );
    assert.match(barrel, /ContentStudio/);
    assert.equal(barrel.includes("PromptInspector"), false);
  });

  it("persists Short edits via production PATCH (no sessionStorage save path)", () => {
    const hook = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/hooks/use-atom-content-studio/use-atom-content-studio.ts"
      ),
      "utf8"
    );
    const api = readStudioProductionApiSurface();
    assert.match(api, /method:\s*["']PATCH["']/);
    assert.doesNotMatch(hook, /sessionStorage/);
    assert.doesNotMatch(api, /sessionStorage/);
  });

  it("Phase 3: Short Generated/Manual mode uses durable-edit fields only", () => {
    const hook = readStudioHookSurface();
    const types = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/hooks/use-atom-content-studio/types.ts"
      ),
      "utf8"
    );
    const api = readStudioProductionApiSurface();
    const rail = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/prompt-rail/studio-prompt-rail.tsx"
      ),
      "utf8"
    );
    const modeToggle = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/prompt-rail/prompt-mode-toggle.tsx"
      ),
      "utf8"
    );
    const shell = readVisionShellSurface();
    const previewDir = path.join(
      root,
      "src/components/dashboard/content/studio/preview"
    );
    const preview = [
      readFileSync(path.join(previewDir, "studio-preview-canvas.tsx"), "utf8"),
      readFileSync(path.join(previewDir, "preview-band-header.tsx"), "utf8"),
      readFileSync(path.join(previewDir, "preview-empty-state.tsx"), "utf8"),
      readFileSync(path.join(previewDir, "preview-zoom-dialog.tsx"), "utf8"),
    ].join("\n");
    const storyboard = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/storyboard.tsx"
      ),
      "utf8"
    );

    assert.match(types, /StudioPromptMode/);
    assert.match(types, /"generated"\s*\|\s*"manual"/);
    assert.match(api, /resetToGenerated:\s*true/);
    assert.match(hook, /imagePrompt/);
    assert.match(hook, /voiceoverPrompt/);
    assert.match(hook, /script/);
    assert.doesNotMatch(hook, /sessionStorage/);
    assert.doesNotMatch(hook, /manual-prompt/);
    assert.doesNotMatch(hook, /@\/brain\/channels/);

    assert.match(modeToggle, /studio-prompt-mode/);
    assert.match(modeToggle, /studio-prompt-mode-generated/);
    assert.match(modeToggle, /studio-prompt-mode-manual/);
    assert.match(modeToggle, /Generated/);
    assert.match(modeToggle, /Manual/);
    assert.match(rail, /readOnly=\{fieldsReadOnly\}/);

    assert.match(shell, /onPromptModeChange/);
    assert.match(shell, /formatId === "youtube_short"/);

    assert.match(preview, /studio-preview-image-prompt/);
    assert.match(preview, /studio-preview-voiceover-prompt/);
    assert.match(preview, /studio-preview-script/);
    assert.match(preview, /studio-preview-zoom/);
    assert.match(preview, /studio-preview-zoom-dialog/);
    assert.match(preview, /studio-preview-zoom-video/);
    assert.match(preview, /Expand motion preview/);
    // Download is composed-only (titles + voice); never offer raw motion as primary.
    assert.doesNotMatch(preview, /studio-preview-motion-download/);
    assert.doesNotMatch(preview, /Download motion/);
    assert.match(preview, /studio-preview-compose-download-hint/);
    assert.match(preview, /Retry Scene MP4 to download with titles \+ voice/);
    assert.match(preview, /studio-preview-composed-download/);
    assert.match(preview, /Download scene MP4/);
    /* Checkpoint B: onScreenText DOM overlay over assetUrl (live Manual draft).
     * Class/testid live in preview-onscreen-overlay.tsx; canvas must host the component. */
    assert.match(preview, /SceneOnScreenOverlay/);
    assert.match(preview, /preview-onscreen-overlay/);
    assert.match(preview, /overlayTextTrimmed/);
    assert.match(preview, /const overlayText =/);
    assert.match(preview, /sceneEdits\?\.onScreenText/);
    assert.match(storyboard, /studio-storyboard-script/);
  });

  it("Phase 3B: scene-level durable editor wired on Short prompt rail", () => {
    const hook = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/hooks/use-atom-content-studio/use-atom-content-studio.ts"
      ),
      "utf8"
    );
    const helpers = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/hooks/use-atom-content-studio/package-edit-helpers.ts"
      ),
      "utf8"
    );
    const api = readStudioProductionApiSurface();
    const rail = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/prompt-rail/studio-prompt-rail.tsx"
      ),
      "utf8"
    );
    const sceneEditor = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/prompt-rail/scene-editor.tsx"
      ),
      "utf8"
    );
    const storyboard = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/storyboard.tsx"
      ),
      "utf8"
    );
    const studio = readFileSync(
      path.join(root, "src/components/dashboard/content/content-studio.tsx"),
      "utf8"
    );
    const accordion = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/prompt-rail/prompt-field-accordion.tsx"
      ),
      "utf8"
    );

    assert.match(api, /resetSceneId/);
    assert.match(hook, /setSceneEditField/);
    assert.match(helpers, /buildScenePatches/);
    assert.match(helpers, /ostAppearAfterSeconds/);
    assert.match(helpers, /ostHideAtSeconds/);
    assert.match(rail, /SceneEditor/);
    assert.match(sceneEditor, /studio-scene-editor/);
    assert.match(sceneEditor, /studio-reset-scene/);
    assert.match(sceneEditor, /studio-scene-asset-type/);
    assert.match(sceneEditor, /visualPrompt/);
    assert.match(sceneEditor, /narration/);
    assert.match(sceneEditor, /onScreenText/);
    assert.match(sceneEditor, /ostAppearAfterSeconds/);
    assert.match(sceneEditor, /ostHideAtSeconds/);
    assert.match(storyboard, /onScreenText/);
    assert.match(accordion, /studio-ost-appear-after/);
    assert.match(accordion, /studio-ost-hide-at/);
    assert.match(accordion, /studio-ost-title-color/);
    assert.match(accordion, /studio-ost-title-color-\$\{preset\.id\}/);
    assert.match(accordion, /studio-ost-title-color-custom/);
    assert.match(accordion, /studio-ost-title-color-hex/);
    assert.match(accordion, /Appear after/);
    assert.match(accordion, /Hide at/);
    assert.match(accordion, /Title color/);
    assert.match(accordion, /Headline 1/);
    assert.match(accordion, /holds the titles/);
    assert.match(accordion, /Headline 2/);
    assert.match(accordion, /studio-ost-look-\$\{id\}/);
    assert.match(accordion, /OST_HEADLINE_LOOK_IDS/);
    assert.match(studio, /setSceneEditField\("ostAppearAfterSeconds"/);
    assert.match(studio, /setSceneEditField\("ostHideAtSeconds"/);
    assert.match(studio, /setSceneEditField\("ostTitleColor"/);
    assert.match(studio, /setSceneEditField\("ostTitleColorHex"/);
    assert.match(studio, /setSceneEditField\("ostHeadlines"/);
  });

  it("Phase 3C: Manual mode is a one-scene workspace with paste-prompt ingest", () => {
    const hook = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/hooks/use-atom-content-studio/use-atom-content-studio.ts"
      ),
      "utf8"
    );
    const api = readStudioProductionApiSurface();
    const rail = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/prompt-rail/studio-prompt-rail.tsx"
      ),
      "utf8"
    );
    const sceneEditor = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/prompt-rail/scene-editor.tsx"
      ),
      "utf8"
    );
    const pasteSheet = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/prompt-rail/paste-prompt-sheet.tsx"
      ),
      "utf8"
    );
    const ingestRoute = readFileSync(
      path.join(
        root,
        "src/app/api/brain/content/production/ingest-scene-prompt/route.ts"
      ),
      "utf8"
    );
    const ingestService = readFileSync(
      path.join(
        root,
        "src/brain/channels/youtube-short/ingest-scene-prompt.ts"
      ),
      "utf8"
    );

    assert.match(hook, /ingestScenePrompt/);
    assert.match(api, /ingest-scene-prompt/);
    assert.match(hook, /sceneEditsById/);
    assert.match(hook, /startFromGeneratedScene/);
    assert.doesNotMatch(hook, /from ["']@\/brain\/llm\/openai-client/);
    assert.doesNotMatch(hook, /sessionStorage/);
    assert.doesNotMatch(api, /sessionStorage/);

    const ingestActions = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/hooks/use-atom-content-studio/use-studio-edit-actions/use-scene-ingest-actions.ts"
      ),
      "utf8"
    );
    assert.match(ingestActions, /export type SceneIngestResult/);
    assert.match(ingestActions, /Select a scene before filling/);
    assert.match(ingestActions, /Filled — Save draft to keep/);
    assert.match(sceneEditor, /result\.ok/);
    assert.doesNotMatch(sceneEditor, /if\s*\(\s*!ingestError/);

    const readiness = readFileSync(
      path.join(
        root,
        "src/brain/content-studio/compute-scene-readiness.ts"
      ),
      "utf8"
    );
    assert.match(readiness, /manualScenePromptComplete/);
    assert.match(
      readiness,
      /promptSaved && manualScenePromptComplete\(scene\)/
    );

    assert.match(rail, /isManualWorkspace/);
    assert.match(rail, /!isManualWorkspace && pkg\.status === "research_required"/);
    assert.match(rail, /manualWorkspace=\{isManualWorkspace\}/);
    assert.match(rail, /Visual metaphor/);
    assert.match(rail, /VO \/ voiceover/);
    assert.match(rail, /Content \/ script/);

    assert.match(sceneEditor, /studio-paste-prompt/);
    assert.match(sceneEditor, /SceneAssetPanel/);
    assert.match(sceneEditor, /Scene \$\{sceneIndex\} of \$\{sceneCount\}/);
    const sceneAssetPanel = readSceneAssetPanelSurface();
    assert.match(sceneAssetPanel, /studio-generate-image-shell/);
    assert.match(sceneAssetPanel, /Generate Image/);
    assert.match(sceneAssetPanel, /Regenerate Image/);
    assert.match(sceneAssetPanel, /studio-import-still/);
    assert.match(sceneAssetPanel, /Upload image or clip/);
    assert.match(sceneAssetPanel, /onImportSceneStill/);
    // Motion Prompt lives in the scene prompt accordion (not asset panel).
    assert.match(
      sceneAssetPanel,
      /Add and save Motion Prompt instructions before generating video\./
    );
    assert.doesNotMatch(sceneAssetPanel, /studio-motion-prompt-field/);
    assert.doesNotMatch(sceneAssetPanel, /Optional Veo/);
    assert.match(sceneEditor, /PromptFieldAccordion/);
    assert.match(sceneEditor, /onSceneMotionPromptChange/);
    const assetVideoBtn = sceneAssetPanel.indexOf("studio-scene-asset-video");
    const generateVideo = sceneAssetPanel.indexOf("studio-generate-video");
    assert.ok(assetVideoBtn >= 0 && generateVideo > assetVideoBtn);
    assert.match(sceneAssetPanel, /showMotionPrompt/);
    assert.match(sceneAssetPanel, /assetType === "video"/);
    assert.match(
      sceneAssetPanel,
      /assetType: sceneEdits\.assetType/
    );
    assert.match(sceneAssetPanel, /Scene Visual/);
    assert.match(sceneAssetPanel, /Still image/);
    assert.match(sceneAssetPanel, /Motion video/);
    assert.match(sceneAssetPanel, /studio-asset-type-mode-hint/);
    assert.match(
      sceneAssetPanel,
      /Still image: one image \+ voice → final MP4\. No motion video\./
    );
    assert.match(
      sceneAssetPanel,
      /Motion video: animates the current scene image/
    );
    assert.match(sceneAssetPanel, /Motion clip/);
    assert.doesNotMatch(sceneAssetPanel, /Raw Motion Clip/);
    assert.doesNotMatch(sceneAssetPanel, /Asset Type/);
    assert.match(sceneAssetPanel, /Not required/);
    assert.doesNotMatch(sceneAssetPanel, /Motion current/);
    assert.doesNotMatch(sceneAssetPanel, /return "N\/A"/);
    assert.match(sceneEditor, /Scene Visual/);
    assert.match(sceneEditor, /Still image/);
    assert.match(sceneEditor, /Motion video/);
    assert.doesNotMatch(sceneEditor, /Asset Type/);
    assert.match(sceneAssetPanel, /Voiceover/);
    assert.match(sceneAssetPanel, /Final Scene Video/);
    assert.match(sceneAssetPanel, /Create Scene MP4/);
    assert.match(sceneAssetPanel, /studio-compose-open/);
    assert.match(sceneAssetPanel, /Download scene MP4 \(titles \+ voice\)/);
    assert.match(sceneAssetPanel, /download/);
    assert.doesNotMatch(sceneAssetPanel, /Open \/ download scene MP4/);
    assert.doesNotMatch(sceneAssetPanel, /studio-scene-image-thumb/);
    assert.doesNotMatch(
      sceneAssetPanel,
      /The image used as the visual foundation for this scene/
    );

    assert.match(pasteSheet, /Fill Scene/);
    assert.match(pasteSheet, /studio-paste-prompt-textarea/);
    assert.match(pasteSheet, /Motion Prompt/);
    assert.match(pasteSheet, /Voice Direction/);
    assert.match(pasteSheet, /VOICE DIRECTION/);
    assert.match(pasteSheet, /nothing is\s+generated\s+until\s+you Save Scene/i);

    assert.match(ingestRoute, /requireApiSession/);
    assert.match(ingestRoute, /requireCompanyAccess/);
    assert.match(ingestRoute, /ingestYouTubeShortScenePrompt/);
    assert.doesNotMatch(ingestRoute, /patchYouTubeShortDurableEdits/);

    assert.match(ingestService, /callBrainLlm/);
    assert.match(ingestService, /shortScenePromptIngest/);
    assert.match(ingestService, /youtubeShortSceneIngestExtractSchema/);
    assert.doesNotMatch(ingestService, /saveProductionBundle/);
    assert.doesNotMatch(ingestService, /patchYouTubeShortDurableEdits/);
  });

  it("Phase 3D: durable scene structure + global style + lint-safe hook (backend retained)", () => {
    const hook = readStudioHookSurface();
    const api = readStudioProductionApiSurface();
    const rail = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/prompt-rail/studio-prompt-rail.tsx"
      ),
      "utf8"
    );
    const globalStyle = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/prompt-rail/global-visual-style.tsx"
      ),
      "utf8"
    );
    const studio = readFileSync(
      path.join(root, "src/components/dashboard/content/content-studio.tsx"),
      "utf8"
    );
    const patch = readFileSync(
      path.join(
        root,
        "src/brain/channels/youtube-short/patch-durable-edits.ts"
      ),
      "utf8"
    );
    const compose = readFileSync(
      path.join(
        root,
        "src/brain/channels/youtube-short/compose-effective-image-prompt.ts"
      ),
      "utf8"
    );
    const sceneStructure = readFileSync(
      path.join(root, "src/brain/channels/youtube-short/scene-structure.ts"),
      "utf8"
    );

    assert.match(hook, /applySceneCount/);
    assert.match(hook, /addScene/);
    assert.match(hook, /insertAfterSceneId/);
    assert.match(hook, /removeSelectedScene/);
    assert.match(hook, /clearSelectedScene/);
    assert.match(hook, /globalVisualStyle/);
    assert.match(hook, /sceneStructure/);
    // Derived idle/loading — no sync loading setState in Effects; no timer evasion.
    assert.doesNotMatch(hook, /setTimeout\s*\(\s*(?:\(\)\s*=>|function)/);
    assert.doesNotMatch(hook, /queueMicrotask/);
    assert.doesNotMatch(hook, /await Promise\.resolve\(\)/);
    assert.doesNotMatch(hook, /eslint-disable/);
    assert.match(hook, /Derive atom UI state/);
    assert.match(hook, /Derive bundle UI state/);
    assert.match(hook, /seedShortEditors/);

    assert.match(api, /sceneStructure/);
    assert.match(api, /globalVisualStyle/);
    assert.match(patch, /sceneStructure/);
    assert.match(patch, /applyShortSceneStructureAction/);
    assert.match(sceneStructure, /increaseShortSceneCount/);
    assert.match(sceneStructure, /setCount/);
    assert.match(sceneStructure, /insertShortSceneAfter/);

    assert.match(rail, /GlobalVisualStyleField/);
    assert.match(globalStyle, /studio-global-visual-style-input/);
    assert.match(studio, /globalVisualStyle/);
    assert.match(compose, /composeEffectiveImagePrompt/);
    assert.doesNotMatch(compose, /gemini|imagekit|json2video/i);

    // UI must not import channels (constants come from content-studio barrel).
    assert.doesNotMatch(rail, /@\/brain\/channels/);
  });

  it("Character Profile card sits below GVS; accordion densifies scene prompts", () => {
    const rail = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/prompt-rail/studio-prompt-rail.tsx"
      ),
      "utf8"
    );
    const sceneEditor = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/prompt-rail/scene-editor.tsx"
      ),
      "utf8"
    );
    const stillType = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/prompt-rail/scene-asset-panel/still-type-section.tsx"
      ),
      "utf8"
    );
    const characterCard = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/prompt-rail/character-profile-card.tsx"
      ),
      "utf8"
    );
    const accordion = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/prompt-rail/prompt-field-accordion.tsx"
      ),
      "utf8"
    );

    const gvsIdx = rail.indexOf("<GlobalVisualStyleField");
    const charIdx = rail.indexOf("<CharacterProfileCard");
    const sceneIdx = rail.indexOf("<SceneEditor");
    assert.ok(gvsIdx >= 0 && charIdx > gvsIdx && sceneIdx > charIdx);

    assert.match(rail, /CharacterProfileSheet/);
    assert.match(characterCard, /studio-character-card/);
    assert.match(characterCard, /Needs setup/);
    assert.match(characterCard, /Identity locked/);
    assert.match(sceneEditor, /PromptFieldAccordion/);
    assert.doesNotMatch(sceneEditor, /PromptCard/);
    assert.match(accordion, /studio-prompt-accordion/);
    assert.match(accordion, /PromptFieldSheet/);
    assert.doesNotMatch(stillType, /studio-motion-prompt-field/);
    assert.match(stillType, /studio-source-video-block/);
  });

  it("character presence is per scene: paste links one scene, render gates on the link", () => {
    const readSource = (relative: string) =>
      readFileSync(path.join(root, relative), "utf8");
    const sceneEditor = readSource(
      "src/components/dashboard/content/studio/prompt-rail/scene-editor.tsx"
    );
    const characterLink = readSource(
      "src/components/dashboard/content/studio/prompt-rail/scene-character-link.tsx"
    );
    const pasteSheet = readSource(
      "src/components/dashboard/content/studio/prompt-rail/paste-prompt-sheet.tsx"
    );
    const storyboard = readSource(
      "src/components/dashboard/content/studio/storyboard.tsx"
    );
    const storyboardCss = readSource(
      "src/styles/content-studio/storyboard.css"
    );
    const studio = readSource(
      "src/components/dashboard/content/content-studio.tsx"
    );
    const ingestActions = readSource(
      "src/components/dashboard/content/hooks/use-atom-content-studio/use-studio-edit-actions/use-scene-ingest-actions.ts"
    );
    const saveActions = readSource(
      "src/components/dashboard/content/hooks/use-atom-content-studio/use-studio-edit-actions/use-save-reset-actions.ts"
    );
    const fullGenerate = readSource(
      "src/components/dashboard/content/hooks/use-atom-content-studio/use-studio-edit-actions/use-scene-full-generate.ts"
    );
    const helpers = readSource(
      "src/components/dashboard/content/hooks/use-atom-content-studio/package-edit-helpers.ts"
    );
    const prepareImage = readSource(
      "src/brain/channels/youtube-short/render-saved-scene-image/prepare-scene-render.ts"
    );
    const prepareVideo = readSource(
      "src/brain/channels/youtube-short/render-saved-scene-video/prepare-scene-video.ts"
    );
    const applyStaleOrFinal = readSource(
      "src/brain/channels/youtube-short/render-saved-scene-image/apply-stale-or-final.ts"
    );
    const sceneSourceRevision = readSource(
      "src/brain/channels/youtube-short/scene-source-revision.ts"
    );

    // Scene-level control: add or remove the character for this scene only.
    assert.match(sceneEditor, /SceneCharacterLink/);
    assert.match(sceneEditor, /onSceneCharacterLinkChange/);
    assert.match(characterLink, /studio-scene-character-add/);
    assert.match(characterLink, /studio-scene-character-remove/);
    assert.match(studio, /setSceneEditField\("characterId", v\)/);

    // Paste: a CHARACTER block links that scene; a conflicting block does not
    // silently rewrite the shared profile.
    assert.match(ingestActions, /characterId: hint \? nextProfile\.id : ""/);
    assert.match(ingestActions, /characterHintConflicts/);
    assert.match(ingestActions, /characterDraftIsEmpty/);
    assert.match(pasteSheet, /studio-paste-prompt-notice/);
    assert.match(pasteSheet, /puts the character in this\s+scene/);

    // No path links the character to every scene any more.
    assert.doesNotMatch(saveActions, /buildCharacterLinkPatches/);
    assert.doesNotMatch(fullGenerate, /buildCharacterLinkPatches/);
    assert.doesNotMatch(helpers, /buildCharacterLinkPatches/);
    // Unlink round-trips instead of being dropped as an empty patch value.
    assert.match(helpers, /explicit unlink/);

    // Render + Veo read the per-scene link.
    assert.match(prepareImage, /isSceneCharacterLinked/);
    assert.match(prepareImage, /characterLinked && shortPkg\.primaryCharacter/);
    assert.match(prepareImage, /currentImageSourceRevision/);
    assert.match(prepareVideo, /isSceneCharacterLinked/);
    assert.match(prepareVideo, /currentVideoSourceRevision/);
    // Verify paths share the same revision SoT (no prepare/verify divergence).
    assert.match(applyStaleOrFinal, /currentImageSourceRevision/);
    assert.match(sceneSourceRevision, /isSceneCharacterLinked/);
    assert.match(sceneSourceRevision, /currentImageSourceRevision/);
    assert.match(sceneSourceRevision, /currentVideoSourceRevision/);

    // Storyboard marks the scenes the character appears in.
    assert.match(storyboard, /storyboard-scene-character-/);
    assert.match(storyboard, /studio-storyboard__badge--cast/);
    assert.match(storyboardCss, /\.studio-storyboard__badge--cast/);
  });

  it("Phase 3E: Manual rail drops scene-count clutter; storyboard owns Add/Remove", () => {
    const rail = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/prompt-rail/studio-prompt-rail.tsx"
      ),
      "utf8"
    );
    const sceneEditor = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/prompt-rail/scene-editor.tsx"
      ),
      "utf8"
    );
    const storyboard = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/storyboard.tsx"
      ),
      "utf8"
    );
    const shell = readVisionShellSurface();
    const studio = readFileSync(
      path.join(root, "src/components/dashboard/content/content-studio.tsx"),
      "utf8"
    );
    const css = [
      readFileSync(path.join(root, "src/styles/content-studio.css"), "utf8"),
      readFileSync(
        path.join(root, "src/styles/content-studio/storyboard.css"),
        "utf8"
      ),
    ].join("\n");

    // Rail: no scene-count presets / Apply / Add / Remove
    assert.doesNotMatch(rail, /SceneSetup/);
    assert.doesNotMatch(rail, /studio-scene-count/);
    assert.doesNotMatch(rail, /onApplySceneCount/);
    assert.doesNotMatch(rail, /onAddScene/);
    assert.doesNotMatch(rail, /onRemoveScene/);
    assert.doesNotMatch(sceneEditor, /studio-remove-scene/);
    assert.doesNotMatch(sceneEditor, /Remove Scene/);
    assert.match(rail, /GlobalVisualStyleField/);
    assert.match(sceneEditor, /studio-paste-prompt/);
    assert.match(sceneEditor, /studio-reset-scene/);

    // Storyboard header owns Add / Remove Selected (both prompt modes — not Manual-only)
    assert.match(storyboard, /studio-storyboard-actions/);
    assert.match(storyboard, /studio-add-scene/);
    assert.match(storyboard, /studio-remove-selected/);
    assert.match(storyboard, /studio-remove-scene-confirm/);
    assert.match(storyboard, /studio-clear-scene/);
    assert.match(storyboard, /studio-clear-scene-confirm/);
    assert.match(storyboard, /studio-reset-clean-slate/);
    assert.match(storyboard, /studio-reset-clean-slate-confirm/);
    assert.match(storyboard, /studio-storyboard-min-scenes-hint/);
    assert.match(storyboard, /Add Scene/);
    assert.match(storyboard, /Remove Selected/);
    assert.match(storyboard, /Clear Scene/);
    assert.match(storyboard, /Reset Studio/);
    assert.doesNotMatch(
      storyboard,
      /promptMode === "manual" &&\s*Boolean\(onAddScene\)/
    );
    assert.match(storyboard, /data-selected=\{selected \? "true" : "false"\}/);
    assert.match(storyboard, /aria-pressed=\{selected\}/);
    assert.match(storyboard, /studio-storyboard__badge--visual/);
    assert.match(storyboard, /STILL/);
    assert.match(storyboard, /MOTION/);
    assert.match(css, /\.studio-storyboard__badge--visual/);
    assert.match(shell, /onRemoveSelectedScene/);
    assert.match(shell, /onClearSelectedScene/);
    assert.match(shell, /onClearScene/);
    assert.match(shell, /onAddScene/);
    assert.match(shell, /onResetStudioCleanSlate/);
    assert.match(
      readFileSync(
        path.join(
          root,
          "src/components/dashboard/content/hooks/use-atom-content-studio/studio-production-api/patch-durable-edits.ts"
        ),
        "utf8"
      ),
      /resetCleanSlate/
    );
    assert.match(
      readFileSync(
        path.join(
          root,
          "src/components/dashboard/content/hooks/use-atom-content-studio/studio-production-api/patch-durable-edits.ts"
        ),
        "utf8"
      ),
      /clearSceneId/
    );
    // In-flight render/save responses must not resurrect scenes a reset cleared.
    assert.match(
      readFileSync(
        path.join(
          root,
          "src/components/dashboard/content/hooks/use-atom-content-studio/use-studio-bundle.ts"
        ),
        "utf8"
      ),
      /isStaleBundleApply\(appliedGenerationRef\.current/
    );
    assert.doesNotMatch(studio, /onApplySceneCount/);
    assert.match(
      readFileSync(
        path.join(
          root,
          "src/components/dashboard/content/studio/prompt-rail/prompt-rail-actions.tsx"
        ),
        "utf8"
      ),
      /Reset to generated/
    );
    assert.match(
      readFileSync(
        path.join(
          root,
          "src/components/dashboard/content/studio/prompt-rail/prompt-rail-actions.tsx"
        ),
        "utf8"
      ),
      /studio-save-status/
    );
    assert.match(
      readFileSync(
        path.join(
          root,
          "src/components/dashboard/content/studio/prompt-rail/prompt-rail-actions.tsx"
        ),
        "utf8"
      ),
      /Unsaved changes/
    );
    assert.match(studio, /onClearSceneVoice/);
    assert.match(readSceneAssetPanelSurface(), /studio-clear-voice/);

    // ~15% shorter Short cards + clearer selection + no vertical scroll on track
    assert.match(css, /4\.45rem/);
    assert.match(css, /6\.375rem/);
    assert.match(
      css,
      /\.studio-storyboard__card\[data-selected="true"\]/
    );
    assert.match(css, /border-width: 2px/);
    assert.match(css, /overflow-y: hidden/);
    assert.match(css, /flex: 0 0 auto/);
  });

  it("locks studio in AppShell and contains stage/storyboard min-content", () => {
    const appShell = readFileSync(
      path.join(root, "src/components/layout/app-shell.tsx"),
      "utf8"
    );
    const shellCss = readFileSync(
      path.join(root, "src/styles/content-studio/shell.css"),
      "utf8"
    );
    const storyboardCss = readFileSync(
      path.join(root, "src/styles/content-studio/storyboard.css"),
      "utf8"
    );
    const globals = readFileSync(path.join(root, "src/app/globals.css"), "utf8");

    assert.match(appShell, /has-\[\[data-studio-shell\]\]:overflow-hidden/);
    assert.doesNotMatch(
      appShell,
      /lg:has-\[\[data-studio-shell\]\]:overflow-hidden/
    );
    assert.match(appShell, /has-\[\[data-studio-shell\]\]:max-w-none/);
    assert.doesNotMatch(
      appShell,
      /lg:has-\[\[data-studio-shell\]\]:max-w-none/
    );
    assert.match(appShell, /max-h-dvh/);
    assert.match(appShell, /app-shell-lock/);
    assert.match(appShell, /flex-1 flex-col/);
    assert.match(globals, /html\.app-shell-lock/);
    assert.match(shellCss, /flex:\s*1 1 0/);

    assert.match(shellCss, /grid-template-rows:\s*minmax\(0,\s*1fr\)/);
    assert.match(
      shellCss,
      /\.studio-workspace__stage\s*\{[^}]*min-width:\s*0/
    );
    assert.match(storyboardCss, /\.studio-storyboard\s*\{[^}]*min-width:\s*0/);
    assert.match(
      storyboardCss,
      /\.studio-storyboard__track\s*\{[^}]*min-width:\s*0/
    );

    assert.match(globals, /--studio-gap:/);
    assert.doesNotMatch(globals, /\[data-studio-shell\]\s*\{/);
    assert.doesNotMatch(globals, /\.studio-workspace\s*\{/);
  });

  it("Phase 3C: UI does not import OpenAI client or renderer", () => {
    const uiRoot = path.join(root, "src/components/dashboard/content");
    function walk(dir: string, out: string[] = []): string[] {
      for (const name of readdirSync(dir)) {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) walk(full, out);
        else if (/\.(ts|tsx)$/.test(name) && !name.includes(".test.")) {
          out.push(full);
        }
      }
      return out;
    }
    for (const file of walk(uiRoot)) {
      const src = readFileSync(file, "utf8");
      assert.doesNotMatch(
        src,
        /@\/brain\/llm\/openai-client/,
        `${file} must not import openai-client`
      );
      assert.doesNotMatch(
        src,
        /ShortRenderInput|json2video|imagekit/i,
        `${file} must not import renderer bridge`
      );
      assert.doesNotMatch(
        src,
        /@\/brain\/render/,
        `${file} must not import shared renderer`
      );
    }
  });

  it("Phase 4A: dry-run render path is API → channel; UI stays presentation-only", () => {
    const hook = readStudioHookSurface();
    const api = readStudioProductionApiSurface();
    const sceneEditor = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/prompt-rail/scene-editor.tsx"
      ),
      "utf8"
    );
    const sceneAssetPanel = readSceneAssetPanelSurface();
    const route = readFileSync(
      path.join(
        root,
        "src/app/api/brain/content/production/render-scene-image/route.ts"
      ),
      "utf8"
    );
    const renderMedia = readFileSync(
      path.join(root, "src/brain/render/render-media.ts"),
      "utf8"
    );

    assert.match(hook, /validateImageRender/);
    assert.match(hook, /generateCompleteScene/);
    assert.match(hook, /importSceneStill/);
    assert.match(api, /render-scene-image/);
    assert.match(api, /import-scene-still/);
    assert.match(api, /renderSavedSceneImageRequest/);
    assert.match(api, /importSavedSceneStillRequest/);
    assert.match(sceneEditor, /SceneAssetPanel/);
    assert.match(sceneAssetPanel, /Generate Image/);
    assert.match(sceneAssetPanel, /Regenerate Image/);
    assert.match(sceneAssetPanel, /Upload image or clip/);
    assert.match(sceneAssetPanel, /Generate Complete Scene/);
    assert.match(sceneAssetPanel, /studio-generate-complete-scene/);
    assert.match(sceneAssetPanel, /studio-full-generate-stepper/);
    assert.doesNotMatch(
      sceneAssetPanel,
      /Only image asset scenes can be prepared in this phase/
    );
    assert.match(sceneAssetPanel, /Save this scene before generating its image/);
    assert.match(sceneAssetPanel, /dirty/);

    assert.match(route, /requireApiSession/);
    assert.match(route, /requireCompanyAccess/);
    assert.match(route, /renderYouTubeShortSavedSceneImage/);
    assert.doesNotMatch(route, /createLiveImageAdapter|createDryRunAdapter/);
    assert.doesNotMatch(route, /from ["']@\/brain\/render["']/);
    assert.doesNotMatch(route, /@google\/genai|@imagekit\/nodejs/);
    assert.doesNotMatch(route, /composeShortSceneEffectiveImagePrompt/);
    assert.doesNotMatch(route, /saveProductionBundle/);

    assert.doesNotMatch(renderMedia, /bundle-store|youtube-short/);
    assert.doesNotMatch(hook, /from ["']@\/brain\/render/);
    assert.doesNotMatch(api, /from ["']@\/brain\/render/);
    assert.doesNotMatch(hook, /@google\/genai|@imagekit\/nodejs/);
  });

  it("composed MP4 plays inside the vertical preview frame, not a full-width sibling", () => {
    const preview = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/preview/studio-preview-canvas.tsx"
      ),
      "utf8"
    );
    const previewFrameMedia = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/preview/preview-frame-media.tsx"
      ),
      "utf8"
    );
    const previewSurface = `${preview}\n${previewFrameMedia}`;
    const workspace = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/vision-shell/youtube-workspace.tsx"
      ),
      "utf8"
    );
    const storyboard = readFileSync(
      path.join(
        root,
        "src/components/dashboard/content/studio/storyboard.tsx"
      ),
      "utf8"
    );
    const cssEntry = readFileSync(
      path.join(root, "src/styles/content-studio.css"),
      "utf8"
    );
    const cssPreviewFrame = readFileSync(
      path.join(root, "src/styles/content-studio/preview-frame.css"),
      "utf8"
    );

    assert.match(previewSurface, /studio-preview-composed-video/);
    assert.match(previewSurface, /showingComposed/);
    assert.match(previewSurface, /object-contain/);
    assert.match(previewSurface, /data-media=/);
    assert.match(previewSurface, /useSyncedDraftAv|studio-preview-play-synced/);
    assert.match(previewSurface, /draftAvSynced/);
    // Must not recreate a full-width landscape player under the frame.
    assert.doesNotMatch(previewSurface, /studio-preview-composed-player/);
    assert.doesNotMatch(
      previewSurface,
      /className="w-full rounded-md bg-black"/
    );
    // Storyboard ownership stays on the workspace, once (import + JSX).
    assert.doesNotMatch(previewSurface, /StudioStoryboard|studio-storyboard/);
    assert.match(workspace, /<StudioStoryboard[\s\n]/);
    assert.equal(
      (workspace.match(/<StudioStoryboard[\s\n]/g) ?? []).length,
      1
    );
    assert.match(storyboard, /data-testid="studio-storyboard"/);
    assert.match(cssEntry, /@import "\.\/content-studio\/preview-frame\.css"/);
    assert.match(cssPreviewFrame, /\.studio-preview-frame--short/);
    assert.match(cssPreviewFrame, /aspect-ratio:\s*9\s*\/\s*16/);
  });
});

describe("platform registry (canonical Studio formats)", () => {
  it("marks YouTube active with Short and Video", () => {
    const yt = PLATFORM_REGISTRY.find((p) => p.id === "youtube");
    assert.ok(yt);
    assert.equal(yt!.status, "active");
    assert.deepEqual(
      listActiveFormatsForPlatform("youtube").map((f) => f.id),
      ["youtube_short", "youtube_video"]
    );
    assert.deepEqual(defaultFormatIdsForYoutube(), [
      "youtube_short",
      "youtube_video",
    ]);
  });
});

describe("buildExternalVideoPrompt", () => {
  it("includes strategy + task for ChatGPT paste", () => {
    const text = buildExternalVideoPrompt({
      atom: {
        schemaVersion: "content-atom/2",
        atomId: "atom_test",
        companyId: "co",
        buildStatus: "complete",
        approvalStatus: "locked",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        lineage: {
          masterTitle: "Test Topic",
          angle: "myth_vs_reality",
          directionId: "dir_1",
          topicGenerationId: "tg_1",
        },
        kernel: {
          audience_problem: "Too many ideas",
          core_tension: "Scatter vs focus",
          central_claim: {
            meaning: "One narrative wins",
            canonical_wording: "One narrative wins",
          },
          belief_shift: { from: "more ideas", to: "one spine" },
          payoff: "Clear month",
          intended_action: "Lock a direction",
          hook_strategy: { opening_intent: "Name the tension" },
          proof_plan: { allowed_claims: [], forbidden_claims: [] },
          brand_placement: { mode: "soft", notes: "" },
          research_needs: [],
        },
        evidence: { admitted: [], rejected: [] },
        craft: { version: 1, clauses: [] },
        limitations: [],
      } as never,
      pkg: null,
      imagePrompt: "Opening frame",
      voiceoverPrompt: "Calm VO",
      script: "Hook line",
    });
    assert.match(text, /FORMAT:/);
    assert.match(text, /STRATEGY \(Content Atom/);
    assert.match(text, /Test Topic/);
    assert.match(text, /Opening frame/);
    assert.match(text, /TASK/);
    assert.match(text, /ChatGPT|short-form|YouTube/i);
  });
});
