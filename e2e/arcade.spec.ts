import { test, expect, Page } from "@playwright/test";
import { readFileSync } from "fs";
import { join } from "path";

// Dino Quest (Themes menu). The mic is a generated tone, as in noise-mic.spec.ts,
// so the game hears Timr's real Voice bar readings. Timr's top-level consts are
// reached with eval, as in usage.spec.ts.
const GAME_FILE = "games/quiet-arcade.v1.js";
const QUIET = 0.001;
const LOUD = 0.5;
const SCORES = "classtimr-arcade-scores";

async function openTimr(page: Page, options: { gain?: number; theme?: string; saved?: object } = {}) {
  const { gain = QUIET, theme = "arcade", saved = null } = options;
  await page.addInitScript(
    ({ toneGain, startTheme, scores, key }) => {
      if (!sessionStorage.getItem("seeded")) {
        sessionStorage.setItem("seeded", "1");
        localStorage.setItem("classtimr-theme", startTheme);
        if (scores) localStorage.setItem(key, JSON.stringify(scores));
      }
      (window as any).__micRequests = 0;
      navigator.mediaDevices.getUserMedia = async () => {
        (window as any).__micRequests += 1;
        if (toneGain < 0) throw new DOMException("blocked", "NotAllowedError");
        const context = new AudioContext();
        const oscillator = context.createOscillator();
        const volume = context.createGain();
        volume.gain.value = toneGain;
        const destination = context.createMediaStreamDestination();
        oscillator.connect(volume).connect(destination);
        oscillator.start();
        (window as any).__toneVolume = volume;
        return destination.stream;
      };
    },
    { toneGain: gain, startTheme: theme, scores: saved, key: SCORES }
  );
  await page.goto("/timer");
}

const game = (page: Page) =>
  page.evaluate(() => {
    const arcade = (0, eval)("currentArcade()");
    if (!arcade) return null;
    return {
      screen: arcade.arc.screen as string, time: arcade.g.t as number, hearing: arcade.hearing as boolean,
      focus: arcade.focus as number, loud: arcade.g.loud as boolean, limit: arcade.cfg.limit as number,
      rows: arcade.rows() as { cls: string; ppm: number }[], result: arcade.arc.result, calm: arcade.calm as boolean,
    };
  });
const screen = async (page: Page) => (await game(page))?.screen;
const run = (page: Page, code: string) => page.evaluate((source) => void (0, eval)(source), code);

// Runs the clock down to its last moments instead of waiting a whole timer.
const finishTimer = (page: Page) => run(page, "timerStartedAt = Date.now() - timerStartValue + 600");
const skipResult = (page: Page) => run(page, "currentArcade().arc.t = 6.4");

async function playToEntry(page: Page) {
  await run(page, "applyDuration(60); startTimer()");
  await expect.poll(async () => (await game(page))?.time ?? 0, { timeout: 15000 }).toBeGreaterThan(4);
  await finishTimer(page);
  await expect.poll(() => screen(page)).toBe("timeup");
  await skipResult(page);
}

test("the game file and its font load once, and only after the theme is picked", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => { if (/quiet-arcade|press-start/.test(request.url())) asked.push(request.url()); });
  await openTimr(page, { theme: "space" });
  await page.waitForTimeout(800);
  expect(asked).toEqual([]);
  await expect(page.locator("#btn-arcade-scores")).toBeHidden();

  await page.locator("#island").hover();
  await page.locator("#theme-button").click();
  await page.locator("#theme-menu").getByText("Dino Quest").click();
  await expect.poll(() => screen(page)).toBe("attract");
  await run(page, "applyTheme('space'); applyTheme('arcade')");
  await page.waitForTimeout(500);
  expect(asked.filter((url) => url.endsWith(GAME_FILE))).toHaveLength(1);
  // The theme itself never asks for the microphone; starting a game does.
  expect(await page.evaluate(() => (window as any).__micRequests)).toBe(0);
});

