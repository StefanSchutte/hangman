import { expect, test } from "@playwright/test";
import { createDuel, waitForGame } from "./helpers";

test.describe("gameplay", () => {
  test("a friend's duel can be won using only the keyboard", async ({ page, browser }) => {
    const link = await createDuel(page, "lighthouse", "Ships love it");
    // The friend opens the link in their own browser (fresh cookies, same device type).
    const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = test.info().project.use;
    const friend = await browser.newContext({
      viewport,
      userAgent,
      deviceScaleFactor,
      isMobile,
      hasTouch,
    });
    const p = await friend.newPage();
    await p.goto(link);
    await waitForGame(p);
    await expect(p.getByText("Ships love it")).toBeVisible();
    await expect(p.getByText("10 letters")).toBeVisible();
    for (const letter of "LIGHTOUSE") await p.keyboard.press(letter);
    await expect(p.getByRole("heading", { name: /Solved!/ })).toBeVisible();
    await expect(p.locator("main")).toContainText("Solved!");
    await friend.close();
  });

  test("losing a classic game reveals the word and still earns a little XP", async ({ page }) => {
    await page.goto("/play?level=hard");
    await waitForGame(page);
    await page.getByRole("button", { name: /Solve it/ }).click();
    // Hard has 6 lives; each wrong whole-word guess costs 2.
    for (let i = 0; i < 3; i++) {
      await page.getByLabel("Guess the whole word").fill("zzzzzz");
      await page.getByRole("button", { name: "Solve", exact: true }).click();
      if (i < 2)
        await expect(page.getByRole("img", { name: `${4 - i * 2} of 6 lives left` })).toBeVisible();
    }
    await expect(page.getByRole("heading", { name: /Hanged/ })).toBeVisible();
    await expect(page.getByText("+10 XP")).toBeVisible();
    await expect(page.getByRole("button", { name: "Next word" })).toBeFocused();
  });

  test("the keyboard fits on screen without scrolling", async ({ page }) => {
    await page.goto("/play?level=medium");
    await waitForGame(page);
    const keys = page.getByRole("group", { name: "Letters" }).getByRole("button");
    const box = await keys.last().boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  });
});
