import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  workers: 1,
  use: {
    baseURL: process.env.E2E_URL ?? "http://127.0.0.1:5173",
    ignoreHTTPSErrors: true,
    launchOptions: {
      executablePath: process.env.E2E_CHROME,
      args: process.env.E2E_ALLOW_LOCAL_CERT === "1" ? ["--ignore-certificate-errors"] : [],
    },
  },
});
