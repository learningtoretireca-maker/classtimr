import { test, expect, BrowserContext, Page } from "@playwright/test";
import { readFileSync } from "fs";
import { join } from "path";

// Settings saved at timr.classhelpr.com arriving at classhelpr.com/timer.
// Both real addresses are answered from this folder, so the browser applies its
// real rules between two different websites. The content policies are the ones
// nginx sends. The daily count is answered here too: nothing leaves the machine.
const OLD = "https://timr.classhelpr.com";
const NEW = "https://classhelpr.com";
declare const currentTheme: string; // index.html
const root = join(__dirname, "..");
const read = (file: string) => readFileSync(join(root, file));
const policyIn = (file: string) => read(file).toString().match(/Content-Security-Policy "([^"]+)"/)![1];

const TYPES: Record<string, string> = { js: "text/javascript", html: "text/html", woff2: "font/woff2", png: "image/png", ico: "image/x-icon" };

type Site = { counted: string[]; asks: () => number };

async function serveBothAddresses(context: BrowserContext, options: { oldIsDown?: () => boolean; realEnd?: boolean } = {}): Promise<Site> {
  const counted: string[] = [];
  let asks = 0;
  await context.route(`${NEW}/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    const file = path === "/timer" ? "index.html" : path.replace(/^\/timer\//, "");
    try {
      return route.fulfill({
        body: file === "index.html" && !options.realEnd ? read(file).toString().replace(ENDS, 'data-ends="2099-01-01"') : read(file),
        contentType: TYPES[file.split(".").pop()!],
        headers: { "Content-Security-Policy": policyIn("security-headers.conf") },
      });
    } catch {
      return route.fulfill({ status: 404, body: "" });
    }
  });
  await context.route(`${OLD}/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path !== "/carry-over") return route.fulfill({ body: "<p>old</p>", contentType: "text/html" });
    asks += 1;
    if (options.oldIsDown?.()) return route.abort();
    return route.fulfill({
      body: read("carry-over.html"),
      contentType: "text/html",
      headers: { "Content-Security-Policy": policyIn("nginx.conf") },
    });
  });
  await context.route("**/rest/v1/rpc/bump_suite_usage", (route) => {
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    counted.push(route.request().postDataJSON().p_event);
    return route.fulfill({ body: "true", contentType: "application/json", headers: cors });
  });
  return { counted, asks: () => asks };
}

async function saveAt(page: Page, address: string, items: Record<string, string>) {
  await page.goto(address);
  await page.evaluate((all) => Object.entries(all).forEach(([key, value]) => localStorage.setItem(key, value)), items);
}

const readNow = (page: Page, key: string) => page.evaluate((name) => localStorage.getItem(name), key);
// Arrived settings reload the page, which can cut a read short: read again.
async function saved(page: Page, key: string) {
  try {
    return await readNow(page, key);
  } catch {
    await page.waitForLoadState("load");
    return readNow(page, key);
  }
}
// The day the old address ends is real in the page; most tests here are about
// before it, whatever day they run on.
const ENDS = 'data-ends="2027-02-01T00:00:00-07:00"';
const STATE = "classhelpr-carry-over:classtimr";
const isDone = (page: Page) =>
  expect.poll(() => saved(page, STATE).catch(() => null), { timeout: 12000 }).toBe("done");

const SCORES = JSON.stringify({ teacher: "Main", teachers: ["Main"], tables: { Main: [] } });
const NOISE = JSON.stringify({ yellowAt: 33, redAt: 66 });

