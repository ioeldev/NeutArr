import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  const login = await page.request.post("/api/auth/login", {
    data: { username: "reviewer", password: process.env.OVERVIEW_TEST_PASSWORD },
  });
  expect(login.ok()).toBe(true);
  await page.route("**/*", (route) =>
    new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort(),
  );
});

test("login opens the compact Overview and legacy home remains accessible", async ({ page, context }) => {
  await context.clearCookies();
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  const password = process.env.OVERVIEW_TEST_PASSWORD;
  if (!password) throw new Error("Missing browser fixture password");

  await page.locator("#username").fill("reviewer");
  await page.locator("#password").fill(password);
  await page.locator("#loginButton").click();
  await expect(page).toHaveURL(/\/ui\/#home$/);
  await expect(page.getByRole("table", { name: "Activity by profile" })).toBeVisible();
  await page.getByRole("link", { name: "Legacy UI" }).click();
  await expect(page.locator("#homeSection")).toBeVisible();
  await page.reload();
  await expect(page.locator("#homeSection")).toBeVisible();
  await page.getByRole("link", { name: "Overview", exact: true }).click();
  await expect(page).toHaveURL(/\/ui\/#home$/);
  await page.goBack();
  await expect(page.locator("#homeSection")).toBeVisible();
});

test("loads authenticated read-only data, refreshes and fits all widths", async ({ page }, info) => {
  const unexpected: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (
      request.method() !== "GET" ||
      (path.startsWith("/api/") &&
        ![
          "/api/profiles",
          "/api/profiles/radarr",
          "/api/activity/radarr",
          "/api/cycles",
          "/api/hourly-caps",
          "/api/version",
          "/api/status/radarr",
          "/api/status/sonarr",
        ].includes(path))
    )
      unexpected.push(path);
  });
  await page.goto("/");
  await expect(page).toHaveURL(/\/ui\/#home$/);
  await expect(page.getByText("Activity trend")).toBeVisible();
  await expect(page.getByText("25 / 100")).toBeVisible();
  await expect(page.locator("h1")).toHaveCount(1);
  const response = await page.reload();
  expect(response?.headers()["cache-control"]).toContain("no-cache");
  const refresh = page.getByRole("button", { name: "Refresh overview" });
  await expect(refresh).toBeEnabled();
  await Promise.all([page.waitForResponse("**/api/activity/radarr?*"), refresh.click()]);
  await expect(refresh).toBeEnabled();

  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByText("Everything Everywhere All at Once")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: info.outputPath(width + ".png"), fullPage: true });
  }
  expect(unexpected).toEqual([]);
});

test("keyboard picker preserves exact instance names, window and history", async ({ page }) => {
  await page.goto("/ui/#home");
  await page.getByText("7 days").click();
  await expect(page.locator("dd").first()).toHaveText("483");
  const picker = page.getByLabel(/^Radarr connection/);
  await picker.press("Enter");
  await page.getByLabel("Search Radarr connection").fill("Archive");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/This connection is disabled/)).toBeVisible();
  await expect(page.getByText("No attempts recorded in the last 7 days.")).toBeVisible();
  await expect(page.locator("dd").last()).toHaveText("—");
  await page.reload();
  await expect(page.getByText("No attempts recorded in the last 7 days.")).toBeVisible();
  await page.goBack();
  await expect(page.locator("dd").first()).toHaveText("483");
  await page.goBack();
  await expect(page.locator("dd").first()).toHaveText("480");
  await page.goForward();
  await expect(page.locator("dd").first()).toHaveText("483");
  await picker.press("Enter");
  await page.keyboard.press("Escape");
  await expect(picker).toBeFocused();
});

test("sidebar supports resizing and the mobile drawer returns focus", async ({ page }) => {
  await page.goto("/ui/");
  const slider = page.getByRole("separator");
  await slider.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuenow", "248");
  await page.setViewportSize({ width: 320, height: 740 });
  const open = page.getByLabel("Open navigation");
  await open.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await open.click();
  await page.getByRole("link", { name: "Search profiles" }).click();
  await expect(page.locator("#sp-content")).toBeVisible();
});

