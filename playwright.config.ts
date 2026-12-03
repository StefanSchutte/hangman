import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests against a real production build (`next build && next start`).
 * Locally they use your installed Chrome (no browser download); CI installs Chromium.
 */
const PORT = 3100;
const CI = !!process.env.CI;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    ...(CI ? {} : { channel: "chrome" }),
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], ...(CI ? {} : { channel: "chrome" }) },
    },
    { name: "mobile", use: { ...devices["Pixel 7"], ...(CI ? {} : { channel: "chrome" }) } },
  ],
  webServer: {
    command: CI ? `npx next start -p ${PORT}` : `npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    timeout: 240_000,
    reuseExistingServer: !CI,
    env: {
      // A production build with test-only settings: no AI calls (no quota spent), a test
      // secret for daily/duel/accounts, in-memory accounts, and no Redis (in-memory store).
      GAME_SECRET: "e2e-test-secret-e2e-test-secret-e2e-test",
      E2E_MEMORY_DB: "1",
      APP_HOSTS: `localhost:${PORT}`,
      GEMINI_API_KEY: "",
      GROQ_API_KEY: "",
      UPSTASH_REDIS_REST_URL: "",
      UPSTASH_REDIS_REST_TOKEN: "",
      KV_REST_API_URL: "",
      KV_REST_API_TOKEN: "",
      DATABASE_URL: "",
      POSTGRES_URL: "",
    },
  },
});
