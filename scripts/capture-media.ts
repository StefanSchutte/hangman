/**
 * Captures the README screenshots and the demo GIF from a running production build.
 *
 *   npm run build && npx next start -p 3100   (with GAME_SECRET set), then
 *   npm run media:capture
 *
 * Writes docs/screenshots/*.png and docs/demo.gif. Uses a duel with a known word so the shots
 * are reproducible (the real game never reveals its word to the browser).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, devices, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { GIFEncoder, applyPalette, quantize } from "gifenc";
import { PNG } from "pngjs";

const BASE = process.env.BASE ?? "http://localhost:3100";
const OUT = join(process.cwd(), "docs", "screenshots");
mkdirSync(OUT, { recursive: true });

type Kind = "desktop" | "mobile";
type Theme = "light" | "dark";

async function context(browser: Browser, kind: Kind, theme: Theme, scale = 2) {
  const ctx =
    kind === "mobile"
      ? await browser.newContext({ ...devices["Pixel 7"], deviceScaleFactor: scale })
      : await browser.newContext({
          viewport: { width: 1280, height: 800 },
          deviceScaleFactor: scale,
        });
  await ctx.addInitScript((t) => {
    localStorage.setItem("hm:settings", JSON.stringify({ theme: t, sound: false, haptics: false }));
  }, theme);
  return ctx;
}

async function shot(page: Page, name: string) {
  await page.waitForTimeout(600); // let animations settle
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  console.log(`  ✓ ${name}.png`);
}

async function createDuel(page: Page, word: string, clue: string) {
  await page.goto(`${BASE}/duel`);
  await page.getByLabel("Your word").fill(word);
  await page.getByLabel(/^Clue/).fill(clue);
  await page.getByLabel(/^Your name/).fill("Sam");
  await page.getByRole("button", { name: "Create duel link" }).click();
  return page.getByLabel("Duel link").inputValue();
}

async function waitForGame(page: Page) {
  await page.getByRole("group", { name: "Letters" }).waitFor({ timeout: 20_000 });
}

/** Wins a classic game by taking hints until the word is complete (shows clue + example). */
async function winWithHints(page: Page) {
  for (let i = 0; i < 25; i++) {
    if (await page.getByRole("heading", { name: /Solved!/ }).isVisible()) return;
    const hint = page.getByRole("button", { name: /^Hint/ });
    if (await hint.isEnabled().catch(() => false)) await hint.click();
    await page.waitForTimeout(900);
  }
}

async function screenshots(browser: Browser) {
  // Home
  for (const [kind, theme] of [
    ["desktop", "dark"],
    ["mobile", "light"],
  ] as [Kind, Theme][]) {
    const ctx = await context(browser, kind, theme);
    const page = await ctx.newPage();
    await page.goto(BASE);
    await shot(page, `home-${kind}-${theme}`);
    await ctx.close();
  }

  // A duel in progress (desktop light, mobile dark)
  for (const [kind, theme] of [
    ["desktop", "light"],
    ["mobile", "dark"],
  ] as [Kind, Theme][]) {
    const ctx = await context(browser, kind, theme);
    const page = await ctx.newPage();
    const link = await createDuel(page, "lighthouse", "Ships love it");
    if (kind === "mobile") await shot(page, "duel-created-mobile-dark");
    await page.goto(link);
    await waitForGame(page);
    for (const l of "LIGQTX") {
      await page.keyboard.press(l);
      await page.waitForTimeout(250);
    }
    await shot(page, `game-${kind}-${theme}`);
    await ctx.close();
  }

  // Classic game: hints, then the result card with XP and achievements
  {
    const ctx = await context(browser, "mobile", "light");
    const page = await ctx.newPage();
    await page.goto(`${BASE}/play?level=easy`);
    await waitForGame(page);
    for (let i = 0; i < 3; i++) {
      await page.getByRole("button", { name: /^Hint/ }).click();
      await page.waitForTimeout(1500);
    }
    await shot(page, "hints-mobile-light");
    await winWithHints(page);
    await page.getByRole("heading", { name: /Solved!/ }).scrollIntoViewIfNeeded();
    await shot(page, "result-mobile-light");

    // Stats + leaderboard for the same player
    await page.goto(`${BASE}/me`);
    await page.getByRole("textbox", { name: "Leaderboard name" }).fill("Lexi");
    await page.getByRole("button", { name: "Save" }).click();
    await page.waitForTimeout(800);
    await page.goto(`${BASE}/me`);
    await page.getByRole("heading", { name: /^Level/ }).waitFor();
    await shot(page, "stats-mobile-light");
    await page.goto(`${BASE}/leaderboard`);
    await page.getByRole("tab", { name: "All-time XP" }).click();
    await page.getByText("Lexi").first().waitFor();
    await shot(page, "leaderboard-mobile-light");
    await ctx.close();
  }

  // Settings
  {
    const ctx = await context(browser, "mobile", "dark");
    const page = await ctx.newPage();
    await page.goto(`${BASE}/settings`);
    await page.getByRole("heading", { name: "Settings" }).waitFor();
    await shot(page, "settings-mobile-dark");
    await ctx.close();
  }
}

/** A short GIF of a duel being solved on a phone. */
async function demoGif(browser: Browser) {
  const ctx: BrowserContext = await context(browser, "mobile", "dark", 1);
  const page = await ctx.newPage();
  const link = await createDuel(page, "puzzle", "You're solving one right now");
  await page.goto(link);
  await waitForGame(page);
  await page.waitForTimeout(600);

  const frames: { png: Buffer; delay: number }[] = [];
  const grab = async (delay: number) => {
    await page.waitForTimeout(450);
    frames.push({ png: await page.screenshot(), delay });
  };
  await grab(1400);
  for (const letter of "EAZRUPL") {
    await page.keyboard.press(letter);
    await grab(letter === "L" ? 3500 : 750);
  }
  await ctx.close();

  const gif = GIFEncoder();
  for (const { png, delay } of frames) {
    const { data, width, height } = PNG.sync.read(png);
    const rgba = new Uint8Array(data.buffer, data.byteOffset, data.length);
    const palette = quantize(rgba, 96);
    gif.writeFrame(applyPalette(rgba, palette), width, height, { palette, delay });
  }
  gif.finish();
  const file = join(process.cwd(), "docs", "demo.gif");
  writeFileSync(file, gif.bytes());
  console.log(
    `  ✓ demo.gif (${frames.length} frames, ${Math.round(gif.bytes().length / 1024)} KB)`,
  );
}

async function main() {
  const browser = await chromium.launch(process.env.CI ? {} : { channel: "chrome" });
  try {
    console.log(`[media] capturing from ${BASE}`);
    await screenshots(browser);
    await demoGif(browser);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error("[media] failed:", err);
  process.exit(1);
});