test("a movie opens legacy details at the selected window without searching", async ({ page }) => {
  await page.goto("/ui/#home");
  await page.getByText("7 days").click();
  await page.getByRole("link", { name: /Arrival/ }).click();
  await expect(page.locator("#sa-days")).toHaveValue("7");
  await expect(page.locator("#sa-dialog")).toBeVisible();
  await expect(page.locator("#sa-title")).toContainText("Arrival");
  await page.goto("/#activity");
  await expect(page.locator("#sa-rows")).toContainText("Arrival");
  await expect(page.locator("#sa-dialog")).toBeHidden();
});

test("unavailable hourly counts, truncated activity and missing history are explicit", async ({ page }) => {
  await page.route("**/api/hourly-caps", (route) => route.fulfill({ status: 503 }));
  await page.route("**/api/activity/radarr?*", async (route) => {
    const response = await route.fetch();
    const activity = await response.json();
    await route.fulfill({
      json: { ...activity, truncated: true, warnings: ["Radarr history unavailable."] },
    });
  });
  await page.goto("/ui/");
  await expect(page.getByText(/latest 5,000/)).toBeVisible();
  await expect(page.locator("dd").nth(1)).toHaveText("—");
  const breakdown = page.getByRole("table", { name: "Activity by profile" });
  await expect(breakdown.getByRole("cell", { name: "—" })).toHaveCount(5);
  await expect(page.getByText("Unavailable", { exact: true })).toHaveCount(2);
  await expect(page.locator("dd").first()).toHaveText("480");
  await page.route("**/api/activity/radarr?*", (route) => route.fulfill({ status: 502 }));
  await page.getByLabel("Refresh overview").click();
  await expect(page.getByText(/Radarr activity unavailable/)).toBeVisible();
  await expect(page.getByText("1 of 1 connected")).toHaveCount(2);
});

test("compact tables separate the selected window from all-time runs", async ({ page }) => {
  await page.goto("/ui/");
  const breakdown = page.getByRole("table", { name: "Activity by profile" });
  const recent = breakdown.getByRole("row", { name: /Recent releases/ });
  await expect(recent.getByRole("cell")).toHaveText(["171", "115", "82", "48.0%"]);
  const movies = page.getByRole("table", { name: "Recent movies" });
  await expect(movies.getByRole("rowheader")).toHaveCount(5);

  await page.getByText("Profile runs · All time").click();
  const runs = page.getByRole("table", { name: "Profile runs, all time" });
  await expect(runs.getByRole("rowheader")).toHaveCount(5);
  const allTime = await runs.innerText();
  await page.getByText("7 days").click();
  await expect(page.locator("dd").first()).toHaveText("483");
  expect(await runs.innerText()).toBe(allTime);

  for (const width of [1440, 960, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(movies.getByRole("link", { name: /Arrival/ })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    expect(
      await page
        .locator("table")
        .evaluateAll((tables) =>
          tables.every(
            (table) => table.parentElement && table.scrollWidth <= table.parentElement.clientWidth,
          ),
        ),
    ).toBe(true);
  }
});

test("no configured Radarr skips activity", async ({ page }) => {
  let hasReadActivity = false;
  page.on("request", (request) => {
    if (request.url().includes("/api/activity")) hasReadActivity = true;
  });
  await page.route("**/api/profiles", (route) => route.fulfill({ json: [] }));
  await page.goto("/ui/");
  await expect(page.getByText("Configure Radarr in Apps")).toBeVisible();
  expect(hasReadActivity).toBe(false);
});

test("renews an expired session once and returns to login after logout", async ({ page, context }) => {
  let renewals = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/api/auth/refresh")) renewals++;
  });
  await page.goto("/ui/");
  const refresh = page.getByLabel("Refresh overview");
  await expect(page.getByText("Activity trend")).toBeVisible();
  await expect(refresh).toBeEnabled();
  await context.clearCookies({ name: /^neutarr_token/ });
  const [renewal] = await Promise.all([page.waitForResponse("**/api/auth/refresh"), refresh.click()]);
  expect(renewal.ok()).toBe(true);
  await expect(refresh).toBeEnabled();
  await expect(page.getByText("Activity trend")).toBeVisible();
  expect(renewals).toBe(1);
  await context.clearCookies();
  await refresh.click();
  await expect(page).toHaveURL(/\/login/);
});

