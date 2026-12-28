import { defineConfig } from "@playwright/test";
import { randomUUID } from "node:crypto";

process.env.OVERVIEW_TEST_PASSWORD ??= randomUUID();
const baseURL = "http://127.0.0.1:19705";

export default defineConfig({
  testDir: "tests",
  workers: 1,
  use: { baseURL, launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } },
  webServer: [
    {
      command: "cd .. && PYTHONPATH=src:tests:. python3 web/tests/server.py",
      url: baseURL + "/api/health",
      stderr: "ignore",
    },
    { command: "bun run dev --port 15173 --strictPort", url: "http://127.0.0.1:15173/ui/" },
  ],
});
