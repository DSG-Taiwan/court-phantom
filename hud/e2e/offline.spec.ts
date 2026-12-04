/**
 * Court Phantom — browser verification of the clean-court / serve-origin / bench pass.
 * Chromium against the PRODUCTION build (`vite preview`, :4173), clean profile per test,
 * tablet viewports (landscape 1180x820, portrait 820x1180), touch enabled.
 * Screenshots go to hud/screenshots/<viewport>/.
 */
import { test, expect, chromium } from "@playwright/test";
import type { Page } from "@playwright/test";

const BASE = "http://localhost:4173";
const VIEWPORTS = [
  { name: "tablet-landscape", width: 1180, height: 820 },
  { name: "tablet-portrait", width: 820, height: 1180 },
] as const;
type VP = (typeof VIEWPORTS)[number];

async function open(vp: VP, opts: { reducedMotion?: "reduce" } = {}) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, hasTouch: true, ...opts });
  const page = await ctx.newPage();
  await page.goto(BASE, { waitUntil: "networkidle" });
  await expect(page.getByTestId("court")).toBeVisible();
  return { browser, page, ctx };
}
const shot = (page: Page, vp: VP, name: string) => page.screenshot({ path: `screenshots/${vp.name}/${name}.png` });
const cell = (page: Page, label: string) => page.locator(`[aria-label="${label}"]`);
const svgText = (page: Page, t: string) => page.locator("svg text", { hasText: t });
const dlg = (page: Page) => page.getByRole("dialog");
const closeDlg = (page: Page) => dlg(page).getByRole("button", { name: "Close" }).click();
const simulate = (page: Page) => page.getByRole("button", { name: "Simulate the serve" }).click();
const replay = (page: Page) => page.getByRole("button", { name: "Replay this serve with the same seed" }).click();
const changeSetup = (page: Page) => page.getByRole("button", { name: "Change the setup" }).click();
const guide = (page: Page) => page.getByTestId("guide").getAttribute("data-guide");
const lane = (page: Page, name: RegExp) => page.getByRole("button", { name }).first();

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

function startSampler(page: Page) {
  return page.evaluate(() => new Promise<any[]>((resolve) => {
    const out: any[] = [];
    const t0 = performance.now();
    let started = false;
    const num = (s: string | null | undefined) => (s == null ? null : parseFloat(s));
    const iv = setInterval(() => {
      const svg = document.querySelector("[data-testid=court]")!;
      const st = svg.getAttribute("data-rally-stage")!;
      if (["windup", "flight", "rally", "react"].includes(st)) started = true;
      if (started) {
        const ball = document.querySelector("[data-testid=rally-ball]");
        out.push({
          t: performance.now() - t0, stage: st,
          bx: num(ball?.getAttribute("cx")), by: num(ball?.getAttribute("cy")),
          p: num(svg.getAttribute("data-flight-p")), leg: num(svg.getAttribute("data-leg")),
          save: !!document.querySelector("[data-testid=fx-save]"), impact: !!document.querySelector("[data-testid=fx-impact]"),
          sh: document.querySelector("[data-testid=score-home]")!.textContent, sa: document.querySelector("[data-testid=score-away]")!.textContent,
        });
      }
      if (started && st === "done") { clearInterval(iv); resolve(out); }
      if (performance.now() - t0 > 12000) { clearInterval(iv); resolve(out); }
    }, 16);
  }));
}

async function waitDone(page: Page) {
  await expect(page.getByTestId("court")).toHaveAttribute("data-rally-stage", "done", { timeout: 12000 });
  await expect(page.getByTestId("rally-card")).toBeVisible();
}

async function readResult(page: Page) {
  const court = page.getByTestId("court");
  return {
    line: await page.getByTestId("rally-line").innerText(),
    chips: await page.getByTestId("rally-chips").innerText(),
    point: await page.getByTestId("rally-point").innerText(),
    seed: await page.getByTestId("rally-seed").innerText(),
    finish: await court.getAttribute("data-finish"), verdict: await court.getAttribute("data-verdict"), final: await court.getAttribute("data-final"),
    label: await page.locator("[data-testid^=fx-] text").first().textContent(),
    home: await page.getByTestId("score-home").innerText(), away: await page.getByTestId("score-away").innerText(),
  };
}

