import { test, expect } from "./fixtures";

/* ============================================================================
   Reset password link (/reset-password?token=). A link the server could not
   check is not an invalid link; a rejected link leads straight to a new one.
   ========================================================================= */

for (const status of [429, 503]) {
  test(`a ${status} while checking the link offers Try again, then the form`, async ({ page, api, pageErrors }) => {
    api.json("POST", "/v1/counselors/verify-reset-token", { error: "Service Unavailable" }, status);
    await page.goto("/reset-password?token=ci-reset");
    await expect(page.getByRole("heading", { level: 1, name: "Could not check your link" })).toBeVisible();
    await expect(page.getByText("This reset link does not work")).toHaveCount(0);

    api.json("POST", "/v1/counselors/verify-reset-token", { success: true, data: { email: "dana@example.test" } });
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Create New Password" })).toBeVisible();
    expect(api.count("POST", "/v1/counselors/verify-reset-token")).toBe(2);
    expect(pageErrors).toEqual([]);
  });
}

test("a rejected link opens the Forgot password form for a new one", async ({ page, api }) => {
  api.json("POST", "/v1/counselors/verify-reset-token", { error: { code: "INVALID_TOKEN", message: "This reset link has expired." } }, 400);
  await page.goto("/reset-password?token=ci-old");
  await expect(page.getByRole("heading", { level: 1, name: "This reset link does not work" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveText("This reset link has expired.");
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
  await page.getByRole("link", { name: "Request a new reset link" }).click();
  await expect(page).toHaveURL(/\/login\?mode=forgot$/);
  await expect(page.getByRole("heading", { level: 1, name: "Forgot Password" })).toBeVisible();
  await expect(page.getByLabel("Counselor Email")).toBeVisible();
});

test("the password toggles are 44 px, named apart, and a mismatch is announced", async ({ page, api }) => {
  api.json("POST", "/v1/counselors/verify-reset-token", { success: true, data: { email: "dana@example.test" } });
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto("/reset-password?token=ci-reset");

  for (const name of ["Show new password", "Show confirmed password"]) {
    const toggle = page.getByRole("button", { name });
    const box = (await toggle.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
  }
  await page.getByRole("button", { name: "Show new password" }).click();
  await expect(page.getByRole("button", { name: "Show new password" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#reset-password")).toHaveAttribute("type", "text");

  await page.locator("#reset-password").fill("long-enough-1");
  await page.locator("#reset-confirm-password").fill("long-enough-2");
  await page.getByRole("button", { name: "Reset Password" }).click();
  await expect(page.getByRole("alert")).toContainText("Passwords do not match.");
  expect(api.count("POST", "/v1/counselors/reset-password")).toBe(0);

  const back = (await page.getByRole("link", { name: /Return to Sign In/ }).boundingBox())!;
  expect(back.height).toBeGreaterThanOrEqual(44);
});
