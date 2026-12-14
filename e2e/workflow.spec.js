import { test, expect } from "@playwright/test";
async function login(page) {
  await page.goto("/");
  await page.getByLabel("電子郵件").fill("admin@example.test");
  await page
    .getByLabel("密碼", { exact: true })
    .fill(process.env.ADMIN_PASSWORD);
  await page.getByRole("button", { name: "登入工作台" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(25);
}
test("saved-search CRUD, shareable filters, trace drawer and API documentation", async ({
  page,
}) => {
  await login(page);
  await page.getByLabel("服務篩選").selectOption("payment-service");
  await page.getByLabel("日誌等級").selectOption("error");
  await expect(page.locator("tbody .level").first()).toHaveText("ERROR");
  await expect(page).toHaveURL(/service=payment-service/);
  await page.getByText("常用搜尋", { exact: false }).click();
  await page.getByLabel("搜尋條件名稱").fill("E2E Payment");
  await page.getByRole("button", { name: "儲存目前搜尋" }).click();
  await expect(
    page.getByRole("button", { name: "E2E Payment", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "重新命名 E2E Payment" }).click();
  await page.getByLabel("搜尋條件名稱").fill("E2E Renamed");
  await page.getByRole("button", { name: "儲存名稱" }).click();
  await expect(
    page.getByRole("button", { name: "E2E Renamed", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("服務篩選")).toHaveValue("payment-service");
  await expect(page.getByLabel("日誌等級")).toHaveValue("error");
  await page
    .getByRole("button", { name: "檢視日誌", exact: false })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "搜尋相同 trace" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page).toHaveURL(/trace=trace-/);
  await page.getByText("常用搜尋", { exact: false }).click();
  await page.getByRole("button", { name: "E2E Renamed", exact: true }).click();
  await expect(page.locator("tbody tr")).toHaveCount(25);
  await page.getByRole("button", { name: "刪除 E2E Renamed" }).click();
  await expect(
    page.getByRole("button", { name: "E2E Renamed", exact: true }),
  ).toHaveCount(0);
  const response = await page.request.get("/api/openapi");
  expect(response.ok()).toBe(true);
  expect((await response.json()).paths["/saved-searches"]).toBeTruthy();
  const docs = await page.context().newPage();
  await docs.goto("/api/docs");
  await expect(
    docs.getByRole("heading", { name: /PULSE Observability API/ }),
  ).toBeVisible();
  await expect(docs.locator(".opblock").first()).toBeVisible();
  await docs.close();
});
test("tablet layout stays within viewport", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await login(page);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(page.getByLabel("區域篩選")).toBeVisible();
});
