import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** Fails on serious or critical accessibility problems (WCAG 2.2 A/AA rules). */
export async function expectAccessible(page: Page, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const serious = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  const report = serious.map(
    (v) =>
      `${v.id} (${v.impact}): ${v.help} -> ${v.nodes
        .map((n) => n.target.join(" "))
        .slice(0, 3)
        .join(" | ")}`,
  );
  expect(report, `${label}: accessibility violations`).toEqual([]);
}

/** Creates a duel through the UI and returns its link. */
export async function createDuel(page: Page, word: string, clue = "") {
  await page.goto("/duel");
  await page.getByLabel("Your word").fill(word);
  if (clue) await page.getByLabel(/^Clue/).fill(clue);
  await page.getByRole("button", { name: "Create duel link" }).click();
  const link = await page.getByLabel("Duel link").inputValue();
  expect(link).toContain("/duel/");
  return link;
}

/** Waits until the game has loaded its first word. */
export async function waitForGame(page: Page) {
  await expect(page.getByRole("group", { name: "Letters" })).toBeVisible({ timeout: 20_000 });
}