test("a teacher's theme, noise settings and scores are there on the first visit", async ({ context, page }) => {
  const site = await serveBothAddresses(context);
  await saveAt(page, `${OLD}/saved`, {
    "classtimr-theme": "koi", "classtimr-noise": NOISE, "classtimr-arcade-scores": SCORES, "someone-elses": "secret",
  });
  await page.goto(`${NEW}/timer`);
  await isDone(page);
  // The theme on screen, not just the saved one.
  await expect.poll(() => page.evaluate(() => currentTheme).catch(() => null)).toBe("koi");
  expect(await saved(page, "classtimr-arcade-scores")).toBe(SCORES);
  expect(JSON.parse((await saved(page, "classtimr-noise"))!)).toMatchObject({ yellowAt: 33, redAt: 66 });
  expect(await saved(page, "someone-elses")).toBeNull();
  await expect(page.locator("#carry-over-note")).toBeHidden();

  // Copied, not moved, and asked for once.
  await page.goto(`${NEW}/timer`);
  await page.waitForTimeout(500);
  expect(site.asks()).toBe(1);
  await page.goto(`${OLD}/saved`);
  expect(await saved(page, "classtimr-theme")).toBe("koi");
});

test("something already saved at the new address is never replaced", async ({ context, page }) => {
  await serveBothAddresses(context);
  await saveAt(page, `${OLD}/saved`, { "classtimr-theme": "koi", "classtimr-arcade-scores": SCORES });
  await saveAt(page, `${NEW}/timer/icon.png`, { "classtimr-theme": "space" });
  await page.goto(`${NEW}/timer`);
  await isDone(page);
  expect(await saved(page, "classtimr-theme")).toBe("space");
  expect(await saved(page, "classtimr-arcade-scores")).toBe(SCORES);
});

test("a browser is counted once, not twice, on the day it moves", async ({ context, page }) => {
  const site = await serveBothAddresses(context);
  await saveAt(page, `${OLD}/saved`, { "classtimr-theme": "koi" });
  // Already counted today at the old address.
  await page.goto(`${NEW}/timer/og.png`);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Edmonton", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  await saveAt(page, `${OLD}/saved`, { "classtimr:usage": JSON.stringify({ day: today, month: today.slice(0, 7) }) });
  await page.goto(`${NEW}/timer`);
  await isDone(page);
  // The week wasn't noted, so that one, and only that one, is still to count.
  await expect.poll(() => site.counted).toEqual(["active-week"]);
});

test("a new teacher with nothing saved is counted once, with no reload", async ({ context, page }) => {
  const site = await serveBothAddresses(context);
  let loads = 0;
  page.on("load", () => { loads += 1; });
  await page.goto(`${NEW}/timer`);
  await isDone(page);
  await expect.poll(() => [...site.counted].sort()).toEqual(["active-day", "active-month", "active-week"]);
  await page.waitForTimeout(300);
  expect(loads).toBe(1);
  expect(site.counted).toHaveLength(3);
});

test("no answer: Timer works, says so, and gets everything next visit", async ({ context, page }) => {
  let down = true;
  const site = await serveBothAddresses(context, { oldIsDown: () => down });
  await saveAt(page, `${OLD}/saved`, { "classtimr-noise": NOISE, "classtimr-theme": "koi" });
  await page.goto(`${NEW}/timer`);
  await expect(page.locator("#carry-over-note")).toBeVisible({ timeout: 12000 });
  await page.getByRole("button", { name: "OK", exact: true }).click();
  await expect(page.locator("#carry-over-note")).toBeHidden();
  await page.locator("#island").hover();
  await page.locator("#btn-play").click();
  await expect(page.locator("#island-label")).toHaveText("Timer · Running");
  await expect.poll(() => site.counted).toContain("timer-started-preset");
  expect(await saved(page, STATE)).not.toBe("done");

  down = false;
  await page.goto(`${NEW}/timer`);
  await isDone(page);
  expect(JSON.parse((await saved(page, "classtimr-noise"))!)).toMatchObject({ yellowAt: 33, redAt: 66 });
  expect(await saved(page, "classtimr-theme")).toBe("koi");
});

test("a timer already running isn't reloaded out from under the class", async ({ context, page }) => {
  await serveBothAddresses(context);
  let letAnswer = () => {};
  const held = new Promise<void>((resolve) => { letAnswer = resolve; });
  await saveAt(page, `${OLD}/saved`, { "classtimr-theme": "koi" });
  await context.route(`${OLD}/carry-over`, async (route) => { await held; await route.fallback(); });
  await page.goto(`${NEW}/timer`, { waitUntil: "commit" });
  await page.locator("#btn-play").click();
  letAnswer();
  await isDone(page);
  await expect(page.locator("#island-label")).toHaveText("Timer · Running");
  expect(await saved(page, "classtimr-theme")).toBe("koi");
});