const dist = (a: number, b: number, c: number, d: number) => Math.hypot(a - c, b - d);
const attr = async (page: Page, name: string) => parseFloat((await page.getByTestId("court").getAttribute(name))!);

// ═══ A. A clean court, a small aim marker, lanes that change the receiver ═══
for (const vp of VIEWPORTS) {
  test(`[${vp.name}] clean court between actions; aim marker follows the lane; taps stay readable`, async () => {
    const { browser, page } = await open(vp);
    expect(await guide(page)).toBe("aim");
    await expect(page.getByTestId("guide-prompt")).toContainText("Aim the serve, then see how your lineup handles it");

    // no big filled rectangles on either half, no orange fills, nothing in flight
    const fills: any = await page.evaluate(() => {
      const big = [...document.querySelectorAll("svg rect")].filter((r) => {
        const w = +r.getAttribute("width")!, h = +r.getAttribute("height")!, f = r.getAttribute("fill") ?? "";
        return w >= 100 && h >= 60 && !["none", "transparent", ""].includes(f);
      }).map((r) => r.getAttribute("fill"));
      const orange = [...document.querySelectorAll("svg rect, svg ellipse, svg circle")].filter((e) => {
        const f = (e.getAttribute("fill") ?? "").toLowerCase();
        const size = Math.max(+(e.getAttribute("width") ?? 0), 2 * +(e.getAttribute("rx") ?? 0), 2 * +(e.getAttribute("r") ?? 0));
        return size >= 30 && (/251,\s*146,\s*60|249,\s*115,\s*22/.test(f) || ["#fb923c", "#f97316", "#fdba74"].includes(f));
      }).length;
      const gradients = [...document.querySelectorAll("svg [fill^='url(']")].filter((e) => e.tagName === "rect").length;
      return { big, orange, gradients };
    });
    expect(fills.big).toEqual([]);
    expect(fills.orange).toBe(0);
    expect(fills.gradients).toBe(0);
    await expect(page.getByTestId("rally-ball")).toHaveCount(0);
    await expect(page.getByTestId("serve-trail")).toHaveCount(0);
    await expect(page.getByTestId("aim-marker")).toHaveCount(1);
    await shot(page, vp, "01-aim-clean-court");

    // the marker sits at the selected receiver's feet and moves with the lane
    const pos = async () => page.evaluate(() => {
      const e = document.querySelector("[data-testid=aim-marker] ellipse")!;
      return { x: +e.getAttribute("cx")!, y: +e.getAttribute("cy")! };
    });
    const seen: string[] = [];
    for (const [name, to, receiver, slot] of [
      [/Left-front gap/, "home-4", "Casey OUT", 4], [/Left-back channel/, "home-5", "Riley S5", 5], [/Middle-back seam/, "home-6", "Avery S6", 6],
    ] as const) {
      await lane(page, name).click();
      await expect(page.getByTestId("court")).toHaveAttribute("data-to", to);
      await expect(page.getByTestId("receiver-callout")).toContainText(receiver);
      await expect(page.getByTestId("aim-marker")).toHaveCount(1);
      const p = await pos();
      seen.push(`${Math.round(p.x)},${Math.round(p.y)}`);
      const box = await cell(page, `${receiver}, slot ${slot}`).boundingBox();
      expect(box).not.toBeNull();
    }
    expect(new Set(seen).size).toBe(3);
    expect(await guide(page)).toBe("choose");

    // lane chips: different receivers, different estimated chances
    const chips = await page.locator("button[aria-pressed]").filter({ hasText: "est." }).allInnerTexts();
    expect(chips).toHaveLength(3);
    expect(new Set(chips.map((c) => c.match(/(\d+)% est/)![1])).size).toBe(3);

    // every ghost is its own tap target, touch-sized, even under the tilt
    const taps: any[] = await page.evaluate(() => Array.from(document.querySelectorAll("svg [role=button]")).map((g) => {
      g.scrollIntoView({ block: "center" });
      const r = g.querySelector("rect")!.getBoundingClientRect();
      const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return { label: g.getAttribute("aria-label"), hit: el?.closest("[role=button]")?.getAttribute("aria-label") ?? null, w: r.width, h: r.height };
    }));
    expect(taps).toHaveLength(12);
    for (const t of taps) { expect(t.hit, `tap lands on ${t.label}`).toBe(t.label); expect(Math.min(t.w, t.h)).toBeGreaterThanOrEqual(44); }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await browser.close();
  });
}

