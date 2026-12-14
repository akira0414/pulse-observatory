import { test, expect } from "@playwright/test";
async function login(page, role) {
  await page.goto("/");
  await page
    .getByLabel("電子郵件")
    .fill(role === "viewer" ? "viewer@example.test" : "admin@example.test");
  await page
    .getByLabel("密碼", { exact: true })
    .fill(
      role === "viewer"
        ? process.env.VIEWER_PASSWORD
        : process.env.ADMIN_PASSWORD,
    );
  await page.getByRole("button", { name: "登入工作台" }).click();
  await expect(page.getByRole("heading", { name: "系統總覽." })).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(25);
}
test("dashboard, filters, trace detail, cursor pagination and export", async ({
  page,
}) => {
  await login(page);
  if (process.env.CAPTURE_PREVIEW)
    await page.screenshot({ path: "docs/preview-desktop.png" });
  await expect(
    page.getByRole("img", { name: "每日日誌事件趨勢圖" }),
  ).toBeVisible();
  await page.getByLabel("日誌等級").selectOption("error");
  await expect(page.locator("tbody .level").first()).toHaveText("ERROR");
  await page
    .getByRole("button", { name: "檢視日誌", exact: false })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const first = await page.locator("tbody tr").first().textContent();
  await page.getByRole("button", { name: "下一頁" }).click();
  await expect(page.locator("tbody tr").first()).not.toHaveText(first);
  await page.getByRole("button", { name: "匯出日誌" }).click();
  await page.getByRole("button", { name: "背景任務", exact: false }).click();
  await expect(page.getByText("已完成", { exact: true }).first()).toBeVisible({
    timeout: 15000,
  });
  const href = await page
    .getByRole("link", { name: "下載 CSV" })
    .first()
    .getAttribute("href");
  const response = await page.request.get(href);
  expect(response.status(), await response.text()).toBe(200);
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("link", { name: "下載 CSV" }).first().click();
  const download = await downloadPromise;
  if (download.suggestedFilename() !== "pulse-logs.csv") {
    const path = await download.path();
    const { readFile } = await import("node:fs/promises");
    throw new Error("Unexpected download: " + (await readFile(path, "utf8")));
  }
  expect(download.suggestedFilename()).toBe("pulse-logs.csv");
});
test("search no results, reset, latency chart and viewer restrictions", async ({
  page,
}) => {
  await login(page, "viewer");
  await expect(page.getByRole("button", { name: "匯出日誌" })).toBeDisabled();
  await page.getByLabel("搜尋日誌").fill("does-not-exist-xyz");
  await expect(
    page.getByText("找不到符合條件的日誌，請調整搜尋或篩選。"),
  ).toBeVisible();
  await page.getByRole("button", { name: "清除搜尋" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(25);
  await page.getByRole("button", { name: "延遲", exact: true }).click();
  await expect(
    page.getByRole("img", { name: "每日平均延遲趨勢圖" }),
  ).toBeVisible();
});
test("mobile viewport has no page-level horizontal overflow", async ({
  browser,
}) => {
  const context = await browser.newContext({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  await login(page);
  if (process.env.CAPTURE_PREVIEW)
    await page.screenshot({ path: "docs/preview-mobile.png", fullPage: true });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await expect(page.getByLabel("搜尋日誌")).toBeVisible();
  await page
    .getByRole("img", { name: "每日日誌事件趨勢圖" })
    .tap({ position: { x: 75, y: 100 } });
  await expect(page.getByRole("tooltip")).toBeVisible();
  await page.getByRole("slider", { name: "圖表日期" }).focus();
  await page.keyboard.press("Home");
  await expect(page.getByRole("tooltip")).toContainText("2026-10-01");
  if (process.env.CAPTURE_PREVIEW)
    await page
      .locator(".analytics-trend")
      .screenshot({ path: "docs/preview-chart-mobile.png" });
  await context.close();
});

test("chart tooltip, keyboard dates, series toggles and bar rendering", async ({
  page,
}) => {
  await login(page);
  await expect(page.locator(".metric-spark")).toHaveCount(3);
  await expect(page.locator(".composition-chart>div")).toHaveCount(8);
  const percentages = await page
    .locator(".distribution-rows>div>span:last-child")
    .allTextContents();
  expect(
    Math.abs(percentages.reduce((sum, v) => sum + parseFloat(v), 0) - 100),
  ).toBeLessThan(0.5);
  const slider = page.getByRole("slider", { name: "圖表日期" });
  await slider.focus();
  await slider.press("Home");
  await expect(page.getByRole("tooltip")).toContainText("2026-10-01");
  await expect(page.getByRole("tooltip")).toContainText("錯誤事件");
  await slider.press("ArrowRight");
  await expect(page.getByRole("tooltip")).toContainText("2026-10-02");
  if (process.env.CAPTURE_PREVIEW)
    await page
      .locator(".analytics-trend")
      .screenshot({ path: "docs/preview-chart-tooltip.png" });
  await page
    .getByRole("img", { name: "每日日誌事件趨勢圖" })
    .hover({ position: { x: 43, y: 110 } });
  await expect(page.getByRole("tooltip")).toContainText("2026-10-01");
  await page.getByRole("checkbox", { name: "錯誤事件", exact: true }).uncheck();
  await expect(page.locator(".analytics-svg polyline")).toHaveCount(1);
  await page.getByRole("checkbox", { name: "日誌事件", exact: true }).uncheck();
  await expect(page.getByText("請至少勾選一個圖例以顯示資料")).toBeVisible();
  await page.getByRole("checkbox", { name: "日誌事件", exact: true }).check();
  await page.getByRole("button", { name: "長條圖", exact: true }).click();
  await expect(page.locator(".analytics-svg rect")).toHaveCount(90);
  if (process.env.CAPTURE_PREVIEW)
    await page
      .locator(".analytics-trend")
      .screenshot({ path: "docs/preview-chart-bars.png" });
  await page.getByRole("button", { name: "延遲", exact: true }).click();
  await expect(
    page.getByRole("img", { name: "每日平均延遲趨勢圖" }),
  ).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "平均延遲" })).toBeChecked();
  await expect(page.getByText("延遲（ms）", { exact: true })).toBeVisible();
});