test("the Vite development proxy serves the isolated app and API on one origin", async ({ page }) => {
  await page.goto("http://127.0.0.1:15173/ui/#home");
  await expect(page.getByText("Activity trend")).toBeVisible();
  await expect(page.locator("dd").first()).toHaveText("480");
  await expect(page.locator(".brand img")).toHaveJSProperty("complete", true);
  await page.getByRole("link", { name: "Search activity", exact: true }).first().click();
  await expect(page.locator("#sa-rows")).toContainText("Arrival");
});

test("unknown sources and empty sources stay distinct, and external names stay text", async ({ page }) => {
  const title = "<img src=x onerror=alert(1)>" + "X".repeat(160);
  await page.route("**/api/activity/radarr?*", async (route) => {
    const response = await route.fetch();
    const activity = await response.json();
    Object.assign(activity.rows[0], { title, lists: null, tags: null });
    await route.fulfill({ json: activity });
  });
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/ui/");
  await expect(page.getByText(title)).toBeVisible();
  await expect(page.getByText("Sources not recorded")).toBeVisible();
  await expect(page.getByText("No lists or tags").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  await page.goto("/#activity");
  const rows = page.locator("#sa-rows tr");
  await expect(rows.first()).toContainText("Sources not recorded");
  await expect(rows.nth(2)).toContainText("No lists or tags");
  await expect(rows.locator("img")).toHaveCount(0);
  await rows.first().click();
  await expect(page.locator("#sa-title")).toContainText(title);
});

test("compact Search activity fits narrow screens and opens details without searching", async ({
  page,
}, info) => {
  const unexpected: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/activity/") && (path !== "/api/activity/radarr" || request.method() !== "GET"))
      unexpected.push(path);
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#activity");
  const rows = page.locator("#sa-rows tr");
  await expect(rows).toHaveCount(25);
  await expect(page.locator("#currentPageTitle")).toHaveText(/Search activity/i);
  const search = rows.nth(2).getByText("Interactive search");
  await expect(search).toBeVisible();
  expect((await search.boundingBox())?.y).toBe((await rows.nth(2).locator(".sa-details").boundingBox())?.y);
  await page.locator("#sa-next").click();
  await expect(page.locator("#sa-count")).toHaveText("26–50 of 480 attempts");
  await page.locator("#sa-prev").click();

  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.screenshot({ path: info.outputPath("activity-" + width + ".png"), animations: "disabled" });
    expect(
      await page.locator(".sa-wrap").evaluate((wrapper) => wrapper.scrollWidth <= wrapper.clientWidth),
    ).toBe(true);
  }

  await expect(rows.nth(2).getByText("Interactive search")).toBeHidden();
  await rows.nth(2).click();
  const dialog = page.locator("#sa-dialog");
  await expect(dialog).toContainText("The Grand Budapest Hotel");
  await expect(dialog.getByRole("button", { name: "Interactive search" })).toBeVisible();
  await dialog.getByText("Search again").click();
  await dialog.getByText("Cancel").click();
  await page.keyboard.press("Escape");
  await expect(rows.nth(2).locator(".sa-details")).toBeFocused();
  await rows.first().click();
  await expect(dialog).toContainText("Arrival");
  await expect(dialog.getByText("Interactive search")).toHaveCount(0);
  await page.locator("#sa-close").click();

  await page.locator("#sa-toggle").click();
  await page.locator("#sa-status").selectOption("Imported");
  await page.locator("#sa-toggle").click();
  await expect(page.locator("#sa-toggle")).toHaveText("Filters (1)");
  await page.locator("#sa-query").fill("Dune");
  await expect(rows.first().locator(".sa-movie")).toContainText("Dune: Part Two");
  await expect(rows.first().locator(".sa-status")).toHaveText("Imported");
  await page.locator("#sa-query").fill("Unmatched movie");
  await expect(rows).toHaveText("No attempts match these filters.");
  await page.locator("#sa-toggle").click();
  await page.locator("#sa-reset").click();
  await expect(page.locator("#sa-count")).toHaveText("1–25 of 480 attempts");
  expect(unexpected).toEqual([]);
});