// ═══ B. The server stands behind their own end line and the ball leaves their hand, for both teams ═══
for (const vp of VIEWPORTS) {
  test(`[${vp.name}] server behind the end line, ball launched from the hand, both teams`, async () => {
    const { browser, page } = await open(vp);
    for (const serving of ["away", "home"] as const) {
      if (serving === "home") await page.getByRole("button", { name: "We serve" }).click();
      const court = page.getByTestId("court");
      const other = serving === "away" ? "home" : "away";
      await expect(court).toHaveAttribute("data-serving", serving);
      await expect(court).toHaveAttribute("data-to", `${other}-4`);
      await expect(page.getByTestId(`server-${serving}`)).toHaveAttribute("data-behind-end-line", "true");
      await expect(page.getByTestId(`server-${other}`)).toHaveCount(0);
      expect(await page.locator("svg [role=button]").count()).toBe(12);

      // on screen, the server is outside the court outline
      const geo: any = await page.evaluate((s) => {
        const sv = document.querySelector(`[data-testid=server-${s}]`)!.getBoundingClientRect();
        const o = document.querySelector("[data-testid=court-outline]")!.getBoundingClientRect();
        return { svTop: sv.top, svBottom: sv.bottom, oTop: o.top, oBottom: o.bottom };
      }, serving);
      if (serving === "away") expect(geo.svBottom).toBeLessThanOrEqual(geo.oTop + 1); else expect(geo.svTop).toBeGreaterThanOrEqual(geo.oBottom - 1);
      await shot(page, vp, `02-${serving}-serves-behind-end-line`);

      const top = await attr(page, "data-court-top"), bottom = await attr(page, "data-court-bottom");
      const hand = [await attr(page, "data-from-x"), await attr(page, "data-from-y")];
      if (serving === "away") expect(hand[1]).toBeLessThan(top); else expect(hand[1]).toBeGreaterThan(bottom);

      const sampling = startSampler(page);
      await simulate(page);
      await page.waitForFunction(() => document.querySelector("[data-testid=court]")?.getAttribute("data-rally-stage") === "flight");
      await page.waitForTimeout(350);
      await shot(page, vp, `03-${serving}-serve-ball-in-flight`);
      const samples = await sampling;
      await waitDone(page);

      // the ball begins at the hand, still behind the end line, and flies to the receiver's feet
      const first = samples.find((s) => s.bx !== null)!;
      expect(first.stage).toBe("windup");
      expect(dist(first.bx, first.by, hand[0]!, hand[1]!)).toBeLessThan(20);
      for (const s of samples.filter((x) => x.stage === "windup" && x.bx !== null)) {
        if (serving === "away") expect(s.by).toBeLessThan(top); else expect(s.by).toBeGreaterThan(bottom);
      }
      const early = samples.filter((s) => s.stage === "flight" && s.p < 0.05 && s.bx !== null);
      expect(early.length).toBeGreaterThan(0);
      expect(dist(early[0]!.bx, early[0]!.by, hand[0]!, hand[1]!)).toBeLessThan(30);
      const flight = samples.filter((s) => s.stage === "flight");
      expect(flight.length).toBeGreaterThan(20);
      for (let i = 1; i < flight.length; i++) expect(flight[i].p).toBeGreaterThanOrEqual(flight[i - 1].p);
      const land = [await attr(page, "data-landing-x"), await attr(page, "data-landing-y")];
      const lastFlight = flight[flight.length - 1];
      expect(dist(lastFlight.bx, lastFlight.by, land[0]!, land[1]!)).toBeLessThan(50);
      const netY = (top + bottom) / 2;
      if (serving === "away") expect(land[1]).toBeGreaterThan(netY); else expect(land[1]).toBeLessThan(netY);
      expect(samples.map((s) => s.stage)).toEqual(expect.arrayContaining(["windup", "flight", "react", "done"]));

      // the finish follows the verdict, and the server has stepped onto the court
      const r = await readResult(page);
      expect(r.finish).toBe(r.verdict === "home" ? "save" : "impact");
      const fx = samples.filter((s) => s.stage === "react");
      expect(fx.every((s) => (r.finish === "save" ? s.save && !s.impact : s.impact && !s.save))).toBe(true);
      await expect(page.getByTestId(`server-${serving}`)).toHaveCount(0);
      expect(await page.locator("svg [role=button]").count()).toBe(12);
      await shot(page, vp, `04-${serving}-serve-result`);
      await changeSetup(page);
      await expect(page.getByTestId(`server-${serving}`)).toHaveAttribute("data-behind-end-line", "true");   // back behind the line for the next serve
    }
    await browser.close();
  });
}

