/**
 * Court Phantom — browser verification for the first-time-tester pass.
 * Chromium against the PRODUCTION build (`vite preview`, :4173), clean profile per test, 100% zoom.
 * Viewports: tablet landscape 1180x820, tablet portrait 820x1180 (touch), and a 1080p capture 1920x1080.
 * Screenshots: hud/screenshots/<viewport>/. Video of the tester flow: hud/screenshots/video/.
 */
import { test, expect, chromium } from "@playwright/test";
import type { Page, BrowserContext } from "@playwright/test";
import fs from "node:fs";

const BASE = "http://localhost:4173";
const VIEWPORTS = [
  { name: "tablet-landscape", width: 1180, height: 820, touch: true },
  { name: "tablet-portrait", width: 820, height: 1180, touch: true },
  { name: "desktop-1080p", width: 1920, height: 1080, touch: false },
] as const;
type VP = (typeof VIEWPORTS)[number];
const TABLETS = VIEWPORTS.slice(0, 2);

async function open(vp: VP, opts: { reducedMotion?: "reduce"; video?: boolean } = {}) {
  const browser = await chromium.launch();
  const ctx: BrowserContext = await browser.newContext({
    viewport: { width: vp.width, height: vp.height }, hasTouch: vp.touch, deviceScaleFactor: 1,
    ...(opts.reducedMotion ? { reducedMotion: opts.reducedMotion } : {}),
    ...(opts.video ? { recordVideo: { dir: `screenshots/video/${vp.name}`, size: { width: vp.width, height: vp.height } } } : {}),
  });
  const page = await ctx.newPage();
  await page.goto(BASE, { waitUntil: "networkidle" });
  await expect(page.getByTestId("court")).toBeVisible();
  return { browser, page, ctx };
}
const shot = (page: Page, vp: VP, name: string) => page.screenshot({ path: `screenshots/${vp.name}/${name}.png` });
const instruction = (page: Page) => page.getByTestId("instruction");
const zoneBtn = (page: Page, n: number) => page.locator(`[data-zone=slot${n}]`).first();
const cell = (page: Page, label: string) => page.locator(`[aria-label="${label}"]`);
const sheet = (page: Page) => page.getByRole("dialog");
const tap = async (page: Page, vp: VP, loc: ReturnType<Page["locator"]>) => (vp.touch ? loc.tap() : loc.click());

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
    if (!navigator.serviceWorker.controller) await new Promise<void>((r) => navigator.serviceWorker.addEventListener("controllerchange", () => r(), { once: true }));
  });
}
async function waitDone(page: Page) {
  await expect(page.getByTestId("court")).toHaveAttribute("data-rally-stage", "done", { timeout: 15000 });
  await expect(page.getByTestId("rally-card")).toBeVisible();
}
async function result(page: Page) {
  const court = page.getByTestId("court");
  return {
    line: await page.getByTestId("rally-line").innerText(),
    point: await page.getByTestId("rally-point").innerText(),
    chips: await page.getByTestId("rally-chips").innerText(),
    seed: await page.getByTestId("rally-seed").innerText(),
    verdict: await court.getAttribute("data-verdict"), finish: await court.getAttribute("data-finish"),
    home: await page.getByTestId("score-home").innerText(), away: await page.getByTestId("score-away").innerText(),
  };
}

