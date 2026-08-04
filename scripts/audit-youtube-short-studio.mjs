/**
 * One-shot YouTube Short Manual Studio Playwright audit.
 *
 *   node scripts/audit-youtube-short-studio.mjs
 *
 * Env:
 *   MM_AUDIT_BASE_URL   default http://localhost:3000
 *   MM_AUDIT_ATOM_ID    default atom_909d95f74709
 *   MM_AUDIT_COMPOSE    set to "1" to click Regenerate Scene MP4 when Outdated/Missing-but-eligible
 *   MM_AUDIT_ASSEMBLE   set to "1" to click Assemble when all Ready
 *
 * Writes:
 *   project-knowledge/audits/youtube-short-ost/evidence/*
 *   project-knowledge/audits/youtube-short-ost/evidence/audit-summary.json
 */

import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const BASE = (process.env.MM_AUDIT_BASE_URL || "http://localhost:3000").replace(
  /\/$/,
  ""
);
const ATOM = process.env.MM_AUDIT_ATOM_ID || "atom_909d95f74709";
const COMPOSE_IF_NEEDED = process.env.MM_AUDIT_COMPOSE === "1";
const ROOT = process.cwd();
const EVIDENCE = path.join(
  ROOT,
  "project-knowledge/audits/youtube-short-ost/evidence"
);

/** @type {{ id: string; status: "Pass"|"Fail"|"Blocked"|"Partial"|"Skip"; detail: string }[]} */
const checks = [];

function record(id, status, detail) {
  const i = checks.findIndex((c) => c.id === id);
  const row = { id, status, detail };
  if (i >= 0) checks[i] = row;
  else checks.push(row);
  const mark =
    status === "Pass"
      ? "PASS"
      : status === "Fail"
        ? "FAIL"
        : status === "Blocked"
          ? "BLOCK"
          : status === "Partial"
            ? "PART"
            : "SKIP";
  console.log(`[${mark}] ${id}: ${detail}`);
}

async function fetchBundleJson() {
  const res = await fetch(
    `${BASE}/api/brain/content/production?atomId=${encodeURIComponent(ATOM)}`
  );
  if (!res.ok) return { ok: false, status: res.status };
  const json = await res.json();
  const packages = json?.bundle?.packages || [];
  const short =
    packages.find((p) => p.formatId === "youtube_short") || packages[0];
  const scenes = short?.scenes || [];
  const s0 = scenes[0];
  return {
    ok: true,
    status: res.status,
    sceneCount: scenes.length,
    s0: s0
      ? {
          id: s0.id,
          visualLen: (s0.visualPrompt || "").length,
          narrLen: (s0.narration || "").length,
          ostLen: (s0.onScreenText || "").length,
          composedStatus: s0.composedVideo?.status || null,
          composedUrl: Boolean(s0.composedVideo?.assetUrl),
          ostLayoutVersion: s0.composedVideo?.ostLayoutVersion ?? null,
        }
      : null,
  };
}

async function waitForStudioHydrated(page) {
  await page.getByTestId("studio-scene-editor").waitFor({ timeout: 30_000 });
  await page
    .getByTestId("studio-scene-readiness-checklist")
    .waitFor({ timeout: 30_000 });
  // Prefer hydrated prompts; accept checklist-only empty slate after timeout.
  await page
    .waitForFunction(
      () => {
        const ta = document.querySelector(
          '[data-testid="studio-scene-editor"] textarea'
        );
        const body = document.body?.innerText || "";
        const m = body.match(/Visual Prompt[^\n]*?(\d+)\s*\/\s*8,?000/i);
        if (m && Number(m[1]) > 0) return true;
        if (ta && ta.value && ta.value.trim().length > 20) return true;
        return false;
      },
      null,
      { timeout: 12_000 }
    )
    .catch(() => {});
}

async function readChecklist(page) {
  const list = page.getByTestId("studio-scene-readiness-checklist");
  const items = list.locator("li[data-status]");
  const n = await items.count();
  /** @type {Record<string, string>} */
  const statuses = {};
  for (let i = 0; i < n; i++) {
    const li = items.nth(i);
    const status = (await li.getAttribute("data-status")) || "unknown";
    const text = ((await li.innerText()) || "").replace(/\s+/g, " ").trim();
    if (/Prompt complete/i.test(text)) statuses.prompt = status;
    else if (/Still image/i.test(text)) statuses.still = status;
    else if (/^Voice current|Voice current/i.test(text)) statuses.voice = status;
    else if (/Motion current/i.test(text)) statuses.motion = status;
    else if (/Composed MP4/i.test(text)) statuses.composed = status;
  }
  const flag = page.getByTestId("studio-scene-ready-flag");
  const flagText = ((await flag.innerText().catch(() => "")) || "").trim();
  return { statuses, flagText };
}

