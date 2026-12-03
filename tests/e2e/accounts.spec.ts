import { expect, test } from "@playwright/test";
import { createDuel, waitForGame } from "./helpers";

test.describe("progression and optional accounts", () => {
  test("a guest earns progress and a nickname, and keeps it all after signing up", async ({
    page,
  }) => {
    // Win a duel as a guest: counts as played and won, and unlocks "Duelist".
    const link = await createDuel(page, "otter");
    await page.goto(link);
    await waitForGame(page);
    for (const l of "OTER") await page.keyboard.press(l);
    await expect(page.getByRole("heading", { name: /Solved!/ })).toBeVisible();

    await page.goto("/me");
    await expect(page.getByText(/You're playing as a guest/)).toBeVisible();
    await expect(page.getByText("Duelist")).toBeVisible();
    const nickname = `E2E ${test.info().project.name} ${Date.now() % 100000}`;
    await page.getByRole("textbox", { name: "Leaderboard name" }).fill(nickname);
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(/Saved\. You're/)).toBeVisible();

    await page.goto("/leaderboard");
    await page.getByRole("tab", { name: "All-time XP" }).click();
    await expect(page.getByRole("tab", { name: "All-time XP" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    await page.goto("/account?mode=sign-up");
    const email = `e2e-${Date.now()}-${test.info().project.name}@example.test`;
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("e2e-password-123");
    await page.locator("form").getByRole("button", { name: "Create account" }).click();
    await page.waitForURL("**/me");
    await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();
    await expect(page.getByText(nickname).first()).toBeVisible();
    await expect(page.getByText("Duelist")).toBeVisible();

    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByText(/You're playing as a guest/)).toBeVisible();
  });

  test("a wrong password gets a clear message", async ({ page }) => {
    await page.goto("/account");
    await page.getByLabel("Email").fill("nobody@example.test");
    await page.getByLabel("Password").fill("not-the-password");
    await page.locator("form").getByRole("button", { name: "Sign in" }).click();
    // Scoped to the form: Next.js adds its own (empty) route-announcer alert to every page.
    await expect(page.locator("form").getByRole("alert")).toContainText(/don't match|invalid/i);
  });
});
