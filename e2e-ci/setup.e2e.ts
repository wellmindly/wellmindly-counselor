import { test, expect, COUNSELOR } from "./fixtures";

/* ============================================================================
   Invite setup (/setup-profile?token=): a new counselor sets a password and
   their profile, then lands signed in. Every call is mocked; the token is fake.
   ========================================================================= */

const INVITE = { email: "new.counselor@example.test", firstName: "Sam", lastName: "Rivera" };

test("the setup form uses plain labels and signs the counselor in", async ({ page, api, pageErrors }) => {
  api.json("POST", "/v1/counselors/verify-invite", { success: true, data: INVITE });
  api.json("POST", "/v1/counselors/setup-profile", { success: true, data: { token: "ci-fake-token", user: COUNSELOR } });
  api.json("GET", "/v1/counselors/me/sessions", { success: true, data: [] });
  await page.goto("/setup-profile?token=ci-fake-invite");

  await expect(page.getByRole("heading", { level: 1, name: "Set up your profile" })).toBeVisible();
  await expect(page.getByLabel("Sign-in email")).toHaveValue(INVITE.email);
  // Each label's accessible name is just its text: the icons are hidden from screen readers.
  for (const name of ["Choose a password", "Credentials", "Specializations (comma-separated)", "Phone", "Time zone", "About you"]) {
    await expect(page.getByLabel(name, { exact: true })).toBeVisible();
  }

  await page.getByLabel("Choose a password", { exact: true }).fill("short7!");
  await page.getByRole("button", { name: "Finish and sign in" }).click();
  expect(api.count("POST", "/v1/counselors/setup-profile")).toBe(0);

  await page.getByLabel("Choose a password", { exact: true }).fill("long-enough-1");
  await page.getByRole("button", { name: "Finish and sign in" }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(api.lastBody("POST", "/v1/counselors/setup-profile")).toMatchObject({ token: "ci-fake-invite", password: "long-enough-1" });
  expect(pageErrors).toEqual([]);
});

test("an expired invite explains what to do", async ({ page, api }) => {
  api.json("POST", "/v1/counselors/verify-invite", { error: "nope" }, 400);
  await page.goto("/setup-profile?token=ci-expired");
  await expect(page.getByRole("heading", { level: 1, name: "This invite link does not work" })).toBeVisible();
});
