import { expect, test } from "@playwright/test";

test("offline: the app falls back to practice mode, which is playable", async ({
  page,
  context,
}) => {
  await page.goto("/");
  // Wait for the service worker to install and take control of the page.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 15_000 })
    .toBe(true);

  await context.setOffline(true);
  try {
    await page.goto("/play?level=easy");
    await expect(page.getByText("Practice", { exact: true })).toBeVisible();
    await expect(page.getByText(/You're offline/)).toBeVisible();
    const keys = page.getByRole("group", { name: "Letters" });
    await expect(keys).toBeVisible();
    await keys.getByRole("button", { name: /^E/ }).click();
    await expect(keys.getByRole("button", { name: /^E,/ })).toBeDisabled();
  } finally {
    await context.setOffline(false);
  }
});