test("another website learns nothing from the carry-over page", async ({ context, page }) => {
  await serveBothAddresses(context);
  await saveAt(page, `${OLD}/saved`, { "classtimr-theme": "koi" });
  for (const stranger of ["https://example.com", "https://mapr.classhelpr.com"]) {
    await context.route(`${stranger}/**`, (route) => route.fulfill({ body: "<body></body>", contentType: "text/html" }));
    await page.goto(`${stranger}/`);
    // Framed, then as a window of its own, which no framing rule covers.
    const heard = await page.evaluate(async (target) => {
      const answers: unknown[] = [];
      window.addEventListener("message", (event) => answers.push(event.data));
      const frame = document.createElement("iframe");
      frame.src = target;
      document.body.append(frame);
      const popup = window.open(target);
      for (let i = 0; i < 10; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        frame.contentWindow?.postMessage({ type: "classhelpr-carry-over:ask" }, "*");
        popup?.postMessage({ type: "classhelpr-carry-over:ask" }, "*");
      }
      popup?.close();
      return answers;
    }, `${OLD}/carry-over`);
    expect(heard).toEqual([]);
  }
});

const MOVED_NOTE = "classhelpr-moved-note:classtimr";

/** A browser whose things came over before this visit, on a day in January 2027. */
async function returningVisitor(context: BrowserContext, page: Page, day = "2027-01-15T10:00:00") {
  await serveBothAddresses(context);
  await page.clock.setFixedTime(new Date(day));
  await saveAt(page, `${NEW}/nothing-here`, { [STATE]: "done" });
  await page.goto(`${NEW}/timer`);
}

test("a returning browser is told the old link is ending, until Got it", async ({ context, page }) => {
  await returningVisitor(context, page);
  const note = page.locator("#moved-note");
  await expect(note).toContainText("Still using timr.classhelpr.com? That link stops working after January 31, 2027.");
  await note.getByRole("button", { name: "Got it" }).click();
  await expect(note).toBeHidden();
  await page.reload();
  await expect(page.locator("#island").first()).toBeVisible();
  await expect(note).toBeHidden();
});

test("the note is gone once the old link is", async ({ context, page }) => {
  await returningVisitor(context, page, "2027-02-01T08:00:00");
  await expect(page.locator("#island").first()).toBeVisible();
  await expect(page.locator("#moved-note")).toBeHidden();
});

test("a browser arriving now has just seen the notice, so never gets the note", async ({ context, page }) => {
  await serveBothAddresses(context);
  await page.clock.setFixedTime(new Date("2027-01-15T10:00:00"));
  await page.goto(`${NEW}/timer`);
  await isDone(page);
  await page.reload();
  expect(await saved(page, MOVED_NOTE)).toBe("seen");
  await expect(page.locator("#moved-note")).toBeHidden();
});

test("the note steps aside while the timer runs", async ({ context, page }) => {
  await returningVisitor(context, page);
  await expect(page.locator("#moved-note")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(page.locator("#moved-note")).toBeHidden();
});

test("the old address is asked until the last minute of January 31, and never after", async ({ browser }) => {
  for (const [moment, asks] of [["2027-01-31T23:59:00-07:00", 1], ["2027-02-01T00:00:00-07:00", 0]] as const) {
    const context = await browser.newContext();
    const page = await context.newPage();
    const site = await serveBothAddresses(context, { realEnd: true });
    await page.clock.setFixedTime(new Date(moment));
    await saveAt(page, `${OLD}/saved`, { "classtimr-theme": "koi" });
    await page.goto(`${NEW}/timer`);
    await expect(page.locator("#island").first()).toBeVisible();
    if (asks) await isDone(page);
    else await page.waitForTimeout(500);
    expect(site.asks()).toBe(asks);
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(page.locator("#carry-over-note:visible")).toHaveCount(0);
    await context.close();
  }
});
