import { test, expect } from "./fixtures";

/* ============================================================================
   Profile: the account form's password rules mirror the backend (8+ chars).
   ========================================================================= */

test.describe("account password change", () => {
  test.beforeEach(async ({ page, signIn }) => {
    await signIn();
    await page.goto("/profile");
    await expect(page.getByLabel("Login Email Address")).toHaveValue("counselor@example.test");
  });

  test("a new password shorter than 8 characters is rejected before any request", async ({ page, api }) => {
    await page.getByLabel("Current Password").fill("current-password-1");
    await page.getByLabel("New Password", { exact: true }).fill("short7!");
    await page.getByLabel("Confirm New Password").fill("short7!");
    await page.getByRole("button", { name: "Update Account & Security" }).click();

    await expect(page.getByText("New password must be at least 8 characters long.")).toBeVisible();
    expect(api.count("PUT", "/v1/counselors/me/account")).toBe(0);
  });

  test("mismatched confirmation is rejected before any request", async ({ page, api }) => {
    await page.getByLabel("Current Password").fill("current-password-1");
    await page.getByLabel("New Password", { exact: true }).fill("long-enough-1");
    await page.getByLabel("Confirm New Password").fill("long-enough-2");
    await page.getByRole("button", { name: "Update Account & Security" }).click();

    await expect(page.getByText("New passwords do not match.")).toBeVisible();
    expect(api.count("PUT", "/v1/counselors/me/account")).toBe(0);
  });

  test("exactly 8 characters is accepted and sent with the current password", async ({ page, api }) => {
    api.json("PUT", "/v1/counselors/me/account", { success: true, data: {} });
    await page.getByLabel("Current Password").fill("current-password-1");
    await page.getByLabel("New Password", { exact: true }).fill("eight-ch");
    await page.getByLabel("Confirm New Password").fill("eight-ch");
    await page.getByRole("button", { name: "Update Account & Security" }).click();

    await expect(page.getByText("Account security details updated successfully!")).toBeVisible();
    expect(api.lastBody("PUT", "/v1/counselors/me/account")).toEqual({
      newPassword: "eight-ch",
      currentPassword: "current-password-1",
    });
  });
});
