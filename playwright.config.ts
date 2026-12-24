import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: "html",
  use: {
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "dev",
      use: {
        ...devices["Desktop Chrome"],
        baseURL: "http://localhost:8080",
      },
    },
    // Safari's engine, for the one feature that leans on how a browser keeps
    // each address's storage apart.
    {
      name: "safari",
      testMatch: /carry-over\.spec\.ts/,
      use: { ...devices["Desktop Safari"], baseURL: "http://localhost:8080" },
    },
    {
      name: "prod",
      // These answer for both live addresses themselves, so they'd prove nothing live.
      testIgnore: /(carry-over)\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        baseURL: "https://classhelpr.com",
      },
    },
  ],
  webServer: {
    command: "npx serve -l 8080 .",
    url: "http://localhost:8080/timer",
    reuseExistingServer: !process.env.CI,
  },
});
