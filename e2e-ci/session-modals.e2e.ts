import { test, expect } from "./fixtures";

/* ============================================================================
   Note and email modals: every field has a visible label (not only a
   placeholder), and Save Final Note still refuses an empty note.
   ========================================================================= */

const HOUR = 60 * 60_000;

const done = () => ({
  id: "ci-m-done",
  status: "COMPLETED",
  startTime: new Date(Date.now() - 3 * HOUR).toISOString(),
  endTime: new Date(Date.now() - 2 * HOUR).toISOString(),
  meetingLink: "https://meet.jit.si/wellmindly-counseling-ci-m",
  student: { id: "ci-m-st", firstName: "Jordan", lastName: "Student", email: "jordan@example.test" },
  notes: [],
});

test.beforeEach(async ({ page, api, signIn }) => {
  api.json("GET", "/v1/counselors/me/sessions", { success: true, data: [done()] });
  await signIn();
  await page.goto("/sessions?tab=needs-notes");
});


test("note modal fields have visible labels; an empty final note is not saved", async ({ page, api }) => {
  await page.getByRole("button", { name: "Write note for Jordan Student" }).click();
  const dialog = page.getByRole("dialog", { name: /Session Note \(Jordan\)/ });
  await expect(dialog).toBeVisible();

  for (const name of ["Note title (optional)", "Session note"]) {
    await expect(dialog.getByText(name, { exact: true })).toBeVisible();
    await expect(dialog.getByLabel(name, { exact: true })).toBeVisible();
  }
  // The irreversibility warning stays next to the final save.
  await expect(dialog.getByText(/can no longer be changed/)).toBeVisible();

  await dialog.getByRole("button", { name: "Save Final Note" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Write the note before saving it.");
  expect(api.count("POST", "/v1/counselors/me/sessions/ci-m-done/notes")).toBe(0);

  const privateBox = dialog.getByRole("checkbox", { name: /Private note/ });
  const box = await privateBox.locator("xpath=..").boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
});

test("email modal fields have visible labels", async ({ page }) => {
  await page.getByRole("button", { name: "More actions for Jordan Student" }).click();
  await page.getByRole("menuitem", { name: "Email student" }).click();
  const dialog = page.getByRole("dialog", { name: /^Email Student: Jordan Student/ });
  await expect(dialog).toBeVisible();
  for (const name of ["Subject", "Message"]) {
    await expect(dialog.getByText(name, { exact: true })).toBeVisible();
    await expect(dialog.getByLabel(name, { exact: true })).toBeVisible();
  }
});