// ═══ C. Four bench players, four different jobs, on sub cards that lead with what changes next rally ═══
for (const vp of VIEWPORTS) {
  test(`[${vp.name}] four bench options, four problems; cards lead with next rally then what you give up`, async () => {
    const { browser, page } = await open(vp);
    const home = page.getByTestId("bench-home"), away = page.getByTestId("bench-away");
    await expect(home).toContainText("Passer A"); await expect(home).toContainText("Steady receiver");
    await expect(home).toContainText("Passer B"); await expect(home).toContainText("Bailout setter");
    await expect(away).toContainText("Nakamura"); await expect(away).toContainText("Block challenger");
    await expect(away).toContainText("Vega"); await expect(away).toContainText("Floor defender");
    await expect(page.getByTestId("subs-home")).toContainText("US 14/15");
    await expect(page.getByTestId("subs-home")).toContainText("1 sub left");
    await expect(page.getByTestId("subs-away")).toContainText("MOB 11/15");
    await expect(page.getByTestId("subs-away")).toContainText("4 subs left");

    // 1. steady receiver, at the weak lane
    await cell(page, "Casey OUT, slot 4").tap();
    const a = dlg(page).getByTestId("subcard-p_A");
    await expect(a).toHaveAttribute("data-eligible", "true");
    await expect(a.getByTestId("subcard-next")).toContainText("Steadier passing on tricky serves");
    await expect(a.getByTestId("subcard-giveup")).toContainText("Less kill power");
    await expect(a.getByTestId("subcard-giveup")).toContainText(/last sub of the set/i);
    const aText = await a.innerText();
    expect(aText.indexOf("NEXT RALLY")).toBeGreaterThanOrEqual(0);
    expect(aText.indexOf("NEXT RALLY")).toBeLessThan(aText.indexOf("YOU GIVE UP"));    // leads with what changes
    expect(aText).toMatch(/chance to win it: \d+% → \d+%/);
    const b4 = dlg(page).getByTestId("subcard-p_B");
    await expect(b4).toHaveAttribute("data-eligible", "false");
    await expect(b4).toContainText("Already played a different slot this set");
    await a.getByRole("button", { name: "Preview" }).tap();
    await expect(cell(page, "Passer A, slot 4")).toContainText("ghost");     // our preview stands in slot 4
    const saved = await readIDB(page);
    expect(saved.count).toBe(14); expect(saved.lineup["4"]).toBe("p_OUT"); expect(saved.history).toHaveLength(14);
    await shot(page, vp, "05-sub-card-steady-receiver");
    await closeDlg(page);

    // 2. bailout setter, at slot 2 (his only slot); previewing him replaces the A preview
    await cell(page, "Taylor S2, slot 2").tap();
    const b2 = dlg(page).getByTestId("subcard-p_B");
    await expect(b2).toHaveAttribute("data-eligible", "true");
    await expect(b2.getByTestId("subcard-next")).toContainText("setter who makes imperfect passes easier to attack");
    await expect(b2.getByTestId("subcard-giveup")).toContainText("softer block");
    await b2.getByRole("button", { name: "Preview" }).tap();
    await closeDlg(page);
    await expect(page.getByTestId("call-summary")).toContainText("Passer B preview (not saved)");
    await shot(page, vp, "06-sub-card-bailout-setter-previewed");

    // 3. Midnight Mob's two: read-only cards, and Vega is blocked at slot 4 for the same slot reason
    await cell(page, "Vega, slot 6").tap();      // Mob's planned sub is previewed on court, so slot 6 shows Vega
    const vega = dlg(page).getByTestId("subcard-o_DEF");
    await expect(vega.getByTestId("subcard-next")).toContainText("Hard-driven balls stay alive");
    await expect(vega).toContainText("Mob's plan");
    await expect(dlg(page).getByRole("button", { name: "Confirm sub" })).toHaveCount(0);
    await expect(dlg(page)).toContainText("picks its own subs");
    await closeDlg(page);
    await cell(page, "Petrov, slot 4").tap();
    await expect(dlg(page).getByTestId("subcard-o_HIT")).toHaveAttribute("data-eligible", "true");
    await expect(dlg(page).getByTestId("subcard-o_HIT").getByTestId("subcard-next")).toContainText("hitter who can challenge the block");
    await expect(dlg(page).getByTestId("subcard-o_DEF")).toHaveAttribute("data-eligible", "false");
    await expect(dlg(page).getByTestId("subcard-o_DEF")).toContainText("Already played a different slot this set");
    await shot(page, vp, "07-sub-card-mob-block-challenger");
    await closeDlg(page);

    // 4. the same swap says plainly when it does not help this rally
    await lane(page, /Left-back channel/).click();
    await cell(page, "Casey OUT, slot 4").tap();
    await expect(dlg(page).getByTestId("subcard-p_A").getByTestId("subcard-next")).toContainText(/No change this rally.*slot 5.*slot 4/);
    await closeDlg(page);
    await page.getByRole("button", { name: "We serve" }).click();
    await cell(page, "Casey OUT, slot 4").tap();
    await expect(dlg(page).getByTestId("subcard-p_A").getByTestId("subcard-next")).toContainText(/only helps when you receive/);
    await closeDlg(page);
    await browser.close();
  });
}

