import { expect, test } from "@playwright/test";
import { expectAccessible, waitForGame } from "./helpers";

test.describe("pages", () => {
  for (const path of ["/", "/settings", "/duel", "/leaderboard", "/me", "/account", "/practice"]) {
    test(`${path} renders with no serious accessibility issues`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator("main").first()).toBeVisible();
      await page.waitForLoadState("networkidle");
      await expectAccessible(page, path);
    });
  }

  test("a game page has no serious accessibility issues", async ({ page }) => {
    await page.goto("/play?level=easy");
    await waitForGame(page);
    await expectAccessible(page, "/play");
  });

  test("nothing overflows sideways on this screen size", async ({ page }) => {
    for (const path of ["/", "/me", "/leaderboard"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });

  test("settings persist across reloads and apply the theme", async ({ page }) => {
    await page.goto("/settings");
    await page.getByText("Night print", { exact: true }).click();
    await page.getByText("A to Z", { exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.goto("/play?level=easy");
    await waitForGame(page);
    // A to Z layout: the first key is A, not Q.
    const keys = page.getByRole("group", { name: "Letters" }).getByRole("button");
    await expect(keys.first()).toHaveAccessibleName(/^A/);
  });

  test("the app is installable: manifest, icons and a no-cache service worker", async ({
    request,
  }) => {
    const manifest = await (await request.get("/manifest.webmanifest")).json();
    expect(manifest).toMatchObject({
      name: "Lexicon Gallows",
      display: "standalone",
      start_url: "/",
    });
    for (const icon of manifest.icons as { src: string }[]) {
      const res = await request.get(icon.src);
      expect(res.status(), icon.src).toBe(200);
      expect(res.headers()["content-type"]).toContain("image/png");
    }
    const sw = await request.get("/sw.js");
    expect(sw.headers()["cache-control"]).toContain("no-cache");
  });
});
