import { test, expect } from "./fixtures";

/* ============================================================================
   Login and session expiry. If the Sign In button is covered or the expiry
   message is lost, a counselor cannot get to their sessions.
   ========================================================================= */

test.describe("login page", () => {
  // The cookie bar must stay on screen here: the point is that Sign In is
  // still reachable with it showing.
  test.use({ cookieBar: "keep" });

  for (const vp of [
    { name: "375x667", width: 375, height: 667 },
    { name: "320x568", width: 320, height: 568 },
  ]) {
    test(`renders and Sign In is tappable beside the cookie bar at ${vp.name}`, async ({ page, api, pageErrors }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/login");

      await expect(page.getByRole("heading", { level: 1, name: "Counselor Portal" })).toBeVisible();
      const bar = page.getByRole("region", { name: "Cookie and Privacy Consent" });
      await expect(bar).toBeVisible();

      await page.getByLabel("Email Address").fill("counselor@example.test");
      await page.getByLabel("Password", { exact: true }).fill("not-a-real-password");

      const signIn = page.getByRole("button", { name: "Sign In to Portal" });
      await signIn.scrollIntoViewIfNeeded();
      // The button must sit fully above the fixed cookie bar, not behind it.
      const btn = (await signIn.boundingBox())!;
      const barBox = (await bar.boundingBox())!;
      expect(btn.y + btn.height).toBeLessThanOrEqual(barBox.y + 1);
      expect(btn.y).toBeGreaterThanOrEqual(0);

      api.json("POST", "/v1/counselors/login", { success: false, error: "Invalid email or password." }, 401);
      // A real (non-forced) click: Playwright fails it if another element would receive it.
      await signIn.click();

      await expect(page.getByText("Invalid email or password.")).toBeVisible();
      expect(api.count("POST", "/v1/counselors/login")).toBe(1);
      expect(api.lastBody("POST", "/v1/counselors/login")).toEqual({
        email: "counselor@example.test",
        password: "not-a-real-password",
      });
      expect(pageErrors).toEqual([]);
    });
  }

  test("shows a connection message, not a credentials error, when the API is unreachable", async ({ page, api }) => {
    api.down("POST", "/v1/counselors/login");
    await page.goto("/login");
    await page.getByLabel("Email Address").fill("counselor@example.test");
    await page.getByLabel("Password", { exact: true }).fill("not-a-real-password");
    await page.getByRole("button", { name: "Sign In to Portal" }).click();
    await expect(page.getByText("Could not reach the server.")).toBeVisible();
  });

  test("a server fault says sign-in is unavailable, never 'check credentials' or the server's text", async ({ page, api }) => {
    api.json("POST", "/v1/counselors/login", { success: false, error: { code: "INTERNAL", message: "Internal server error" } }, 503);
    await page.goto("/login");
    await page.getByLabel("Email Address").fill("counselor@example.test");
    await page.getByLabel("Password", { exact: true }).fill("not-a-real-password");
    await page.getByRole("button", { name: "Sign In to Portal" }).click();
    await expect(page.getByText("Sign-in is not available right now. Please try again in a few minutes.")).toBeVisible();
    await expect(page.getByText(/check credentials/i)).toHaveCount(0);
    await expect(page.getByText("Internal server error")).toHaveCount(0);
  });
});

test.describe("expired session", () => {
  test("a 401 on the profile load sends the counselor to login with the expiry notice", async ({ page, api, signIn, pageErrors }) => {
    api.json("GET", "/v1/counselors/me/profile", { success: false, error: "Token expired" }, 401);
    await signIn();
    await page.goto("/");

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText("Your session expired, please sign in again.")).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("counselor_token"))).toBeNull();
    expect(pageErrors).toEqual([]);
  });

  test("a 401 on the sessions list does the same", async ({ page, api, signIn }) => {
    api.json("GET", "/v1/counselors/me/sessions", { success: false, error: "Token expired" }, 401);
    await signIn();
    await page.goto("/sessions");

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText("Your session expired, please sign in again.")).toBeVisible();
  });

  test("a plain visit to /login does not show the expiry notice", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { level: 1, name: "Counselor Portal" })).toBeVisible();
    await expect(page.getByText("Your session expired")).toHaveCount(0);
  });
});