test("the game follows the timer: start, pause, reset and zero", async ({ page }) => {
  await openTimr(page);
  await expect.poll(() => screen(page)).toBe("attract");
  await run(page, "applyDuration(60); startTimer()");
  await expect.poll(() => screen(page)).toBe("play");
  await expect.poll(async () => (await game(page))?.time ?? 0).toBeGreaterThan(1);

  await run(page, "pauseTimer()");
  await page.waitForTimeout(150);
  const paused = (await game(page))!.time;
  await page.waitForTimeout(600);
  expect((await game(page))!.time).toBe(paused);

  await run(page, "startTimer()");
  await expect.poll(async () => (await game(page))?.time ?? 0).toBeGreaterThan(paused);
  expect((await game(page))!.screen).toBe("play");

  // A new length while running is a new game.
  await run(page, "applyDuration(120)");
  await expect.poll(async () => (await game(page))?.time ?? 99).toBeLessThan(paused);

  await run(page, "resetTimer()");
  await expect.poll(() => screen(page)).toBe("attract");

  await run(page, "startTimer()");
  await expect.poll(() => screen(page)).toBe("play");
  await finishTimer(page);
  await expect.poll(() => screen(page)).toBe("timeup");
  await expect(page.locator("#time-display")).toHaveText("00:00");
});

test("Start turns the Voice bar on, quiet keeps the dino focused and loud doesn't", async ({ page }) => {
  await openTimr(page);
  await expect.poll(() => screen(page)).toBe("attract");
  await run(page, "applyDuration(600); startTimer()");
  await expect(page.locator("#btn-noise-bar")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await game(page))?.hearing).toBe(true);
  await page.waitForTimeout(1000);
  const quiet = (await game(page))!;
  expect(quiet.focus).toBeGreaterThan(0.9);
  expect(quiet.loud).toBe(false);

  await page.evaluate((gain) => ((window as any).__toneVolume.gain.value = gain), LOUD);
  await expect.poll(async () => (await game(page))?.loud, { timeout: 5000 }).toBe(true);
  await expect.poll(async () => (await game(page))?.focus ?? 1, { timeout: 5000 }).toBeLessThan(0.3);

  // The mic the game turned on goes off with it.
  await run(page, "applyTheme('space')");
  expect(await page.evaluate(() => (window as any).TimrNoise.isMicOn())).toBe(false);
  await expect(page.locator("body")).not.toHaveClass(/arcade/);
  await expect(page.locator("#arcade-layer")).toHaveCount(0);
});

test("the first pick says it is a game, once", async ({ page }) => {
  const intro = page.locator("#arcade-intro");
  const pick = async (name: string) => {
    await page.locator("#island").hover();
    await page.locator("#theme-button").click();
    await page.locator("#theme-menu button", { hasText: name }).click();
  };
  await openTimr(page, { theme: "space" });
  await expect(intro).toBeHidden();
  await pick("Dino Quest");
  await expect(intro).toBeVisible();
  await expect(page.locator("#arcade-intro-done")).toBeFocused();
  // The keyboard works the card, never the timer behind it.
  await page.keyboard.press("Enter");
  await expect(intro).toBeHidden();
  expect(await page.evaluate(() => (0, eval)("isRunning"))).toBe(false);

  await pick("Space Explorer");
  await pick("Dino Quest");
  await expect.poll(() => screen(page)).toBe("attract");
  await expect(intro).toBeHidden();

  await page.reload();
  await pick("Space Explorer");
  await pick("Dino Quest");
  await expect.poll(() => screen(page)).toBe("attract");
  await expect(intro).toBeHidden();
});

test("the mic goes off when the game ends, unless the teacher turned it on", async ({ page }) => {
  const micOn = () => page.evaluate(() => (window as any).TimrNoise.isMicOn());
  await openTimr(page);
  await expect.poll(() => screen(page)).toBe("attract");
  await run(page, "applyDuration(60); startTimer()");
  await expect.poll(micOn).toBe(true);
  await finishTimer(page);
  await expect.poll(() => screen(page)).toBe("timeup");
  expect(await micOn()).toBe(false);

  await page.locator("#island").hover();
  await page.locator("#btn-noise-bar").click();
  await expect.poll(micOn).toBe(true);
  await run(page, "applyDuration(60); startTimer()");
  await expect.poll(() => screen(page)).toBe("play");
  await run(page, "resetTimer()");
  await expect.poll(() => screen(page)).toBe("attract");
  expect(await micOn()).toBe(true);
});

