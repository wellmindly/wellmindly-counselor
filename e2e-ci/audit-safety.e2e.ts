import { test, expect, COUNSELOR_PROFILE } from "./fixtures";

/* ============================================================================
   Launch audit fixes: a profile that fails to load is never editable, a save
   sends only what changed, server faults read as plain sentences, one broken
   page does not blank the portal, and public pages have a main landmark.
   ========================================================================= */

test("profile load fails: an error with Retry, no editable form and no Save", async ({ page, api, signIn }) => {
  await signIn();
  api.json("GET", "/v1/counselors/me/profile", { error: "Internal server error" }, 500);
  await page.goto("/profile");
  const alert = page.getByRole("alert").filter({ hasText: "Could not load your profile" });
  await expect(alert).toBeVisible();
  await expect(page.getByRole("button", { name: /save profile/i })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /save sign-in details/i })).toHaveCount(0);
  await expect(page.locator("#profile-bio")).toHaveCount(0);
  await expect(page.getByText("Internal server error")).toHaveCount(0);
  // Retry once the API answers: the form appears with the saved details.
  api.json("GET", "/v1/counselors/me/profile", { success: true, data: { ...COUNSELOR_PROFILE, bio: "Saved bio" } });
  await alert.getByRole("button", { name: "Retry" }).click();
  await expect(page.locator("#profile-bio")).toHaveValue("Saved bio");
  expect(api.count("PUT", "/v1/counselors/me/profile")).toBe(0);
});

test("saving the profile sends only the fields that changed", async ({ page, api, signIn }) => {
  await signIn();
  api.json("GET", "/v1/counselors/me/profile", { success: true, data: { ...COUNSELOR_PROFILE, bio: "Old bio", phone: "+10000000000" } });
  api.json("PUT", "/v1/counselors/me/profile", { success: true, data: COUNSELOR_PROFILE });
  await page.goto("/profile");
  await page.locator("#profile-bio").fill("New bio");
  await page.getByRole("button", { name: /save profile/i }).click();
  await expect(page.getByText("Profile saved.")).toBeVisible();
  expect(api.lastBody("PUT", "/v1/counselors/me/profile")).toEqual({ bio: "New bio" });
});

test("a server fault reads as the page's own sentence, not the server's text", async ({ page, api, signIn }) => {
  await signIn();
  api.json("GET", "/v1/counselors/me/sessions", { error: { code: "INTERNAL", message: "Internal server error" } }, 500);
  await page.goto("/sessions");
  await expect(page.getByText("Could not load your sessions. Please try again.")).toBeVisible();
  await expect(page.getByText("Internal server error")).toHaveCount(0);
});

test("student history with missing lists still renders", async ({ page, api, signIn, pageErrors }) => {
  await signIn();
  const start = Date.now() - 3 * 3600_000;
  api.json("GET", "/v1/counselors/me/sessions", { success: true, data: [
    { id: "s1", status: "COMPLETED", startTime: new Date(start).toISOString(), endTime: new Date(start + 3600_000).toISOString(), student: { id: "st1", firstName: "Riley", lastName: "Student", email: "st1@example.test" }, notes: [] },
  ] });
  api.json("GET", "/v1/counselors/me/students/st1/timeline", { success: true, data: { student: { id: "st1", firstName: "Riley", lastName: "Student" } } });
  await page.goto("/students?student=st1");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("Riley Student").first()).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test("a page that throws while rendering shows a calm message with Reload, and the navbar stays", async ({ page, api, signIn }) => {
  await signIn();
  const start = Date.now() - 3 * 3600_000;
  api.json("GET", "/v1/counselors/me/sessions", { success: true, data: [
    { id: "s1", status: "COMPLETED", startTime: new Date(start).toISOString(), endTime: new Date(start + 3600_000).toISOString(), student: { id: "st1", firstName: "Riley", lastName: "Student", email: "st1@example.test" }, notes: [] },
  ] });
  // A name that is an object makes React throw while rendering the history header.
  api.json("GET", "/v1/counselors/me/students/st1/timeline", { success: true, data: { student: { id: "st1", firstName: { odd: true } }, sessions: [], notes: [] } });
  await page.goto("/students?student=st1");
  const alert = page.getByRole("alert").filter({ hasText: "This page did not load properly" });
  await expect(alert).toBeVisible();
  await expect(alert.getByRole("button", { name: "Reload page" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
  // Moving to another page clears it.
  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Sessions" }).click();
  await expect(page.getByRole("heading", { name: "Sessions", level: 1 })).toBeVisible();
  await expect(page.getByText("This page did not load properly")).toHaveCount(0);
});

test("public pages have a main landmark, and the time-zone link is underlined", async ({ page, api, signIn }) => {
  for (const path of ["/login", "/reset-password", "/setup-profile"]) {
    await page.goto(path);
    await expect(page.getByRole("main")).toHaveCount(1);
  }
  await signIn();
  api.json("GET", "/v1/counselors/me/sessions", { success: true, data: [] });
  await page.goto("/sessions");
  const link = page.getByRole("link", { name: "Change time zone" });
  expect(await link.evaluate((el) => getComputedStyle(el).textDecorationLine)).toContain("underline");
});
