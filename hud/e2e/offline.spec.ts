/**
 * Court Phantom — Costume Contest polish pass, browser verification.
 *
 * Chromium against the PRODUCTION build served by `vite preview` on :4173.
 * Every test opens its own browser (clean profile). Tablet viewports:
 *   landscape 1180x820 and portrait 820x1180, touch enabled.
 * Screenshots are written to hud/screenshots/<viewport>/ for Axel.
 */
import { test, expect, chromium } from "@playwright/test";
import type { Page } from "@playwright/test";

const BASE = "http://localhost:4173";
const VIEWPORTS = [
  { name: "tablet-landscape", width: 1180, height: 820 },
  { name: "tablet-portrait", width: 820, height: 1180 },
] as const;
type VP = (typeof VIEWPORTS)[number];

// ── helpers ────────────────────────────────────────────────────────────────
async function open(vp: VP, opts: { reducedMotion?: "reduce" } = {}) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height }, hasTouch: true, ...opts,
  });
  const page = await ctx.newPage();
  await page.goto(BASE, { waitUntil: "networkidle" });
  await expect(page.getByTestId("court")).toBeVisible();
  return { browser, page, ctx };
}

const shot = (page: Page, vp: VP, name: string) =>
  page.screenshot({ path: `screenshots/${vp.name}/${name}.png` });

const cell = (page: Page, label: string) => page.locator(`[aria-label="${label}"]`);
const svgText = (page: Page, t: string) => page.locator("svg text", { hasText: t });
const stage = (page: Page) => page.getByTestId("court").getAttribute("data-rally-stage");

async function readIDB(page: Page) {
  const r: any = await page.evaluate(() => new Promise((resolve, reject) => {
    const req = indexedDB.open("court-phantom-db", 1);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const g = db.transaction("match", "readonly").objectStore("match").get("current");
      g.onsuccess = () => { db.close(); resolve(g.result ?? null); };
      g.onerror = () => reject(g.error);
    };
  }));
  return r && { revision: r.revision, count: r.substitutionCount, lineup: r.lineup, history: r.history };
}

async function swControlled(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((r) => navigator.serviceWorker.addEventListener("controllerchange", () => r(), { once: true }));
    }
  });
}

/** Samples the court every frame until the rally that is about to start has finished. Start it BEFORE the click. */
function startSampler(page: Page) {
  return page.evaluate(() => new Promise<any[]>((resolve) => {
    const out: any[] = [];
    const t0 = performance.now();
    let started = false;
    const num = (s: string | null | undefined) => (s == null ? null : parseFloat(s));
    const iv = setInterval(() => {
      const svg = document.querySelector("[data-testid=court]")!;
      const st = svg.getAttribute("data-rally-stage")!;
      if (st === "windup" || st === "flight" || st === "react") started = true;
      if (started) {
        const ball = document.querySelector("[data-testid=rally-ball]");
        out.push({
          t: performance.now() - t0, stage: st,
          bx: num(ball?.getAttribute("cx")), by: num(ball?.getAttribute("cy")),
          p: num(svg.getAttribute("data-flight-p")),
          save: !!document.querySelector("[data-testid=fx-save]"),
          impact: !!document.querySelector("[data-testid=fx-impact]"),
          sh: document.querySelector("[data-testid=score-home]")!.textContent,
          sa: document.querySelector("[data-testid=score-away]")!.textContent,
        });
      }
      if (started && st === "done") { clearInterval(iv); resolve(out); }
      if (performance.now() - t0 > 9000) { clearInterval(iv); resolve(out); }
    }, 16);
  }));
}

async function waitDone(page: Page) {
  await expect(page.getByTestId("court")).toHaveAttribute("data-rally-stage", "done", { timeout: 8000 });
  await expect(page.getByTestId("rally-card")).toBeVisible();
}