async function main() {
  mkdirSync(EVIDENCE, { recursive: true });

  const pageErrors = [];
  const failedXhr = [];

  const apiBundle = await fetchBundleJson();
  record(
    "api.production-bundle",
    apiBundle.ok ? "Pass" : "Fail",
    apiBundle.ok
      ? `scenes=${apiBundle.sceneCount} s0.visual=${apiBundle.s0?.visualLen} narr=${apiBundle.s0?.narrLen} ost=${apiBundle.s0?.ostLen} composed=${apiBundle.s0?.composedStatus} ostVer=${apiBundle.s0?.ostLayoutVersion}`
      : `HTTP ${apiBundle.status}`
  );

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1100 },
  });
  const page = await context.newPage();

  page.on("pageerror", (err) => {
    pageErrors.push(String(err?.message || err));
  });
  page.on("response", (res) => {
    const url = res.url();
    if (res.status() >= 500 && /\/api\/brain\/content\//.test(url)) {
      failedXhr.push(`${res.status()} ${url}`);
    }
  });

  const url = `${BASE}/content?atomId=${encodeURIComponent(ATOM)}`;
  console.log(`Navigating ${url}`);
  const nav = await page.goto(url, {
    waitUntil: "networkidle",
    timeout: 90_000,
  });
  record(
    "page.load",
    nav && nav.ok() ? "Pass" : "Fail",
    `HTTP ${nav?.status() ?? "none"}`
  );

  try {
    await waitForStudioHydrated(page);
  } catch (e) {
    record("studio.hydrate", "Fail", String(e?.message || e));
  }

  const sceneEditor = page.getByTestId("studio-scene-editor");
  const hasEditor = (await sceneEditor.count()) > 0;
  record(
    "studio.scene-editor",
    hasEditor ? "Pass" : "Fail",
    hasEditor ? "studio-scene-editor present" : "empty Studio / missing editor"
  );

  if (!hasEditor) {
    await page.screenshot({
      path: path.join(EVIDENCE, "01-empty-or-missing.png"),
      fullPage: true,
    });
    await finish(browser);
    return;
  }

  // Manual mode
  const manual = page.getByTestId("studio-prompt-mode-manual");
  if ((await manual.count()) === 0) {
    record("studio.manual", "Fail", "studio-prompt-mode-manual missing");
  } else {
    const pressed = await manual.getAttribute("aria-pressed");
    if (pressed !== "true") {
      await manual.click();
      await page.waitForTimeout(500);
    }
    // If prompts still empty but API has content, try Start from generated
    const bodyEarly = await page.locator("body").innerText();
    const visualZero = /Visual Prompt[^\n]*?\b0\s*\/\s*8,?000/i.test(bodyEarly);
    if (
      visualZero &&
      apiBundle.ok &&
      (apiBundle.s0?.visualLen || 0) > 20 &&
      (await page.getByTestId("studio-start-from-generated").count()) > 0
    ) {
      await page.getByTestId("studio-start-from-generated").click();
      await page.waitForTimeout(1200);
      record(
        "studio.start-from-generated",
        "Partial",
        "UI slate empty while API had prompts — clicked Start from generated"
      );
    }
    const after = await manual.getAttribute("aria-pressed");
    record(
      "studio.manual",
      after === "true" ? "Pass" : "Fail",
      `aria-pressed=${after}`
    );
  }

  await page.screenshot({
    path: path.join(EVIDENCE, "01-studio-loaded.png"),
    fullPage: true,
  });

  const shortTab = page.getByRole("tab", { name: /Short\s*9:16/i });
  if ((await shortTab.count()) > 0) {
    const selected = await shortTab.getAttribute("aria-selected");
    if (selected !== "true") {
      await shortTab.click();
      await page.waitForTimeout(500);
    }
    const sel2 = await shortTab.getAttribute("aria-selected");
    record(
      "studio.short-format",
      sel2 === "true" ? "Pass" : "Fail",
      `aria-selected=${sel2}`
    );
  } else {
    record("studio.short-format", "Partial", "Short 9:16 tab not found by role");
  }

  const checklist = await readChecklist(page);
  const hasChecklist = Object.keys(checklist.statuses).length >= 3;
  record(
    "studio.readiness-list",
    hasChecklist ? "Pass" : "Fail",
    JSON.stringify(checklist)
  );

  const bodyText = await page.locator("body").innerText();
  const visualMatch = bodyText.match(/Visual Prompt[^\n]*?(\d+)\s*\/\s*8,?000/i);
  const visualCount = visualMatch ? Number(visualMatch[1]) : 0;
  const taVal = await page
    .locator('[data-testid="studio-scene-editor"] textarea')
    .first()
    .inputValue()
    .catch(() => "");
  const taLen = (taVal || "").trim().length;
  if (visualCount > 20 || taLen > 20 || checklist.statuses.prompt === "ready") {
    record(
      "studio.prompts-hydrated",
      "Pass",
      `promptStatus=${checklist.statuses.prompt} counter=${visualCount} textareaLen=${taLen} apiVisual=${apiBundle.s0?.visualLen ?? "n/a"}`
    );
  } else if (apiBundle.ok && (apiBundle.s0?.visualLen || 0) > 20) {
    record(
      "studio.prompts-hydrated",
      "Fail",
      `UI visual=${visualCount} textareaLen=${taLen} but API s0.visualLen=${apiBundle.s0.visualLen} (client/durable desync)`
    );
  } else {
    record(
      "studio.prompts-hydrated",
      "Blocked",
      `Empty Manual slate (UI visual=${visualCount}, API visual=${apiBundle.s0?.visualLen ?? "n/a"})`
    );
  }

  const composedStatus = checklist.statuses.composed;
  const composeBtn = page.getByTestId("studio-compose-scene-mp4");
  const canCompose = (await composeBtn.count()) > 0;

  if (composedStatus === "ready") {
    record("studio.compose", "Pass", "Composed MP4 already Ready");
  } else if (
    COMPOSE_IF_NEEDED &&
    canCompose &&
    checklist.statuses.still === "ready" &&
    checklist.statuses.voice === "ready"
  ) {
    record(
      "studio.compose",
      "Partial",
      `composed=${composedStatus} — clicking compose`
    );
    await composeBtn.scrollIntoViewIfNeeded();
    await composeBtn.click();
    try {
      await page.waitForFunction(
        () => {
          const li = [
            ...document.querySelectorAll(
              '[data-testid="studio-scene-readiness-checklist"] li[data-status]'
            ),
          ].find((el) => /Composed MP4/i.test(el.textContent || ""));
          return li?.getAttribute("data-status") === "ready";
        },
        null,
        { timeout: 240_000 }
      );
      record("studio.compose", "Pass", "Composed MP4 Ready after compose click");
    } catch {
      record(
        "studio.compose",
        "Fail",
        "Timed out waiting for Composed MP4 Ready"
      );
    }
  } else if (composedStatus === "outdated" && !COMPOSE_IF_NEEDED) {
    record(
      "studio.compose",
      "Blocked",
      "Composed Outdated — set MM_AUDIT_COMPOSE=1 to recompose"
    );
  } else if (!canCompose) {
    record(
      "studio.compose",
      "Blocked",
      `Compose control unavailable (composed=${composedStatus}; still=${checklist.statuses.still}; voice=${checklist.statuses.voice})`
    );
  } else {
    record(
      "studio.compose",
      "Blocked",
      `Not eligible to compose yet (composed=${composedStatus}; still=${checklist.statuses.still}; voice=${checklist.statuses.voice}). Set MM_AUDIT_COMPOSE=1 when still+voice Ready.`
    );
  }

  // Refresh checklist after possible compose
  const checklist2 = await readChecklist(page);

  const video = page.getByTestId("studio-preview-composed-video");
  if ((await video.count()) > 0) {
    const meta = await video.evaluate(async (el) => {
      /** @type {HTMLVideoElement} */
      const v = el;
      if (v.readyState < 2) {
        await new Promise((r) =>
          v.addEventListener("loadeddata", r, { once: true })
        );
      }
      return {
        w: v.videoWidth,
        h: v.videoHeight,
        d: v.duration,
        src: (v.currentSrc || v.src || "").slice(0, 160),
      };
    });
    const dimOk = meta.w === 1080 && meta.h === 1920;
    record(
      "studio.composed-video",
      dimOk ? "Pass" : "Fail",
      `${meta.w}x${meta.h} dur=${meta.d?.toFixed?.(2)} src=${meta.src}`
    );

    for (const t of [0.7, 4.5]) {
      await video.evaluate(async (el, at) => {
        /** @type {HTMLVideoElement} */
        const v = el;
        v.pause();
        v.currentTime = at;
        await new Promise((r) =>
          v.addEventListener("seeked", r, { once: true })
        );
      }, t);
      await page.waitForTimeout(300);
      await page.screenshot({
        path: path.join(
          EVIDENCE,
          `02-composed-t${String(t).replace(".", "_")}.png`
        ),
      });
    }
    record(
      "studio.composed-seeks",
      "Pass",
      "Screenshots at 0.7s and 4.5s written"
    );
  } else {
    record(
      "studio.composed-video",
      checklist2.statuses.composed === "ready" ? "Fail" : "Blocked",
      `no studio-preview-composed-video (composed=${checklist2.statuses.composed})`
    );
  }

  const openLink = page.getByTestId("studio-compose-open");
  if ((await openLink.count()) > 0) {
    const href = (await openLink.getAttribute("href")) || "";
    const ok = /^https:\/\//i.test(href) && /\.mp4/i.test(href);
    record(
      "studio.compose-download",
      ok ? "Pass" : "Fail",
      href.slice(0, 160) || "(empty href)"
    );
  } else {
    record(
      "studio.compose-download",
      "Blocked",
      "studio-compose-open missing"
    );
  }

  const notReady = page.getByTestId("studio-export-not-ready");
  const assemble = page.getByTestId("studio-assemble-final-short");
  const downloadFinal = page.getByTestId("studio-download-final-short");
  const hasNotReady = (await notReady.count()) > 0;
  const hasAssemble = (await assemble.count()) > 0;

  if (hasNotReady) {
    const label = (await notReady.innerText()).trim();
    const disabled = await notReady.isDisabled();
    record(
      "studio.assemble-gate",
      disabled ? "Blocked" : "Fail",
      `Export not ready: "${label}" disabled=${disabled}`
    );
  } else if (hasAssemble) {
    record(
      "studio.assemble-gate",
      "Pass",
      "All scenes Ready — Assemble control present"
    );
    if (process.env.MM_AUDIT_ASSEMBLE === "1") {
      await assemble.click();
      try {
        await page
          .getByTestId("studio-download-final-short")
          .waitFor({ timeout: 300_000 });
        record("studio.assemble", "Pass", "Download Final Short appeared");
      } catch {
        record("studio.assemble", "Fail", "Assemble did not yield download");
      }
    } else {
      record(
        "studio.assemble",
        "Skip",
        "Assemble available — set MM_AUDIT_ASSEMBLE=1 to click"
      );
    }
  } else {
    record(
      "studio.assemble-gate",
      "Fail",
      "Neither not-ready nor assemble control found"
    );
  }

  if ((await downloadFinal.count()) > 0) {
    record("studio.download-final", "Pass", "studio-download-final-short present");
  } else {
    record(
      "studio.download-final",
      "Blocked",
      "Final Short download not available"
    );
  }

  const pasteBtn = page.getByTestId("studio-paste-prompt");
  if ((await pasteBtn.count()) > 0) {
    await pasteBtn.click();
    const sheet = page.getByTestId("studio-paste-prompt-sheet");
    try {
      await sheet.waitFor({ state: "visible", timeout: 5000 });
      await page.getByTestId("studio-paste-prompt-cancel").click();
      await sheet.waitFor({ state: "hidden", timeout: 5000 }).catch(() => {});
      record("studio.paste-sheet", "Pass", "Open + cancel without crash");
    } catch (e) {
      record("studio.paste-sheet", "Fail", String(e?.message || e));
    }
  } else {
    record("studio.paste-sheet", "Fail", "studio-paste-prompt missing");
  }

  await page.screenshot({
    path: path.join(EVIDENCE, "03-final-state.png"),
    fullPage: true,
  });

  if (failedXhr.length) {
    record("api.critical-5xx", "Fail", failedXhr.slice(0, 5).join(" | "));
  } else {
    record("api.critical-5xx", "Pass", "No /api/brain/content/* 5xx observed");
  }

  if (pageErrors.length) {
    record("page.errors", "Partial", pageErrors.slice(0, 3).join(" | "));
  } else {
    record("page.errors", "Pass", "No uncaught pageerrors");
  }

  await finish(browser);
}

async function finish(browser) {
  const summary = {
    generatedAt: new Date().toISOString(),
    baseUrl: BASE,
    atomId: ATOM,
    composeIfNeeded: COMPOSE_IF_NEEDED,
    checks,
    counts: {
      Pass: checks.filter((c) => c.status === "Pass").length,
      Fail: checks.filter((c) => c.status === "Fail").length,
      Blocked: checks.filter((c) => c.status === "Blocked").length,
      Partial: checks.filter((c) => c.status === "Partial").length,
      Skip: checks.filter((c) => c.status === "Skip").length,
    },
  };
  const out = path.join(EVIDENCE, "audit-summary.json");
  writeFileSync(out, JSON.stringify(summary, null, 2), "utf8");
  console.log(`\nWrote ${out}`);
  console.log("Counts:", summary.counts);
  await browser.close();
  process.exitCode = summary.counts.Fail > 0 ? 2 : 0;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
