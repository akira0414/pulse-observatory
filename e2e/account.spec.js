import { test, expect } from "@playwright/test";
test("avatar menu supports keyboard, account persistence, mobile and logout", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("電子郵件").fill("admin@example.test");
  await page
    .getByLabel("密碼", { exact: true })
    .fill(process.env.ADMIN_PASSWORD);
  await page.getByRole("button", { name: "登入工作台" }).click();
  const avatar = page.getByRole("button", { name: "帳號選單", exact: true });
  await expect(avatar).toBeVisible();
  const response = await page.request.get("/api/session");
  const { user } = await response.json();
  const changedName = user.name + " QA";
  await avatar.focus();
  await avatar.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "帳號設定" })).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(
    page.getByRole("menuitem", { name: "登出", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(avatar).toBeFocused();
  await avatar.click();
  await page.locator(".breadcrumb").click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await avatar.click();
  const menu = page.locator(".account-dropdown");
  const bounds = await menu.boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
  if (process.env.CAPTURE_PREVIEW)
    await page.screenshot({ path: "docs/preview-account-menu.png" });
  await page.getByRole("menuitem", { name: "帳號設定" }).click();
  const dialog = page.getByRole("dialog", { name: "帳號設定", exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("帳號角色")).toHaveAttribute("readonly", "");
  try {
    await dialog.getByLabel("顯示名稱").fill(changedName);
    await dialog.getByRole("button", { name: "儲存變更" }).click();
    await expect(dialog.getByRole("status")).toContainText("帳號資料已儲存");
    if (process.env.CAPTURE_PREVIEW)
      await page.screenshot({ path: "docs/preview-account-settings.png" });
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(avatar).toBeFocused();
    await page.reload();
    await avatar.click();
    await expect(page.locator(".account-dropdown-profile strong")).toHaveText(
      changedName,
    );
  } finally {
    const restored = await page.request.patch("/api/account", {
      headers: { Origin: new URL(page.url()).origin },
      data: { name: user.name, email: user.email },
    });
    expect(restored.ok()).toBe(true);
  }
  await page.getByRole("menuitem", { name: "登出", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "進入監控工作台" }),
  ).toBeVisible();
  expect((await page.request.get("/api/session")).status()).toBe(401);
});