async function readResult(page: Page) {
  const court = page.getByTestId("court");
  return {
    line: await page.getByTestId("rally-line").innerText(),
    why: await page.getByTestId("rally-why").innerText(),
    point: await page.getByTestId("rally-point").innerText(),
    seed: await page.getByTestId("rally-seed").innerText(),
    finish: await court.getAttribute("data-finish"),
    verdict: await court.getAttribute("data-verdict"),
    landing: [await court.getAttribute("data-landing-x"), await court.getAttribute("data-landing-y")],
    label: await page.locator("[data-testid^=fx-] text").first().textContent(),
    home: await page.getByTestId("score-home").innerText(),
    away: await page.getByTestId("score-away").innerText(),
  };
}

const simulate = (page: Page) => page.getByRole("button", { name: "Simulate the serve" }).click();
const dlg = (page: Page) => page.getByRole("dialog");
const closeDlg = (page: Page) => dlg(page).getByRole("button", { name: "Close" }).click();
const guide = (page: Page) => page.getByTestId("guide").getAttribute("data-guide");

// ═══════════════════════════════════════════════════════════════════════════
// A. The full possession, with real animation, at both tablet sizes
// ═══════════════════════════════════════════════════════════════════════════
for (const vp of VIEWPORTS) {
  test(`[${vp.name}] aim -> choose -> simulate -> replay: animated ball, save finish, same-seed replay`, async () => {
    const { browser, page } = await open(vp);

    // 1. Aim
    expect(await guide(page)).toBe("aim");
    await expect(page.getByTestId("guide-prompt")).toContainText("Aim the serve, then see how your lineup handles it");
    await expect(page.locator('[data-step=aim]')).toHaveAttribute("aria-current", "step");
    await shot(page, vp, "01-aim");

    // no horizontal overflow, touch-sized controls
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    for (const name of [/Hold/, /Simulate the serve/, /Left-front gap/, /Left-back channel/, /Middle-back seam/]) {
      const box = await page.getByRole("button", { name }).first().boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }

    // taps stay readable under the angled court: every ghost cell is hit by its own tap, and is touch-sized
    const taps: any[] = await page.evaluate(() => Array.from(document.querySelectorAll("svg [role=button]")).map((g) => {
      const r = g.querySelector("rect")!.getBoundingClientRect();
      const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return { label: g.getAttribute("aria-label"), hit: el?.closest("[role=button]")?.getAttribute("aria-label") ?? null, w: r.width, h: r.height };
    }));
    expect(taps).toHaveLength(12);
    for (const t of taps) { expect(t.hit, `tap lands on ${t.label}`).toBe(t.label); expect(Math.min(t.w, t.h)).toBeGreaterThanOrEqual(44); }

    // both benches and both sub counts are on the court
    await expect(page.getByTestId("bench-home")).toContainText("Passer A");
    await expect(page.getByTestId("bench-home")).toContainText("Passer B");
    await expect(page.getByTestId("bench-away")).toContainText("Nakamura");
    await expect(page.getByTestId("subs-home")).toContainText("US 14/15");
    await expect(page.getByTestId("subs-home")).toContainText("1 sub left");
    await expect(page.getByTestId("subs-away")).toContainText("OPP 11/15");
    await expect(page.getByTestId("subs-away")).toContainText("4 subs left");

    // 2. Moving the target changes receiver, odds and the trail
    const callout = page.getByTestId("receiver-callout");
    const trail = () => page.getByTestId("serve-trail").getAttribute("d");
    await expect(callout).toContainText("Casey OUT");
    const t4 = await trail();
    await page.getByRole("button", { name: /Left-back channel/ }).click();
    await expect(callout).toContainText("Riley S5");
    await expect(page.getByTestId("court")).toHaveAttribute("data-to", "home-5");
    expect(await guide(page)).toBe("choose");
    const t5 = await trail();
    await page.getByRole("button", { name: /Middle-back seam/ }).click();
    await expect(callout).toContainText("Avery S6");
    await expect(page.getByTestId("court")).toHaveAttribute("data-to", "home-6");
    const t6 = await trail();
    expect(new Set([t4, t5, t6]).size).toBe(3);
    await page.getByRole("button", { name: /Left-front gap/ }).click();
    await expect(callout).toContainText("Casey OUT");

    // 3. Choose: preview Passer A. Blocked B keeps its reason. Nothing is saved.
    await cell(page, "Casey OUT, slot 4").tap();
    await expect(dlg(page)).toContainText("Passer B");
    await expect(dlg(page)).toContainText("Already played a different slot");
    await expect(dlg(page)).toContainText("Last sub of the set");
    await dlg(page).getByRole("button", { name: "Preview" }).first().tap();
    await expect(svgText(page, "ghost")).toBeVisible();
    await expect(callout).toContainText("Passer A takes the serve (after swap)");
    await expect(page.getByTestId("odds-strip")).toContainText("After swap");
    await expect(page.getByTestId("odds-strip")).toContainText("72%");
    await shot(page, vp, "02-choose-preview-swap");
    const idb0 = await readIDB(page);
    expect(idb0!.count).toBe(14);
    expect(idb0!.lineup["4"]).toBe("p_OUT");
    expect(idb0!.history).toHaveLength(14);
    await closeDlg(page);
    await expect(page.getByTestId("call-summary")).toContainText("swap preview (not saved)");

    // 4. Simulate: sample the animation frame by frame
    const sampling = startSampler(page);
    await simulate(page);
    expect(await guide(page)).toBe("simulate");
    await page.waitForFunction(() => document.querySelector("[data-testid=court]")?.getAttribute("data-rally-stage") === "flight");
    await page.waitForTimeout(380);
    await shot(page, vp, "03-simulate-ball-in-flight");
    await page.waitForFunction(() => document.querySelector("[data-testid=court]")?.getAttribute("data-rally-stage") === "react");
    await page.waitForTimeout(250);
    await shot(page, vp, "04-simulate-ghost-save");
    const samples = await sampling;
    await waitDone(page);
    await shot(page, vp, "05-result-point-and-why");

    const stages = samples.map((s) => s.stage);
    expect(stages[0]).toBe("windup");
    for (const s of ["windup", "flight", "react", "done"]) expect(stages).toContain(s);
    expect(stages.indexOf("flight")).toBeGreaterThan(stages.indexOf("windup"));
    expect(stages.indexOf("react")).toBeGreaterThan(stages.indexOf("flight"));
    const elapsed = samples[samples.length - 1].t - samples[0].t;
    expect(elapsed).toBeGreaterThan(2000);
    expect(elapsed).toBeLessThan(3600);

    // the ball starts at the real opposing server and ends on the receiver
    const court = page.getByTestId("court");
    const from = [parseFloat((await court.getAttribute("data-from-x"))!), parseFloat((await court.getAttribute("data-from-y"))!)];
    const land = [parseFloat((await court.getAttribute("data-landing-x"))!), parseFloat((await court.getAttribute("data-landing-y"))!)];
    expect(await court.getAttribute("data-from")).toBe("away-1");           // Rivera, the opposing server
    const first = samples.find((s) => s.bx !== null)!;
    expect(Math.hypot(first.bx - from[0], first.by - from[1])).toBeLessThan(20);
    const flight = samples.filter((s) => s.stage === "flight");
    expect(flight.length).toBeGreaterThan(20);                              // animated, not a jump
    for (let i = 1; i < flight.length; i++) expect(flight[i].p).toBeGreaterThanOrEqual(flight[i - 1].p);
    expect(new Set(flight.map((s) => `${Math.round(s.bx)},${Math.round(s.by)}`)).size).toBeGreaterThan(15);
    const lastFlight = flight[flight.length - 1];
    expect(lastFlight.p).toBeGreaterThan(0.9);
    expect(Math.hypot(lastFlight.bx - land[0], lastFlight.by - land[1])).toBeLessThan(45);
    // the first frame after the flight has the ball exactly on the landing spot
    const firstReact = samples.find((s) => s.stage === "react")!;
    expect(Math.hypot(firstReact.bx - land[0], firstReact.by - land[1])).toBeLessThan(12);
    expect(Math.hypot(land[0] - from[0], land[1] - from[1])).toBeGreaterThan(150);

    // the finish matches the actual verdict (swap A at slot 4 => we win => save, never impact)
    const react = samples.filter((s) => s.stage === "react");
    expect(react.length).toBeGreaterThan(10);
    expect(react.every((s) => s.save && !s.impact)).toBe(true);

    // 5. The point and why
    const r1 = await readResult(page);
    expect(r1.finish).toBe("save");
    expect(r1.verdict).toBe("home");
    expect(r1.label).toBe("PERFECT!");
    expect(r1.line).toBe("Clean pass from Passer A. Side-out for us.");
    expect(r1.why).toContain("Passer A delivered a perfect pass");
    expect(r1.point).toContain("Point to us");
    expect(r1.seed).toContain("cp1:slot4:withA");
    expect(`${r1.home}-${r1.away}`).toBe("13-11");
    expect(samples[0].sh + "-" + samples[0].sa).toBe("12-11");           // point not shown until the rally ends
    expect(await guide(page)).toBe("replay");
    expect((await readIDB(page))!).toEqual(idb0!);                           // simulate saved nothing

    // 6. Replay: identical, no sub spent, no second point
    const sampling2 = startSampler(page);
    await page.getByRole("button", { name: "Replay this serve with the same seed" }).click();
    const samples2 = await sampling2;
    await waitDone(page);
    const r2 = await readResult(page);
    expect(r2).toEqual(r1);
    expect(`${r2.home}-${r2.away}`).toBe("13-11");                           // still +1, not +2
    expect(samples2[0].sh + "-" + samples2[0].sa).toBe("12-11");           // replay starts from the base score
    expect((await readIDB(page))!).toEqual(idb0!);
    await expect(page.getByTestId("subs-home")).toContainText("US 14/15");
    const flight2 = samples2.filter((s) => s.stage === "flight");
    expect(flight2.map((s) => s.stage).length).toBeGreaterThan(20);
    await shot(page, vp, "06-replay-same-result");

    // 7. Change setup returns to Choose with the choices kept
    await page.getByRole("button", { name: "Change the setup" }).click();
    expect(await guide(page)).toBe("choose");
    await expect(page.getByTestId("call-summary")).toContainText("swap preview (not saved)");
    expect(await stage(page)).toBe("idle");

    await browser.close();
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// B. Hold + their counter must not reuse the swapped result
// ═══════════════════════════════════════════════════════════════════════════
test("[tablet-landscape] Hold + opponent counter is its own result, distinct from every other setup", async () => {
  const vp = VIEWPORTS[0];
  const { browser, page } = await open(vp);
  const changeSetup = () => page.getByRole("button", { name: "Change the setup" }).click();
  const run = async () => { await simulate(page); await waitDone(page); return readResult(page); };

  // a) Hold, no counter
  await page.getByRole("button", { name: /Hold/ }).click();
  const hold = await run();
  expect(hold.seed).toContain("cp1:slot4:base");
  expect(hold.finish).toBe("impact");
  expect(hold.label).toBe("IMPACT");
  expect(hold.line).toBe("Weak pass. Their server wins the point.");
  expect(`${hold.home}-${hold.away}`).toBe("12-12");
  await expect(page.getByTestId("fx-impact")).toBeVisible();
  await expect(page.getByTestId("fx-save")).toHaveCount(0);
  await shot(page, vp, "07-hold-impact");
  await changeSetup();

  // b) Hold + their counter (I did NOT swap)
  await cell(page, "Petrov, slot 4").tap();
  await expect(dlg(page)).toContainText("Nakamura");
  await expect(dlg(page)).toContainText("Blocked");
  await dlg(page).getByRole("button", { name: "Preview" }).first().tap();
  await closeDlg(page);
  await expect(page.getByTestId("call-summary")).toContainText("Hold");
  await expect(page.getByTestId("call-summary")).toContainText("counter preview (not spent)");
  const heldCounter = await run();
  expect(heldCounter.seed).toContain("cp1:slot4:heldCountered");
  expect(heldCounter.finish).toBe("impact");
  expect(heldCounter.verdict).toBe("away");
  expect(heldCounter.label).toBe("ACE");
  expect(heldCounter.line).toContain("Their counter finds the gap");
  expect(heldCounter.why).not.toContain("Passer A");                         // home swap not leaked in
  await shot(page, vp, "08-hold-plus-counter-ace");
  await changeSetup();

  // c) Swap + their counter
  await cell(page, "Casey OUT, slot 4").tap();
  await dlg(page).getByRole("button", { name: "Preview" }).first().tap();
  await closeDlg(page);
  const swapCounter = await run();
  expect(swapCounter.seed).toContain("cp1:slot4:countered");
  expect(swapCounter.line).toContain("Passer A is in, but their counter changes the angle");
  await changeSetup();

  // d) Swap only: drop their counter preview
  await cell(page, "Petrov, slot 4").tap();
  await dlg(page).getByRole("button", { name: "Clear preview" }).tap();
  await closeDlg(page);
  const swapOnly = await run();
  expect(swapOnly.seed).toContain("cp1:slot4:withA");
  expect(swapOnly.finish).toBe("save");
  expect(swapOnly.label).toBe("PERFECT!");
  await shot(page, vp, "09-swap-only-save");

  const all = [hold, heldCounter, swapCounter, swapOnly];
  expect(new Set(all.map((r) => r.line)).size).toBe(4);
  expect(new Set(all.map((r) => r.seed)).size).toBe(4);
  expect(heldCounter.line).not.toBe(swapCounter.line);
  expect(heldCounter.line).not.toBe(swapOnly.line);

  await browser.close();
});

// ═══════════════════════════════════════════════════════════════════════════
// C. Commit both subs, replay spends nothing, committed offline reload
// ═══════════════════════════════════════════════════════════════════════════
for (const vp of VIEWPORTS) {
  test(`[${vp.name}] commit my swap and their counter, replay spends nothing, offline reload keeps the committed match`, async () => {
    const { browser, page, ctx } = await open(vp);
    await swControlled(page);

    // my swap: one new saved record, 15 used, none left
    await cell(page, "Casey OUT, slot 4").tap();
    await dlg(page).getByRole("button", { name: "Confirm sub" }).click();
    await expect(page.getByTestId("subs-home")).toContainText("US 15/15");
    await expect(page.getByTestId("subs-home")).toContainText("no subs left");
    const mine = await readIDB(page);
    expect(mine!.count).toBe(15);
    expect(mine!.lineup["4"]).toBe("p_A");
    expect(mine!.history).toHaveLength(15);
    expect(mine!.history[14]).toMatchObject({ seq: 15, slot: 4, player_out: "p_OUT", player_in: "p_A" });
    await expect(svgText(page, "confirmed")).toBeVisible();

    // their counter: spends THEIR sub; my lineup, count and history do not move
    await cell(page, "Petrov, slot 4").tap();
    await dlg(page).getByRole("button", { name: "Commit counter-sub" }).click();
    await expect(page.getByTestId("subs-away")).toContainText("OPP 12/15");
    await expect(page.getByTestId("subs-home")).toContainText("US 15/15");
    expect(await readIDB(page)).toEqual(mine);
    await shot(page, vp, "10-both-subs-committed");

    // simulate + replay: identical, their sub restored, nothing of mine spent, one point only
    const sampling = startSampler(page);
    await simulate(page);
    await sampling;
    await waitDone(page);
    const r1 = await readResult(page);
    expect(r1.seed).toContain("cp1:slot4:countered");
    expect(r1.finish).toBe("impact");
    await page.getByRole("button", { name: "Replay this serve with the same seed" }).click();
    await waitDone(page);
    const r2 = await readResult(page);
    expect(r2).toEqual(r1);
    expect(`${r2.home}-${r2.away}`).toBe("12-12");
    await expect(page.getByTestId("subs-away")).toContainText("OPP 11/15");   // starting snapshot restored
    await expect(page.getByTestId("subs-home")).toContainText("US 15/15");
    expect(await readIDB(page)).toEqual(mine);

    // committed offline reload of the same / URL
    await page.waitForTimeout(400);
    await ctx.setOffline(true);
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Court Phantom").first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId("subs-home")).toContainText("US 15/15");
    await expect(page.getByTestId("subs-home")).toContainText("no subs left");
    await expect(svgText(page, "confirmed")).toBeVisible();
    await expect(page.getByTestId("bench-home")).toContainText("Passer B");
    await expect(page.getByTestId("bench-away")).toContainText("Nakamura");
    expect(await readIDB(page)).toEqual(mine);                              // A in slot 4, 15 used, exactly one new record
    await shot(page, vp, "11-offline-reload-committed");

    // and the simulator still plays offline
    await simulate(page);
    await waitDone(page);
    const off = await readResult(page);
    expect(off.seed).toContain("cp1:slot4:withA");
    expect(off.finish).toBe("save");
    await shot(page, vp, "12-offline-simulate");

    await browser.close();
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// D. Reduced motion: static equivalents, same verdicts, controls still work
// ═══════════════════════════════════════════════════════════════════════════
for (const vp of VIEWPORTS) {
  test(`[${vp.name}] reduced motion: no animation, same verdict and finish, usable controls`, async () => {
    const { browser, page } = await open(vp, { reducedMotion: "reduce" });
    await expect(page.getByText("reduced motion")).toBeVisible();
    await expect(page.locator("svg defs style")).toHaveCount(0);            // no keyframes injected
    await expect(page.locator("svg .ghost-bob")).toHaveCount(0);
    await expect(page.getByTestId("aim-reticle")).toBeVisible();            // static aim cue stays
    await expect(page.getByTestId("serve-trail")).toBeVisible();
    await expect(page.locator("svg ellipse[stroke='#ef4444']").first()).toBeVisible(); // receiver still marked
    await shot(page, vp, "13-reduced-motion-aim");

    await cell(page, "Casey OUT, slot 4").tap();
    await dlg(page).getByRole("button", { name: "Preview" }).first().tap();
    await expect(svgText(page, "ghost")).toBeVisible();
    await closeDlg(page);

    // result is immediate: no windup/flight/react frames
    const t0 = Date.now();
    await simulate(page);
    await expect(page.getByTestId("court")).toHaveAttribute("data-rally-stage", "done", { timeout: 1500 });
    expect(Date.now() - t0).toBeLessThan(1500);
    await expect(page.getByTestId("rally-card")).toBeVisible();
    await expect(page.getByTestId("rally-ball")).toBeVisible();             // static final ball
    await expect(page.getByTestId("fx-save")).toBeVisible();                // finish shown as a still
    const r1 = await readResult(page);
    expect(r1.seed).toContain("cp1:slot4:withA");
    expect(r1.label).toBe("PERFECT!");
    expect(r1.line).toBe("Clean pass from Passer A. Side-out for us.");
    expect(`${r1.home}-${r1.away}`).toBe("13-11");
    await shot(page, vp, "14-reduced-motion-save");

    // controls usable; replay identical
    const replay = page.getByRole("button", { name: "Replay this serve with the same seed" });
    expect((await replay.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(replay).toBeEnabled();
    await replay.click();
    await expect(page.getByTestId("court")).toHaveAttribute("data-rally-stage", "done");
    expect(await readResult(page)).toEqual(r1);

    // impact finish is also a still, and matches the verdict
    await page.getByRole("button", { name: "Change the setup" }).click();
    await page.getByRole("button", { name: /Hold/ }).click();
    await simulate(page);
    await expect(page.getByTestId("court")).toHaveAttribute("data-rally-stage", "done");
    await expect(page.getByTestId("fx-impact")).toBeVisible();
    await expect(page.getByTestId("fx-save")).toHaveCount(0);
    expect((await readResult(page)).line).toBe("Weak pass. Their server wins the point.");
    await shot(page, vp, "15-reduced-motion-impact");

    await browser.close();
  });
}