test("in a quiet room the same game scores far more than in a loud one", async ({ page }) => {
  await openTimr(page);
  await expect.poll(() => screen(page)).toBe("attract");
  const totals = await page.evaluate(() => {
    const Game = (window as any).TimrArcade.Game;
    const host = { timer: () => ({}), noise: () => null, announce() {}, place() {}, gameStarted() {}, gameEnded() {}, start() {} };
    const play = (level: number) => {
      const arcade = new Game(host);
      let total = 0;
      for (let round = 0; round < 4; round++) {
        arcade.DEMO = 120;
        arcade.reset();
        arcade.feed = () => level;
        while (!arcade.g.over) arcade.update(1 / 30);
        total += arcade.g.score;
      }
      return total;
    };
    return { quiet: play(20), loud: play(85) };
  });
  expect(totals.quiet).toBeGreaterThan(totals.loud * 2);
});

test("a new high score takes a typed class name, flashes it, and survives a reload", async ({ page }) => {
  await openTimr(page);
  await expect.poll(() => screen(page)).toBe("attract");
  await playToEntry(page);
  await expect.poll(() => screen(page)).toBe("entry");

  // F and R are Timr's own shortcuts: here they are only letters.
  await page.keyboard.type("7fr");
  await page.keyboard.press("Backspace");
  expect(await page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
  await page.keyboard.press("Enter");
  await expect.poll(() => screen(page)).toBe("table");
  expect(await page.evaluate(() => (0, eval)("currentArcade().arc.newRow"))).toBe(0);
  expect((await game(page))!.rows.map((row) => row.cls)).toEqual(["7F"]);

  await page.reload();
  await expect.poll(() => screen(page)).toBe("attract");
  expect((await game(page))!.rows.map((row) => row.cls)).toEqual(["7F"]);
});

test("the letter buttons work with a mouse", async ({ page }) => {
  await openTimr(page);
  await expect.poll(() => screen(page)).toBe("attract");
  await playToEntry(page);
  await expect.poll(() => screen(page)).toBe("entry");
  await page.getByRole("button", { name: "Letter 1: next" }).click();
  await page.getByRole("button", { name: "Letter 1: next" }).click();
  await page.getByRole("button", { name: "Letter 2: back" }).click();
  await page.getByRole("button", { name: "Save class name" }).click();
  await expect.poll(() => screen(page)).toBe("table");
  expect((await game(page))!.rows[0].cls).toBe("B9");
});

test("with the mic blocked the game still plays but isn't ranked", async ({ page }) => {
  await openTimr(page, { gain: -1 });
  await expect.poll(() => screen(page)).toBe("attract");
  await playToEntry(page);
  await expect.poll(() => screen(page)).toBe("table");
  const state = (await game(page))!;
  expect(state.result.ranked).toBe(false);
  expect(state.rows).toEqual([]);
  await expect(page.locator("#noise-strip-note")).toContainText("mic is blocked");
});

test("Clear scores takes two presses and empties only the picked teacher", async ({ page }) => {
  const row = (cls: string, ppm: number) => ({ cls, ppm, score: ppm, mins: 1, date: "DEC 1" });
  await openTimr(page, { saved: { teacher: "Main", teachers: ["Main", "Room 12"], tables: { Main: [row("6B", 900)], "Room 12": [row("5A", 800)] } } });
  await expect.poll(() => screen(page)).toBe("attract");
  await page.locator("#island").hover();
  await page.locator("#btn-arcade-scores").click();
  await expect(page.locator("#arcade-rows")).toContainText("6B");
  await page.locator("#arcade-teacher").selectOption("Room 12");
  await expect(page.locator("#arcade-rows")).toContainText("5A");

  await page.locator("#arcade-clear").click();
  await expect(page.locator("#arcade-rows")).toContainText("5A");
  await page.locator("#arcade-clear").click();
  await expect(page.locator("#arcade-rows")).toHaveText("No scores yet");
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), SCORES);
  expect(saved.tables["Room 12"]).toEqual([]);
  expect(saved.tables.Main).toHaveLength(1);

  await page.locator("#arcade-new-teacher").fill("<b>Pat</b>");
  await page.getByRole("button", { name: "Add" }).click();
  await expect(page.locator("#arcade-teacher")).toHaveValue("<b>Pat</b>");
  // Space belongs to the dialog, not the timer behind it.
  await page.locator("#arcade-done").focus();
  await page.keyboard.press("Space");
  await expect(page.locator("#arcade-dialog")).toBeHidden();
  expect(await screen(page)).toBe("attract");
});