// ═══ D. Midnight Mob subs between rallies even when we hold; replay spends nothing ═══
test("[tablet-landscape] Mob spends a sub to fix its own weakness even if we hold; a replay never charges twice", async () => {
  const vp = VIEWPORTS[0];
  const { browser, page } = await open(vp);
  const before = await readIDB(page);

  // Hold, Mob plans Vega for its weak dig
  await expect(page.getByTestId("mob-move")).toHaveAttribute("data-planned", "o_DEF");
  await expect(page.getByTestId("mob-move")).toContainText("Will bring on Vega for Müller (slot 6), whatever we do.");
  await expect(page.getByTestId("mob-move")).toContainText("digging hard-driven balls");
  await expect(page.getByTestId("subs-away")).toContainText("MOB 11/15");
  await expect(svgText(page, "ghost")).toBeVisible();                            // their planned sub, as a preview
  await page.getByRole("button", { name: /Hold/ }).click();
  await simulate(page);
  await waitDone(page);
  await expect(page.getByTestId("subs-away")).toContainText("MOB 12/15");       // their sub is spent when the rally starts
  await expect(page.getByTestId("subs-home")).toContainText("US 14/15");
  expect(await readIDB(page)).toEqual(before);
  const hold = await readResult(page);
  expect(hold.line).toBe("Stuffed. Midnight Mob blocks Casey OUT.");
  expect(hold.point).toContain("Point to Midnight Mob");
  expect(`${hold.home}-${hold.away}`).toBe("12-12");
  await expect(page.getByTestId("compare")).toContainText("Same lane");
  await shot(page, vp, "08-mob-subs-while-we-hold");

  // replay: identical, still 12/15 (not 13), still one point
  await replay(page);
  await waitDone(page);
  expect(await readResult(page)).toEqual(hold);
  await expect(page.getByTestId("subs-away")).toContainText("MOB 12/15");
  expect(await readIDB(page)).toEqual(before);

  // change setup gives their sub back, and a swap changes the result on the same dice
  await changeSetup(page);
  await expect(page.getByTestId("subs-away")).toContainText("MOB 11/15");
  await cell(page, "Casey OUT, slot 4").tap();
  await dlg(page).getByTestId("subcard-p_A").getByRole("button", { name: "Preview" }).tap();
  await closeDlg(page);
  await simulate(page);
  await waitDone(page);
  const swap = await readResult(page);
  expect(swap.line).toBe("Midnight Mob digs it up, but we stop the counter-attack.");
  expect(swap.finish).toBe("save");
  expect(swap.line).not.toBe(hold.line);
  expect(`${swap.home}-${swap.away}`).toBe("13-11");
  await changeSetup(page);

  // the sub itself flips a Hold: lane 5, Mob holding vs Mob fixing its defense
  await page.getByRole("button", { name: /Hold/ }).click();
  await lane(page, /Left-back channel/).click();
  await page.getByRole("button", { name: "Coach what-if: let Midnight Mob sub or hold" }).click();   // Mob holds
  await expect(page.getByTestId("mob-move")).toContainText("Midnight Mob holds in this scenario");
  await simulate(page);
  await waitDone(page);
  const mobHolds = await readResult(page);
  expect(mobHolds.line).toBe("We win it. Rivera cannot dig the hard-driven ball.");
  await expect(page.getByTestId("subs-away")).toContainText("MOB 11/15");
  await changeSetup(page);
  await page.getByRole("button", { name: "Coach what-if: let Midnight Mob sub or hold" }).click();   // Mob subs
  await simulate(page);
  await waitDone(page);
  const mobSubs = await readResult(page);
  expect(mobSubs.line).toBe("Midnight Mob digs it up and wins the counter-attack.");
  expect(mobSubs.verdict).toBe("away");
  expect(mobHolds.verdict).toBe("home");
  await expect(page.getByTestId("subs-away")).toContainText("MOB 12/15");
  await shot(page, vp, "09-mob-sub-flips-a-hold");
  await changeSetup(page);

  // we serve: Mob picks by what THIS lane needs. Lane 5: the block challenger. Lane 4: nobody helps, so it holds.
  await page.getByRole("button", { name: "We serve" }).click();
  await lane(page, /Left-front gap/).click();
  await expect(page.getByTestId("mob-move")).toHaveAttribute("data-planned", "none");
  await lane(page, /Left-back channel/).click();
  await expect(page.getByTestId("mob-move")).toHaveAttribute("data-planned", "o_HIT");
  await page.getByRole("button", { name: /Hold/ }).click();
  await simulate(page);
  await waitDone(page);
  await expect(page.getByTestId("subs-away")).toContainText("MOB 12/15");
  await expect(svgText(page, "subbed in")).toBeVisible();
  expect((await readResult(page)).line).toBe("We dig it up, but Midnight Mob stops the counter-attack.");
  await shot(page, vp, "10-we-serve-mob-block-challenger");
  await browser.close();
});