/** Text readability, measured at the rendered size. */
async function readability(page: Page) {
  return page.evaluate(() => {
    const svg = document.querySelector("[data-testid=court]") as SVGSVGElement;
    const scale = svg.getBoundingClientRect().width / +svg.getAttribute("data-view-w")!;
    const names = [...document.querySelectorAll("[data-testid=player-name]")].map((t) => ({ text: t.textContent, px: +t.getAttribute("font-size")! * scale }));
    const px = (sel: string) => [...document.querySelectorAll(sel)].map((e) => parseFloat(getComputedStyle(e).fontSize));
    // any text inside an element that carries a filter, or a 3D transform on the court, would blur
    const blurredText = [...document.querySelectorAll("svg text")].filter((t) => {
      for (let e: Element | null = t; e && e !== svg; e = e.parentElement) if (e.getAttribute("filter") || getComputedStyle(e).filter !== "none") return true;
      return false;
    }).length;
    let any3d = false;
    for (let e: Element | null = svg; e; e = e.parentElement) { const tf = getComputedStyle(e).transform; if (tf !== "none" && tf.startsWith("matrix3d")) any3d = true; }
    const sb = document.querySelector("[data-testid=scoreboard]")!;
    const sbs = getComputedStyle(sb);
    return {
      scale, names, minName: Math.min(...names.map((n) => n.px)),
      instruction: px("[data-testid=instruction]")[0],
      buttons: Math.min(...px("button")), zoneText: Math.min(...[...document.querySelectorAll("[data-zone] *")].map((e) => parseFloat(getComputedStyle(e).fontSize))),
      blurredText, any3d, svgTransform: getComputedStyle(svg).transform,
      scoreboardBorder: `${sbs.borderTopWidth} ${sbs.borderTopStyle}`,
      gap: svg.getBoundingClientRect().top - sb.getBoundingClientRect().bottom,
      interiorLines: [...svg.querySelectorAll("line")].filter((l) => +l.getAttribute("y1")! !== +l.getAttribute("y2")! && l.closest("[data-testid^=fx]") === null).length,
      // no words on the court during a rally, and the impact effect clears every ghost, name and note
      courtWords: [...svg.querySelectorAll("[data-testid^=fx] text")].length,
      labelOverNames: (() => {
        const fx = svg.querySelector("[data-testid^=fx]")?.getBoundingClientRect();
        if (!fx) return 0;
        const hits = (r: DOMRect) => r.left < fx.right && r.right > fx.left && r.top < fx.bottom && r.bottom > fx.top;
        return [...svg.querySelectorAll("[data-testid=player-name], [data-testid=player-note], [data-testid=ghost]")]
          .filter((n) => hits(n.getBoundingClientRect())).length;
      })(),
      // a nameplate would be a filled box at least as wide as a name; the ghost's own 30-wide headband is not one
      nameplates: [...svg.querySelectorAll("[role=button] rect")].filter((r) => (r.getAttribute("fill") ?? "") !== "transparent" && +(r.getAttribute("width") ?? 0) >= 40).length,
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
}

// ═══ A. Readable at 100% zoom, both orientations and a 1080p capture; clean court; bordered scoreboard ═══
for (const vp of VIEWPORTS) {
  test(`[${vp.name}] readability at 100% zoom, clean court, scoreboard`, async () => {
    const { browser, page } = await open(vp);
    expect(await page.evaluate(() => window.devicePixelRatio)).toBe(1);
    for (const stage of ["start", "zone"] as const) {
      if (stage === "zone") await zoneBtn(page, 4).click();
      const r = await readability(page);
      expect(r.instruction, "instruction px").toBeGreaterThanOrEqual(16);
      expect(r.minName, `smallest player name ${JSON.stringify(r.names.sort((a, b) => a.px - b.px)[0])}`).toBeGreaterThanOrEqual(14);
      expect(r.buttons, "smallest button text").toBeGreaterThanOrEqual(14);
      expect(r.blurredText, "text under a filter").toBe(0);
      expect(r.any3d).toBe(false);
      expect(r.svgTransform).toBe("none");
      expect(r.scoreboardBorder).toBe("2px solid");
      expect(r.gap).toBeGreaterThanOrEqual(0);
      expect(r.gap, "court sits right under the scoreboard").toBeLessThanOrEqual(12);
      expect(r.interiorLines, "no interior grid dividers").toBe(0);
      expect(r.nameplates, "no boxed nameplates").toBe(0);
      expect(r.overflowX).toBeLessThanOrEqual(0);
      if (stage === "zone") expect(r.zoneText).toBeGreaterThanOrEqual(13);
    }
    // the next action is on screen without scrolling (portrait included)
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.reload({ waitUntil: "networkidle" });
    await zoneBtn(page, 4).click();
    await page.evaluate(() => window.scrollTo(0, 0));
    const run = await page.getByTestId("run-rally").boundingBox();
    expect(run!.y + run!.height, "Run rally visible without scrolling").toBeLessThanOrEqual(vp.height);
    await shot(page, vp, "01-readability-zone-selected");
    await browser.close();
  });
}

// ═══ B. The first-time tester flow (also recorded as the video) ═══
for (const vp of VIEWPORTS) {
  test(`[${vp.name}] first-time tester: pick a zone, run, replay with a legal sub, see what confirming costs`, async () => {
    const { browser, page, ctx } = await open(vp);
    const pause = () => Promise.resolve();

    // 1. one instruction, beside the action
    await expect(instruction(page)).toHaveText("Choose where the serve will land.");
    await expect(page.getByTestId("run-rally")).toHaveCount(0);
    const zones = page.locator("[data-zone]");
    await expect(zones).toHaveCount(6);
    for (let n = 1; n <= 6; n++) await expect(zoneBtn(page, n)).toHaveAttribute("aria-label", new RegExp(`^Zone ${n}, .+ receives\\. Home chance \\d+%, estimated\\.$`));
    await expect(page.locator("[data-zone][aria-pressed=true]")).toHaveCount(0);
    await shot(page, vp, "02-start-choose-zone");
    await pause();

    // 2. pick zone 4: clear selected state, Run rally primary, Preview a sub beside it
    await tap(page, vp, zoneBtn(page, 4));
    await expect(zoneBtn(page, 4)).toHaveAttribute("aria-pressed", "true");
    await expect(zoneBtn(page, 4)).toContainText("✓ Selected");
    await expect(page.locator("[data-zone][aria-pressed=true]")).toHaveCount(1);
    await expect(instruction(page)).toHaveText("Run the rally, or preview a sub first.");
    await expect(page.getByTestId("run-rally")).toHaveText("Run rally");
    await expect(page.getByTestId("preview-a-sub")).toHaveText("Preview a sub");
    const bar = page.getByTestId("action-bar");
    await expect(bar.getByTestId("run-rally")).toBeVisible();
    await expect(bar.getByTestId("preview-a-sub")).toBeVisible();
    await expect(cell(page, "Casey OUT, slot 4")).toHaveAttribute("data-mark", "target");
    await expect(page.getByTestId("court")).toHaveAttribute("data-to", "home-4");
    const before = await readIDB(page);
    await shot(page, vp, "03-zone-selected");
    await pause();

    // 3. run the rally: Hold loses this serve
    await tap(page, vp, page.getByTestId("run-rally"));
    await expect(instruction(page)).toHaveText("Watch the serve.");
    await waitDone(page);
    const hold = await result(page);
    expect((await readability(page)).labelOverNames, "impact covers a ghost or name").toBe(0);
    expect(hold.verdict).toBe("away");
    expect(hold.point).toContain("Point to Midnight Mob");
    await expect(page.getByTestId("rally-label")).toBeVisible();
    expect(`${hold.home}-${hold.away}`).toBe("12-12");
    await expect(page.getByTestId("rally-card")).toContainText("Home holds");
    await expect(instruction(page)).toHaveText("Same serve, same dice: see what a sub would change.");
    await expect(page.getByTestId("replay-with-sub")).toHaveText("Replay with a sub");
    await shot(page, vp, "04-first-result-hold");
    await pause();

    // 4. replay with a sub: same target, the relevant bench opens on the best fit
    await tap(page, vp, page.getByTestId("replay-with-sub"));
    await expect(sheet(page)).toBeVisible();
    await expect(page.getByTestId("court")).toHaveAttribute("data-to", "home-4");
    const a = sheet(page).getByTestId("subcard-p_A");
    await expect(a).toHaveAttribute("data-focus", "true");
    await expect(a).toContainText("Best fit for this serve");
    await expect(a.getByTestId("subcard-next")).toContainText("Steadier passing on tricky serves in zone 4");
    await expect(a.getByTestId("subcard-giveup")).toContainText("Uses the last sub of the set");
    await expect(sheet(page).getByTestId("subcard-p_B")).toContainText("Can't replace Casey OUT in slot 4");
    await shot(page, vp, "05-replay-with-sub-bench");
    await pause();

    // 5. preview: labelled, distinct buttons, cost shown before committing, nothing saved
    await tap(page, vp, a.getByTestId("preview-sub"));
    await expect(a.getByTestId("preview-badge")).toHaveText("Preview · no sub used");
    await expect(a.getByTestId("run-preview")).toHaveText("Run preview rally");
    await expect(a.getByTestId("confirm-sub")).toHaveText("Confirm substitution");
    await expect(a.getByTestId("confirm-cost")).toHaveText("Uses your last sub.");
    await expect(cell(page, "Passer A, slot 4")).toContainText("Preview · no sub used");
    expect(await readIDB(page)).toEqual(before);
    await shot(page, vp, "06-preview-no-sub-used");
    await pause();

    // 6. run the preview rally: same serve, same dice, A wins it; still no sub used
    await tap(page, vp, a.getByTestId("run-preview"));
    await waitDone(page);
    const withA = await result(page);
    expect((await readability(page)).labelOverNames, "impact covers a ghost or name").toBe(0);
    expect(withA.verdict).toBe("home");
    expect(withA.point).toContain("Point to Home");
    await expect(page.getByTestId("rally-label")).toHaveText("BLOCK");
    await expect(page.getByTestId("rally-line")).toContainText("Home blocks the counterattack.");
    expect(`${withA.home}-${withA.away}`).toBe("13-11");
    expect(await page.getByTestId("court").getAttribute("data-seed")).toBe("cp2:away:slot4:6");   // same serve, same dice
    expect(withA.seed).toContain("cp2:away:slot4:6");
    expect(hold.seed).toContain("cp2:away:slot4:6");
    await expect(page.getByTestId("rally-card")).toContainText("Home with Passer A · preview, no sub used");
    const cmp = page.getByTestId("compare");
    await expect(cmp).toContainText("Same serve, same dice");
    await expect(cmp.locator("[data-won=false]", { hasText: "Home holds" })).toHaveCount(1);
    await expect(cmp.locator("[data-active=true][data-won=true]", { hasText: "Home with Passer A" })).toHaveCount(1);
    await expect(instruction(page)).toHaveText("Compare the two results below. Confirming makes the sub real.");
    await expect(bar.getByTestId("confirm-cost")).toHaveText("Uses your last sub.");
    expect(await readIDB(page)).toEqual(before);
    await shot(page, vp, "07-compare-hold-vs-sub");
    await pause();

    // 7. confirm: cost first, asked once more, then saved
    await tap(page, vp, bar.getByTestId("confirm-sub"));
    const ask = page.getByTestId("confirm-ask");
    await expect(ask).toContainText("Uses your last sub. Put Passer A in for Casey OUT?");
    await expect(ask.getByTestId("confirm-yes")).toHaveText("Yes, use my last sub");
    expect(await readIDB(page)).toEqual(before);
    await shot(page, vp, "08-confirm-asks-last-sub");
    await pause();
    await tap(page, vp, ask.getByTestId("confirm-yes"));
    await expect(page.getByTestId("team-home")).toContainText("No subs left");
    const after = await readIDB(page);
    expect(after.count).toBe(15);
    expect(after.lineup["4"]).toBe("p_A");
    expect(after.history).toHaveLength(15);
    expect(after.history[14]).toMatchObject({ seq: 15, slot: 4, player_out: "p_OUT", player_in: "p_A" });
    await expect(cell(page, "Passer A, slot 4")).toHaveAttribute("data-mark", "committed");   // green ring
    await expect(cell(page, "Passer A, slot 4")).toContainText("✓ Passer A");                 // and the check
    await expect(instruction(page)).toContainText("Substitution made: Passer A is in for Home.");
    await shot(page, vp, "09-substitution-made");
    await pause();
    await browser.close();
    void ctx; void fs;
  });
}

// ═══ C. Six zones on either side; the server behind their own end line; ball from the hand ═══
for (const vp of TABLETS) {
  test(`[${vp.name}] six zones change the receiver and odds; server behind the end line for both teams`, async () => {
    const { browser, page } = await open(vp);
    for (const serving of ["away", "home"] as const) {
      if (serving === "home") await page.getByRole("button", { name: "Home serves" }).click();
      const receiving = serving === "away" ? "home" : "away";
      await expect(page.getByTestId("zone-grid")).toContainText(receiving === "home" ? "Home's side" : "Midnight Mob's side");
      const labels = await page.locator("[data-zone]").evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-label")!));
      const receivers = labels.map((l) => l.match(/\. (.+) receives/)![1]);
      const chances = labels.map((l) => l.match(/Home chance (\d+)%/)![1]);
      expect(new Set(receivers).size).toBe(6);
      expect(new Set(chances).size).toBeGreaterThanOrEqual(4);
      for (const n of [1, 5]) {
        await zoneBtn(page, n).click();
        await expect(page.getByTestId("court")).toHaveAttribute("data-to", `${receiving}-${n}`);
        await expect(page.locator(`[data-mark=target]`)).toHaveCount(1);
      }
      await expect(page.getByTestId(`server-${serving}`)).toHaveAttribute("data-behind-end-line", "true");
      const geo = await page.evaluate((s) => {
        const sv = document.querySelector(`[data-testid=server-${s}]`)!.getBoundingClientRect();
        const o = document.querySelector("[data-testid=court-outline]")!.getBoundingClientRect();
        return { svTop: sv.top, svBottom: sv.bottom, oTop: o.top, oBottom: o.bottom };
      }, serving);
      if (serving === "away") expect(geo.svBottom).toBeLessThanOrEqual(geo.oTop + 1); else expect(geo.svTop).toBeGreaterThanOrEqual(geo.oBottom - 1);
      const court = page.getByTestId("court");
      const hand = [parseFloat((await court.getAttribute("data-from-x"))!), parseFloat((await court.getAttribute("data-from-y"))!)];
      await page.getByTestId("run-rally").click();
      await page.waitForFunction(() => document.querySelector("[data-testid=court]")?.getAttribute("data-rally-stage") === "flight");
      const first = await page.evaluate(() => { const b = document.querySelector("[data-testid=rally-ball]")!; return [+b.getAttribute("cx")!, +b.getAttribute("cy")!]; });
      expect(Math.hypot(first[0]! - hand[0]!, first[1]! - hand[1]!)).toBeLessThan(40);
      await shot(page, vp, `10-${serving}-serves-ball-in-flight`);
      await waitDone(page);
      const r = await result(page);
      expect(r.finish).toBe(r.verdict === "home" ? "save" : "impact");
      await page.getByTestId("another-zone").click();
      await expect(instruction(page)).toHaveText("Choose where the serve will land.");
    }
    await browser.close();
  });
}

// ═══ D. Midnight Mob subs even when we hold; replay is identical and charges nothing ═══
test("[tablet-landscape] Mob spends its own sub while we hold; replay charges nothing and awards one point", async () => {
  const vp = VIEWPORTS[0];
  const { browser, page } = await open(vp);
  const before = await readIDB(page);
  await zoneBtn(page, 5).click();
  await expect(page.getByTestId("mob-move")).toHaveAttribute("data-planned", "o_DEF");
  await expect(page.getByTestId("mob-move")).toContainText("Will bring on Vega for Müller (slot 6), whatever Home does.");
  await expect(cell(page, "Vega, slot 6")).toContainText("Mob's planned sub");
  await expect(page.getByTestId("team-away")).toContainText("4 subs left");
  await page.getByTestId("run-rally").click();
  await waitDone(page);
  const r1 = await result(page);
  await expect(page.getByTestId("team-away")).toContainText("3 subs left");
  await expect(cell(page, "Vega, slot 6")).toHaveAttribute("data-mark", "committed");
  await page.getByTestId("replay").click();
  await waitDone(page);
  expect(await result(page)).toEqual(r1);
  await expect(page.getByTestId("team-away")).toContainText("3 subs left");     // not 2
  await expect(page.getByTestId("team-home")).toContainText("1 sub left");
  expect(await readIDB(page)).toEqual(before);
  await shot(page, vp, "11-mob-subs-while-we-hold");
  // the coach view shows Mob's sub mattered: holding, Mob loses that same serve
  await page.getByTestId("another-zone").click();
  await zoneBtn(page, 5).click();
  await page.getByRole("button", { name: "Coach view: let Midnight Mob sub or hold" }).click();
  await page.getByTestId("run-rally").click();
  await waitDone(page);
  const mobHolds = await result(page);
  expect(mobHolds.verdict).not.toBe(r1.verdict);
  await expect(page.getByTestId("team-away")).toContainText("4 subs left");
  await browser.close();
});

// ═══ E. Committed match survives an offline reload ═══
for (const vp of TABLETS) {
  test(`[${vp.name}] committed sub survives an offline reload of the same URL`, async () => {
    const { browser, page, ctx } = await open(vp);
    await swControlled(page);
    await zoneBtn(page, 4).click();
    await page.getByTestId("preview-a-sub").click();
    await sheet(page).getByTestId("subcard-p_A").getByTestId("preview-sub").click();
    await sheet(page).getByTestId("subcard-p_A").getByTestId("confirm-sub").click();
    await page.getByTestId("confirm-yes").click();
    const mine = await readIDB(page);
    expect(mine.count).toBe(15);
    expect(mine.history).toHaveLength(15);
    await page.getByTestId("run-rally").click();
    await waitDone(page);
    await page.getByTestId("replay").click();
    await waitDone(page);
    expect(await readIDB(page)).toEqual(mine);
    await page.waitForTimeout(400);
    await ctx.setOffline(true);
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Court Phantom").first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId("team-home")).toContainText("No subs left");
    await expect(cell(page, "Passer A, slot 4")).toHaveAttribute("data-mark", "committed");
    expect(await readIDB(page)).toEqual(mine);
    await shot(page, vp, "12-offline-reload-committed");
    await browser.close();
  });
}

async function previewPasserA(page: Page) {
  await page.getByTestId("replay-with-sub").click();
  await sheet(page).getByTestId("subcard-p_A").getByTestId("preview-sub").click();
  await sheet(page).getByTestId("subcard-p_A").getByTestId("run-preview").click();
  await waitDone(page);
  return { ...(await result(page)), label: await page.getByTestId("rally-label").innerText(), side: await endingSide(page) };
}
// ═══ F. Reduced motion: same result, drawn as a still ═══
for (const vp of TABLETS) {
  test(`[${vp.name}] reduced motion gives the same result as the animation`, async () => {
    const a = await open(vp);
    await zoneBtn(a.page, 4).click();
    await a.page.getByTestId("run-rally").click();
    await waitDone(a.page);
    const animated = await result(a.page);
    const animatedHoldSide = await endingSide(a.page);
    const animatedBlock = await previewPasserA(a.page);
    await a.browser.close();
    const { browser, page } = await open(vp, { reducedMotion: "reduce" });
    await expect(page.locator("svg defs style")).toHaveCount(0);
    await zoneBtn(page, 4).click();
    await expect(page.locator(".aim-pulse")).toHaveCount(0);
    await expect(page.locator("[data-mark=target]")).toHaveCount(1);
    const t0 = Date.now();
    await page.getByTestId("run-rally").click();
    await waitDone(page);
    expect(Date.now() - t0).toBeLessThan(1500);
    expect(await result(page)).toEqual(animated);
    expect(await endingSide(page)).toEqual(animatedHoldSide);
    await shot(page, vp, "13-reduced-motion-result");
    // the Passer A block: same result, same landing side, drawn as a still with the rebound marked
    const stillBlock = await previewPasserA(page);
    expect(stillBlock).toEqual(animatedBlock);
    expect(stillBlock.side).toEqual({ fx: "mob", ball: "mob" });
    await expect(page.getByTestId("block-rebound")).toHaveCount(1);
    await shot(page, vp, "13b-reduced-motion-block");
    await browser.close();
  });
}

// ═══ G. Every serve and zone: the finish label never covers a player name ═══
for (const vp of VIEWPORTS) {
  test(`[${vp.name}] all 12 serve/zone results: result word stays in the panel, impact clears ghosts and names`, async () => {
    const { browser, page } = await open(vp, { reducedMotion: "reduce" });
    for (const serving of ["away", "home"] as const) {
      if (serving === "home") await page.getByRole("button", { name: "Home serves" }).click();
      for (let n = 1; n <= 6; n++) {
        await zoneBtn(page, n).click();
        await page.getByTestId("run-rally").click();
        await waitDone(page);
        const r = await readability(page);
        expect(r.labelOverNames, `${serving} serves zone ${n}: impact touches a ghost or name`).toBe(0);
        expect(r.courtWords, `${serving} serves zone ${n}: words on court`).toBe(0);
        await expect(page.getByTestId("rally-label")).toBeVisible();
        expect(r.minName, `${serving} serves zone ${n}`).toBeGreaterThanOrEqual(14);
        await page.getByTestId("another-zone").click();
      }
    }
    await browser.close();
  });
}
// ═══ H. Capture acceptance: setup / Hold stuffed / Passer A block / post-sub, bench never jumps, ghosts clear the end lines ═══
/**
 * Bench slot boxes. Wide screens: measured against the court outline (the court never moves, so neither may
 * the bench). Portrait: measured against the Benches section, which sits below controls that change height.
 */
async function benchBoxes(page: Page, side: "home" | "away") {
  return page.evaluate((s) => {
    const benches = document.querySelector("[data-testid=benches]")!;
    const ref = (benches.getAttribute("data-layout") === "column" ? document.querySelector("[data-testid=court-outline]")! : benches).getBoundingClientRect();
    return [0, 1].map((i) => {
      const g = document.querySelector(`[data-testid=bench-slot-${s}-${i}]`)!;
      const r = g.getBoundingClientRect();
      return { x: Math.round(r.left - ref.left), y: Math.round(r.top - ref.top), w: Math.round(r.width), h: Math.round(r.height),
        player: g.getAttribute("data-player"), state: g.getAttribute("data-state") };
    });
  }, side);
}
/** Where the benches are, against the court, its net and the controls. */
async function benchLayout(page: Page) {
  return page.evaluate(() => {
    const box = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
    const court = box("[data-testid=court]"), o = box("[data-testid=court-outline]"), net = box("[data-testid=net] rect[fill='url(#net-mesh)']");
    const away = box("[data-testid=bench-away]"), home = box("[data-testid=bench-home]");
    const controls = box("[aria-label=Controls]"), action = box("[data-testid=action-bar]");
    const benches = document.querySelector("[data-testid=benches]")!;
    const netY = (net.top + net.bottom) / 2;
    const names = [...document.querySelectorAll("[data-testid=bench-name]")].map((e) => parseFloat(getComputedStyle(e).fontSize));
    return {
      layout: benches.getAttribute("data-layout"), inSvg: document.querySelectorAll("svg [data-testid^=bench]").length,
      awayMid: (away.top + away.bottom) / 2, homeMid: (home.top + home.bottom) / 2,
      awayTop: away.top, awayBottom: away.bottom, homeTop: home.top, homeBottom: home.bottom,
      benchRight: Math.max(away.right, home.right), benchLeft: Math.min(away.left, home.left), benchTop: Math.min(away.top, home.top),
      courtLeft: o.left, courtRight: o.right, courtTop: o.top, courtBottom: o.bottom, svgBottom: court.bottom, svgLeft: court.left, svgRight: court.right, netY,
      controlsLeft: controls.left, actionBottom: action.bottom, minName: Math.min(...names), nameCount: names.length,
    };
  });
}
/** Samples every ghost's box across one full idle bounce (3.2 s) and returns the worst overlap with the end lines. */
async function endLineCheck(page: Page, ms: number) {
  return page.evaluate(async (dur) => {
    const outline = document.querySelector("[data-testid=court-outline]")!.getBoundingClientRect();
    const res = { onCourtOut: 0, onCourtWorstTop: Infinity, onCourtWorstBottom: -Infinity, serverIn: 0, samples: 0 };
    const t0 = performance.now();
    while (performance.now() - t0 < dur) {
      for (const g of document.querySelectorAll("svg [role=button] [data-testid=ghost]")) {
        const r = g.getBoundingClientRect();
        const isServer = !!g.closest("[data-testid^=server-]");
        if (isServer) { if (r.bottom > outline.top + 0.5 && r.top < outline.bottom - 0.5) res.serverIn++; continue; }
        res.onCourtWorstTop = Math.min(res.onCourtWorstTop, r.top - outline.top);
        res.onCourtWorstBottom = Math.max(res.onCourtWorstBottom, r.bottom - outline.bottom);
        if (r.top < outline.top || r.bottom > outline.bottom) res.onCourtOut++;
      }
      res.samples++;
      await new Promise((r) => setTimeout(r, 80));
    }
    return res;
  }, ms);
}

/**
 * Starts sampling the court every animation frame, runs `go`, and returns the samples once the rally is done.
 * Positions are in court (viewBox) units, so the net is at the same y on every viewport.
 */
async function watchRally(page: Page, go: () => Promise<void>) {
  const samples = page.evaluate(() => new Promise<{ stage: string; leg: number; ballY: number; card: boolean; t: number }[]>((done) => {
    const out: { stage: string; leg: number; ballY: number; card: boolean; t: number }[] = [];
    const t0 = performance.now();
    let doneAt = 0;
    const tick = () => {
      const c = document.querySelector("[data-testid=court]")!;
      const stage = c.getAttribute("data-rally-stage") ?? "idle";
      out.push({ stage, leg: Number(c.getAttribute("data-leg") ?? -1), ballY: Number(c.getAttribute("data-ball-y") ?? NaN),
        card: !!document.querySelector("[data-testid=rally-card]"), t: performance.now() - t0 });
      if (stage === "done" && !doneAt) doneAt = performance.now();
      if ((doneAt && performance.now() - doneAt > 200) || performance.now() - t0 > 12000) return done(out);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));
  await go();
  return samples;
}
/** Where the ending sits on screen, relative to the net tape. */
async function endingSide(page: Page) {
  return page.evaluate(() => {
    const net = document.querySelector("[data-testid=net]")!.getBoundingClientRect();
    const fx = document.querySelector("[data-testid^=fx-]")!.getBoundingClientRect();
    const ball = document.querySelector("[data-testid=rally-ball]")!.getBoundingClientRect();
    const netY = (net.top + net.bottom) / 2;
    const side = (y: number) => (y < netY ? "mob" : "home");
    return { fx: side((fx.top + fx.bottom) / 2), ball: side((ball.top + ball.bottom) / 2) };
  });
}

for (const vp of VIEWPORTS) {
  test(`[${vp.name}] capture states: initial setup, Hold stuffed, Passer A block, post-sub; bench steady; ghosts inside the end lines`, async () => {
    const { browser, page } = await open(vp);
    await zoneBtn(page, 4).click();
    // the net, the perimeter and the attack lines are drawn; no interior grid or nameplates (checked in A)
    await expect(page.locator("[data-testid=net] rect[fill='url(#net-mesh)']")).toHaveCount(1);
    await expect(page.locator("[data-testid=attack-line]")).toHaveCount(2);

    // ghosts clear the end lines through a full idle bounce; the server stands outside the court
    const idle = await endLineCheck(page, 3400);
    expect(idle.samples).toBeGreaterThan(20);
    expect(idle.onCourtOut, `on-court ghost crossed an end line (worst top ${idle.onCourtWorstTop.toFixed(1)}px, bottom ${idle.onCourtWorstBottom.toFixed(1)}px)`).toBe(0);
    expect(idle.serverIn, "serving ghost inside the court").toBe(0);
    await expect(page.getByTestId("server-away")).toHaveAttribute("data-behind-end-line", "true");

    // Benches are off the court and its service bands: a slim column left of the court on wide screens,
    // each bench beside its own half; a compact section below the controls on portrait
    const geo = await benchLayout(page);
    expect(geo.inSvg, "bench drawn inside the court").toBe(0);
    expect(geo.minName, "bench names").toBeGreaterThanOrEqual(14);
    expect(geo.nameCount).toBe(4);
    if (vp.width >= 900) {
      expect(geo.layout).toBe("column");
      expect(geo.benchRight, "benches left of the court drawing").toBeLessThanOrEqual(geo.svgLeft);
      expect(geo.courtLeft - geo.benchRight, "slim column, close to the court").toBeLessThan(40);
      expect(geo.benchRight - geo.benchLeft, "slim column").toBeLessThanOrEqual(180);
      expect(geo.controlsLeft, "controls right of the court").toBeGreaterThanOrEqual(geo.svgRight);
      expect(geo.awayTop, "Mob bench beside the Mob half").toBeGreaterThanOrEqual(geo.courtTop);
      expect(geo.awayBottom).toBeLessThanOrEqual(geo.netY);
      expect(geo.homeTop, "Home bench beside the Home half").toBeGreaterThanOrEqual(geo.netY);
      expect(geo.homeBottom).toBeLessThanOrEqual(geo.courtBottom);
      expect(Math.abs(geo.awayMid - (geo.courtTop + geo.netY) / 2), "Mob bench centred on its half").toBeLessThan(4);
      expect(Math.abs(geo.homeMid - (geo.netY + geo.courtBottom) / 2), "Home bench centred on its half").toBeLessThan(4);
    } else {
      expect(geo.layout).toBe("section");
      expect(geo.benchTop, "benches below the controls").toBeGreaterThan(geo.actionBottom);
      expect(geo.benchTop, "benches below the court and the Home service band").toBeGreaterThan(geo.svgBottom);
      expect(Math.abs(geo.awayTop - geo.homeTop), "both teams side by side").toBeLessThan(2);
    }
    const before = await benchBoxes(page, "away");
    const homeBefore = await benchBoxes(page, "home");
    await shot(page, vp, "20-initial-serve-setup");

    // Hold, then replay with Passer A: BLOCK in the result panel, nothing written on the court
    await page.getByTestId("run-rally").click();
    await waitDone(page);
    // Hold loses: Casey is stuffed, the ball and the impact are on the Home floor
    await expect(page.getByTestId("rally-label")).toHaveText("STUFFED");
    expect(await endingSide(page)).toEqual({ fx: "home", ball: "home" });
    const subsBefore = await page.getByTestId("subs-home").textContent();
    const afterMobSub = await benchBoxes(page, "away");
    expect(afterMobSub.map((b) => [b.x, b.y, b.w, b.h])).toEqual(before.map((b) => [b.x, b.y, b.w, b.h]));    // no jump
    expect(afterMobSub[1]).toMatchObject({ player: "o_S6", state: "out" });                 // Müller takes Vega's slot
    await page.getByTestId("replay-with-sub").click();
    await sheet(page).getByTestId("subcard-p_A").getByTestId("preview-sub").click();
    const flight = await watchRally(page, () => sheet(page).getByTestId("subcard-p_A").getByTestId("run-preview").click());
    await waitDone(page);
    await expect(page.getByTestId("rally-label")).toHaveText("BLOCK");
    await expect(page.getByTestId("rally-line")).toContainText("Home blocks the counterattack.");
    await expect(page.getByTestId("rally-point")).toContainText("Point to Home");
    await expect(page.getByTestId("rally-chips")).toContainText("Jordan S3 blocks Okafor's counterattack.");
    await expect(page.locator("svg text", { hasText: /\bBLOCK\b/ })).toHaveCount(0);   // case-sensitive: the label word, not "block" in a bench note
    // Passer A wins: Okafor's counter is blocked back onto the Mob floor; the effect is where it lands
    expect(await endingSide(page)).toEqual({ fx: "mob", ball: "mob" });
    await expect(page.getByTestId("block-rebound")).toHaveCount(1);
    const NET = 298;
    const lastLeg = Math.max(...flight.map((f) => f.leg));
    const ending = flight.filter((f) => f.leg >= lastLeg - 1 && Number.isFinite(f.ballY));
    expect(ending.length, "frames sampled in the counter and block legs").toBeGreaterThan(5);
    expect(ending.filter((f) => f.ballY > NET).map((f) => f.ballY), "ball over the Home floor after Okafor's swing").toEqual([]);
    expect(flight.filter((f) => f.leg === lastLeg && (f.stage === "rally")).length, "frames of the rebound off the block").toBeGreaterThan(2);
    // the result is revealed when the ball lands, not before
    expect(flight.filter((f) => f.card && (f.stage === "windup" || f.stage === "flight" || f.stage === "rally")).length, "result shown in flight").toBe(0);
    const landed = flight.find((f) => f.stage === "react" || f.stage === "done")!;
    const shown = flight.find((f) => f.card);
    expect(shown, "result shown").toBeTruthy();
    expect(shown!.t - landed.t, "result shown soon after landing").toBeLessThan(250);
    expect(await page.getByTestId("subs-home").textContent()).toBe(subsBefore);
    const after = await result(page);
    expect(`${after.home}-${after.away}`, "one point for Home, from the base score").toBe("13-11");
    const r = await readability(page);
    expect(r.labelOverNames, "impact effect touches a ghost or name").toBe(0);
    expect(r.courtWords).toBe(0);
    await shot(page, vp, "21-block-result");

    // confirm the last sub: post-sub lineup, both benches keep their footprint
    await page.getByTestId("action-bar").getByTestId("confirm-sub").click();
    await page.getByTestId("confirm-yes").click();
    await expect(cell(page, "Passer A, slot 4")).toHaveAttribute("data-mark", "committed");
    const homeAfter = await benchBoxes(page, "home");
    expect(homeAfter.map((b) => [b.x, b.y, b.w, b.h])).toEqual(homeBefore.map((b) => [b.x, b.y, b.w, b.h]));
    expect(homeAfter[0]).toMatchObject({ player: "p_OUT", state: "out" });                  // Casey OUT takes A's slot
    expect((await benchBoxes(page, "away")).map((b) => [b.x, b.y])).toEqual(before.map((b) => [b.x, b.y]));
    const post = await endLineCheck(page, 3400);
    expect(post.onCourtOut).toBe(0);
    await page.waitForTimeout(3700);   // let the confirmation toast clear before the capture
    await shot(page, vp, "22-post-sub-lineup");

    // and with Home serving: server and toss behind the near end line, clear of both benches
    await page.getByRole("button", { name: "Home serves" }).click();
    await zoneBtn(page, 4).click();
    const homeServe = await endLineCheck(page, 1200);
    expect(homeServe.onCourtOut).toBe(0);
    expect(homeServe.serverIn).toBe(0);
    await expect(page.getByTestId("server-home")).toHaveAttribute("data-behind-end-line", "true");
    expect((await benchBoxes(page, "home")).map((b) => [b.x, b.y, b.w, b.h])).toEqual(homeAfter.map((b) => [b.x, b.y, b.w, b.h]));
    await shot(page, vp, "23-home-serve-setup");
    await browser.close();
  });
}
// --- I. Restart demo: confirm Passer A, restart, reload, and do it again (online and offline) ---
async function confirmPasserA(page: Page) {
  await zoneBtn(page, 4).click();
  await page.getByTestId("preview-a-sub").click();
  await sheet(page).getByTestId("subcard-p_A").getByTestId("preview-sub").click();
  await sheet(page).getByTestId("subcard-p_A").getByTestId("confirm-sub").click();
  await page.getByTestId("confirm-yes").click();
  await expect(page.getByTestId("team-home")).toContainText("No subs left");
  await expect(cell(page, "Passer A, slot 4")).toHaveAttribute("data-mark", "committed");
}
/** The original scenario on screen: one Home sub, Casey OUT back, Mob serving, nothing pending. */
async function expectFreshDemo(page: Page) {
  await expect(page.getByTestId("team-home")).toContainText("1 sub left");
  await expect(page.getByTestId("team-away")).toContainText("4 subs left");
  await expect(page.getByTestId("team-away")).toContainText("Serving");
  await expect(page.getByRole("button", { name: "Midnight Mob serves" })).toHaveAttribute("aria-pressed", "true");
  await expect(cell(page, "Casey OUT, slot 4")).toHaveCount(1);
  await expect(page.locator("[data-mark=committed], [data-mark=preview], [data-mark=target]")).toHaveCount(0);
  await expect(instruction(page)).toHaveText("Choose where the serve will land.");
  await expect(page.getByTestId("rally-card")).toHaveCount(0);
  await expect(page.getByTestId("rally-running")).toHaveCount(0);
  await expect(page.getByTestId("compare")).toHaveCount(0);
  await expect(page.getByTestId("mob-move")).toHaveCount(0);
  await expect(page.getByTestId("court")).toHaveAttribute("data-rally-stage", "idle");
  await expect(page.getByTestId("bench-slot-away-1")).toHaveAttribute("data-state", "ready");     // no Mob swap
  await expect(page.getByTestId("bench-slot-home-0")).toHaveAttribute("data-player", "p_A");
}
/**
 * The scoreboard is centred over the court drawing (not over the court plus the bench column), and
 * Restart demo is a visible text button in the controls panel, below the main rally controls.
 */
async function expectLayout(page: Page, when: string) {
  const g = await page.evaluate(() => {
    const box = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
    const sb = box("[data-testid=scoreboard]"), o = box("[data-testid=court-outline]");
    const b = document.querySelector("[data-testid=restart-demo]") as HTMLButtonElement;
    const r = b.getBoundingClientRect(), action = box("[data-testid=action-bar]");
    const cs = getComputedStyle(b);
    return {
      offCentre: (sb.left + sb.right) / 2 - (o.left + o.right) / 2,
      inControls: !!b.closest("[aria-label=Controls]"), inScoreRow: !!b.closest(".cp-scorerow"),
      belowAction: r.top >= action.bottom, onScreen: r.width > 0 && r.height > 0 && cs.visibility === "visible" && !b.disabled,
      textButton: cs.backgroundColor === "rgba(0, 0, 0, 0)" && cs.borderTopStyle === "none", font: parseFloat(cs.fontSize), h: r.height,
    };
  });
  expect(Math.abs(g.offCentre), `${when}: scoreboard centred over the court`).toBeLessThan(1.5);
  expect(g.inControls && !g.inScoreRow, `${when}: Restart in the controls panel`).toBe(true);
  expect(g.belowAction, `${when}: Restart below the main rally controls`).toBe(true);
  expect(g.onScreen, `${when}: Restart visible and enabled`).toBe(true);
  expect(g.textButton, `${when}: low-emphasis text button`).toBe(true);
  expect(g.font).toBeGreaterThanOrEqual(14);
  expect(g.h, "touch target").toBeGreaterThanOrEqual(44);
}
async function restart(page: Page) {
  await page.getByTestId("restart-demo").click();
  await expect(page.getByTestId("restart-ask-text")).toHaveText("Restart this demo? Your current lineup and rally will be reset.");
  await page.getByTestId("restart-yes").click();
  await expect(page.getByTestId("restart-ask")).toHaveCount(0);
}

for (const vp of VIEWPORTS) for (const offline of vp.touch ? [false, true] : [false]) {
  test(`[${vp.name}] restart demo${offline ? " offline, after the app is cached" : ""}: confirm Passer A, restart, reload, confirm Passer A again`, async () => {
    const { browser, page, ctx } = await open(vp);
    await swControlled(page);
    const original = await readIDB(page);
    expect(original.count).toBe(14);
    if (offline) { await page.waitForTimeout(400); await ctx.setOffline(true); }

    // setup: the scoreboard is centred over the court, Restart is in the controls panel
    await expectLayout(page, "setup");

    // a used-up match: Passer A confirmed (no subs left), then a rally with the Mob's own sub
    await confirmPasserA(page);
    await expectLayout(page, "after the sub, no subs left");
    await page.getByTestId("run-rally").click();
    await waitDone(page);
    await expectLayout(page, "after a result");
    await shot(page, vp, `30-before-restart${offline ? "-offline" : ""}`);

    // Cancel changes nothing
    await page.getByTestId("restart-demo").click();
    await page.getByTestId("restart-cancel").click();
    await expect(page.getByTestId("team-home")).toContainText("No subs left");
    await expect(page.getByTestId("rally-card")).toBeVisible();

    await restart(page);
    await expectFreshDemo(page);
    await expectLayout(page, "after restart");
    expect(await readIDB(page), "original scenario saved").toEqual(original);
    await shot(page, vp, `31-after-restart${offline ? "-offline" : ""}`);

    // reload (from the service worker when offline): still the original scenario
    await page.goto(BASE, { waitUntil: offline ? "domcontentloaded" : "networkidle" });
    await expect(page.getByTestId("court")).toBeVisible({ timeout: 10000 });
    await expectFreshDemo(page);
    expect(await readIDB(page)).toEqual(original);

    // and Passer A can be confirmed again
    await confirmPasserA(page);
    const again = await readIDB(page);
    expect(again.count).toBe(15);
    expect(again.history).toHaveLength(15);
    expect(again.lineup[4]).toBe("p_A");
    await browser.close();
  });
}

for (const vp of TABLETS) {
  test(`[${vp.name}] restart demo: if the save fails, the match is kept and a retry message is shown`, async () => {
    const { browser, page } = await open(vp);
    await confirmPasserA(page);
    const committed = await readIDB(page);
    await page.evaluate(() => {
      const w = window as unknown as { __put: typeof IDBObjectStore.prototype.put };
      w.__put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function () { throw new DOMException("disk full", "QuotaExceededError"); };
    });
    await restart(page);
    await expect(page.getByTestId("restart-error")).toContainText("Couldn't save the restart. Your current match is unchanged.");
    await expect(page.getByTestId("restart-retry")).toHaveText("Try again");
    await expect(page.getByTestId("team-home")).toContainText("No subs left");
    await expect(cell(page, "Passer A, slot 4")).toHaveAttribute("data-mark", "committed");
    await expect(page.getByTestId("mob-move")).toBeVisible();            // the zone and plan are kept too
    expect(await readIDB(page)).toEqual(committed);
    await shot(page, vp, "32-restart-save-failed");

    // the save works again: Try again restores the original scenario
    await page.evaluate(() => { IDBObjectStore.prototype.put = (window as unknown as { __put: typeof IDBObjectStore.prototype.put }).__put; });
    await page.getByTestId("restart-retry").click();
    await expect(page.getByTestId("restart-error")).toHaveCount(0);
    await expectFreshDemo(page);
    expect((await readIDB(page)).count).toBe(14);
    await browser.close();
  });
}