test("the noise arrow moves with the keyboard and is remembered", async ({ page }) => {
  await openTimr(page);
  await expect.poll(() => screen(page)).toBe("attract");
  await run(page, "applyDuration(600); startTimer()");
  const arrow = page.getByRole("slider", { name: "Noise limit" });
  await arrow.focus();
  await page.keyboard.press("ArrowUp");
  await expect(arrow).toHaveAttribute("aria-valuenow", "60");
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowUp");
  await expect(arrow).toHaveAttribute("aria-valuenow", "80");
  await page.reload();
  await expect.poll(async () => (await game(page))?.limit).toBe(80);
});

test("under reduced motion the game plays its calm version", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openTimr(page);
  await expect.poll(async () => (await game(page))?.calm).toBe(true);
  await run(page, "applyDuration(60); startTimer()");
  await expect.poll(async () => (await game(page))?.time ?? 0).toBeGreaterThan(1);
  const steady = await page.evaluate(async () => {
    const seen = new Set();
    for (let i = 0; i < 12; i++) {
      seen.add((0, eval)("currentArcade().blink(2)"));
      await new Promise((resolve) => setTimeout(resolve, 70));
    }
    return seen.size;
  });
  expect(steady).toBe(1);
  // Other themes still hold still.
  await run(page, "applyTheme('space')");
  expect(await page.evaluate(() => (0, eval)("animationId"))).toBeNull();
});

test("the stopwatch, clock and Voice level keep Timr's own layout over the game", async ({ page }) => {
  await openTimr(page);
  await expect(page.locator("body")).toHaveClass(/arcade-on/);
  for (const mode of ["stopwatch", "clock", "noise"]) {
    await run(page, `switchMode('${mode}')`);
    await expect(page.locator("body")).not.toHaveClass(/arcade-on/);
    await expect(page.locator("#arcade-layer")).toBeHidden();
  }
  await run(page, "switchMode('timer')");
  await expect(page.locator("body")).toHaveClass(/arcade-on/);
});

test("score table maths, and damaged saved scores are cleaned up", async ({ page }) => {
  await openTimr(page);
  await expect.poll(() => screen(page)).toBe("attract");
  const result = await page.evaluate(() => {
    const { scores } = (window as any).TimrArcade;
    const ten = Array.from({ length: 10 }, (_, index) => ({ cls: "X" + index, ppm: 1000 - index }));
    return {
      pace: [scores.perMinute(500, 30), scores.perMinute(-5, 30), scores.perMinute(5, 0)],
      qualifies: [scores.qualifies([], 1), scores.qualifies([], 0), scores.qualifies(ten, 991), scores.qualifies(ten, 992)],
      inserted: scores.insert(ten, { cls: "NEW", ppm: 995.5 }).map((row: any) => row.cls),
      broken: [null, "x", { teachers: [3, " "] }, { teachers: ["A"], tables: { A: [null, { cls: "1", ppm: "9" }, { cls: "LONG", ppm: 5 }] } }].map((value) => scores.clean(value)),
    };
  });
  expect(result.pace).toEqual([1000, 0, 0]);
  expect(result.qualifies).toEqual([true, false, false, true]);
  expect(result.inserted).toHaveLength(10);
  expect(result.inserted[5]).toBe("NEW");
  expect(result.broken.slice(0, 3).map((store: any) => store.teacher)).toEqual(["Main", "Main", "Main"]);
  expect(result.broken[3].tables.A.map((row: any) => row.cls)).toEqual(["LON"]);
});

test("the game makes no sound, opens no mic, sends nothing, and ships in the image", () => {
  const source = readFileSync(join(__dirname, "..", GAME_FILE), "utf8");
  expect(source).not.toMatch(/getUserMedia|AudioContext|new Audio|fetch\(|XMLHttpRequest|sendBeacon|WebSocket/);
  expect(readFileSync(join(__dirname, "..", "Dockerfile"), "utf8")).toContain(`COPY ${GAME_FILE} `);
});