// ═══ E. Commit Passer B at slot 2, replay spends nothing, committed offline reload ═══
for (const vp of VIEWPORTS) {
  test(`[${vp.name}] confirm B at slot 2, replay charges nothing, committed match survives an offline reload`, async () => {
    const { browser, page, ctx } = await open(vp);
    await swControlled(page);

    await cell(page, "Taylor S2, slot 2").tap();
    await dlg(page).getByTestId("subcard-p_B").getByRole("button", { name: "Confirm sub" }).click();
    await expect(page.getByTestId("subs-home")).toContainText("US 15/15");
    await expect(page.getByTestId("subs-home")).toContainText("no subs left");
    const mine = await readIDB(page);
    expect(mine.count).toBe(15);
    expect(mine.lineup["2"]).toBe("p_B");
    expect(mine.lineup["4"]).toBe("p_OUT");
    expect(mine.history).toHaveLength(15);
    expect(mine.history[14]).toMatchObject({ seq: 15, slot: 2, player_out: "p_S2", player_in: "p_B" });
    await expect(svgText(page, "confirmed")).toBeVisible();

    // with no subs left, A is blocked for a plain reason, and so is B anywhere else
    await cell(page, "Casey OUT, slot 4").tap();
    await expect(dlg(page).getByTestId("subcard-p_A")).toHaveAttribute("data-eligible", "false");
    await expect(dlg(page).getByTestId("subcard-p_A")).toContainText("No subs left for this team");
    await expect(dlg(page).getByTestId("subcard-p_B")).toHaveAttribute("data-eligible", "false");
    await closeDlg(page);

    // simulate and replay: Mob's sub spent once, nothing of ours spent, one point
    await simulate(page);
    await waitDone(page);
    const r1 = await readResult(page);
    await expect(page.getByTestId("subs-away")).toContainText("MOB 12/15");
    expect(await readIDB(page)).toEqual(mine);
    await replay(page);
    await waitDone(page);
    expect(await readResult(page)).toEqual(r1);
    await expect(page.getByTestId("subs-away")).toContainText("MOB 12/15");
    expect(await readIDB(page)).toEqual(mine);
    await shot(page, vp, "11-committed-b-replayed");

    // offline reload of the same / URL
    await page.waitForTimeout(400);
    await ctx.setOffline(true);
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Court Phantom").first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId("subs-home")).toContainText("US 15/15");
    await expect(svgText(page, "confirmed")).toBeVisible();
    await expect(page.getByTestId("bench-home")).toContainText("Passer A");
    await expect(page.getByTestId("bench-away")).toContainText("Nakamura");
    expect(await readIDB(page)).toEqual(mine);
    await shot(page, vp, "12-offline-reload-committed");
    await simulate(page);
    await waitDone(page);
    expect((await readResult(page)).seed).toContain("cp2:away:slot4:6");
    await browser.close();
  });
}

// ═══ F. Reduced motion: the same verdicts as stills, controls still usable ═══
for (const vp of VIEWPORTS) {
  test(`[${vp.name}] reduced motion: same result as the animation, drawn as a still`, async () => {
    // the animated result first
    const animated = await open(vp);
    await animated.page.getByRole("button", { name: /Hold/ }).click();
    await simulate(animated.page);
    await waitDone(animated.page);
    const reference = await readResult(animated.page);
    await animated.browser.close();

    const { browser, page } = await open(vp, { reducedMotion: "reduce" });
    await expect(page.getByText("reduced motion")).toBeVisible();
    await expect(page.locator("svg defs style")).toHaveCount(0);
    await expect(page.locator("svg .ghost-bob")).toHaveCount(0);
    await expect(page.locator("svg .aim-pulse")).toHaveCount(0);                    // no pulse, but the marker stays
    await expect(page.getByTestId("aim-marker")).toBeVisible();
    await expect(page.getByTestId("server-away")).toHaveAttribute("data-behind-end-line", "true");
    await shot(page, vp, "13-reduced-motion-aim");

    await page.getByRole("button", { name: /Hold/ }).click();
    const t0 = Date.now();
    await simulate(page);
    await expect(page.getByTestId("court")).toHaveAttribute("data-rally-stage", "done", { timeout: 1500 });
    expect(Date.now() - t0).toBeLessThan(1500);
    await expect(page.getByTestId("rally-ball")).toBeVisible();
    await expect(page.locator("[data-testid^=fx-]")).toBeVisible();
    const still = await readResult(page);
    expect(still).toEqual(reference);                                                // same verdict, finish, chips, score
    await shot(page, vp, "14-reduced-motion-result");

    const btn = page.getByRole("button", { name: "Replay this serve with the same seed" });
    expect((await btn.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await btn.click();
    await expect(page.getByTestId("court")).toHaveAttribute("data-rally-stage", "done");
    expect(await readResult(page)).toEqual(still);

    // the other server is a still too
    await changeSetup(page);
    await page.getByRole("button", { name: "We serve" }).click();
    await expect(page.getByTestId("server-home")).toHaveAttribute("data-behind-end-line", "true");
    await simulate(page);
    await expect(page.getByTestId("court")).toHaveAttribute("data-rally-stage", "done", { timeout: 1500 });
    await shot(page, vp, "15-reduced-motion-we-serve");
    await browser.close();
  });
}
