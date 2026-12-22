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

test("finalising asks first; Keep editing keeps the text; Finalise saves it as final", async ({ page, api }) => {
  api.json("POST", "/v1/counselors/me/sessions/ci-m-done/notes", { success: true, data: { id: "n1" } });
  await page.getByRole("button", { name: "Write note for Jordan Student" }).click();
  const note = page.getByRole("dialog", { name: /Session Note \(Jordan\)/ });
  await note.getByLabel("Session note", { exact: true }).fill("Discussed the sleep routine.");

  await note.getByRole("button", { name: "Save Final Note" }).click();
  const confirm = page.getByRole("dialog", { name: "Finalise this note? You can't edit it afterwards." });
  await expect(confirm).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  expect(api.count("POST", "/v1/counselors/me/sessions/ci-m-done/notes")).toBe(0);

  // Keep editing (and Escape) go back to the note with its text.
  await confirm.getByRole("button", { name: "Keep editing" }).click();
  await expect(note.getByLabel("Session note", { exact: true })).toHaveValue("Discussed the sleep routine.");
  await note.getByRole("button", { name: "Save Final Note" }).click();
  await page.keyboard.press("Escape");
  await expect(note.getByLabel("Session note", { exact: true })).toHaveValue("Discussed the sleep routine.");
  expect(api.count("POST", "/v1/counselors/me/sessions/ci-m-done/notes")).toBe(0);

  await note.getByRole("button", { name: "Save Final Note" }).click();
  await confirm.getByRole("button", { name: "Finalise" }).click();
  await expect(page.getByText("Session note finalised.")).toBeVisible();
  expect(api.count("POST", "/v1/counselors/me/sessions/ci-m-done/notes")).toBe(1);
  expect(api.lastBody("POST", "/v1/counselors/me/sessions/ci-m-done/notes")).toMatchObject({ isDraft: false });
});

test("Save Draft does not ask (drafts stay editable)", async ({ page, api }) => {
  api.json("POST", "/v1/counselors/me/sessions/ci-m-done/notes", { success: true, data: { id: "n1" } });
  await page.getByRole("button", { name: "Write note for Jordan Student" }).click();
  const note = page.getByRole("dialog", { name: /Session Note \(Jordan\)/ });
  await note.getByLabel("Session note", { exact: true }).fill("Half a note.");
  await note.getByRole("button", { name: "Save Draft" }).click();
  await expect(page.getByText(/Draft saved/)).toBeVisible();
  expect(api.lastBody("POST", "/v1/counselors/me/sessions/ci-m-done/notes")).toMatchObject({ isDraft: true });
});

test("Needs notes: Write note is a visible button even when Mark complete is the main action", async ({ page, api }) => {
  const notClosed = { ...done(), id: "ci-m-open", status: "CONFIRMED" };
  api.json("GET", "/v1/counselors/me/sessions", { success: true, data: [notClosed] });
  await page.goto("/sessions?tab=needs-notes");
  await expect(page.getByRole("button", { name: "Mark complete for Jordan Student" })).toBeVisible();
  await page.getByRole("button", { name: "Write note for Jordan Student" }).click();
  await expect(page.getByRole("dialog", { name: /Session Note \(Jordan\)/ })).toBeVisible();
  await page.keyboard.press("Escape");
  // Not repeated in the row menu.
  await page.getByRole("button", { name: "More actions for Jordan Student" }).click();
  await expect(page.getByRole("menuitem", { name: /Write note|Add another note/ })).toHaveCount(0);
});

test('a student cancellation without a reason says "Cancelled by student" once', async ({ page, api }) => {
  const cancelled = (id: string, cancellationReason: string, firstName: string) => ({
    ...done(),
    id,
    status: "CANCELLED_BY_STUDENT",
    cancellationReason,
    student: { id: `st-${id}`, firstName, lastName: "Student", email: `${id}@example.test` },
  });
  api.json("GET", "/v1/counselors/me/sessions", {
    success: true,
    data: [cancelled("ci-cx-1", "Cancelled by student", "Avery"), cancelled("ci-cx-2", "Exam clash", "Blake")],
  });
  await page.goto("/sessions?tab=cancelled");
  const avery = page.getByRole("listitem").filter({ hasText: "Avery Student" });
  await expect(avery.getByText("Cancelled by student")).toHaveCount(1);
  await avery.getByRole("button", { name: /Avery Student/ }).first().click();
  await expect(avery.getByText("Cancelled by student")).toHaveCount(1);
  await expect(avery.getByText("Reason", { exact: true })).toHaveCount(0);
  // A real reason is still shown.
  const blake = page.getByRole("listitem").filter({ hasText: "Blake Student" });
  await expect(blake.getByText("Exam clash")).toBeVisible();
});

test("counselor, admin and deleted-account default reasons are not repeated; the badge says who cancelled", async ({ page, api }) => {
  const cancelled = (id: string, cancellationReason: string, firstName: string) => ({
    ...done(),
    id,
    status: "CANCELLED_BY_COUNSELOR",
    cancellationReason,
    student: { id: `st-${id}`, firstName, lastName: "Student", email: `${id}@example.test` },
  });
  api.json("GET", "/v1/counselors/me/sessions", {
    success: true,
    data: [
      cancelled("ci-cc-1", "Cancelled by counselor", "Casey"),
      cancelled("ci-cc-2", "Cancelled by Administrator from Master Calendar", "Drew"),
      cancelled("ci-cc-3", "Unwell today", "Emery"),
    ],
  });
  await page.goto("/sessions?tab=cancelled");
  const casey = page.getByRole("listitem").filter({ hasText: "Casey Student" });
  await expect(casey.getByText("Cancelled by you")).toHaveCount(1);
  await casey.getByRole("button", { name: /Casey Student/ }).first().click();
  await expect(casey.getByText("Cancelled by counselor")).toHaveCount(0);
  await expect(casey.getByText("Reason", { exact: true })).toHaveCount(0);

  const drew = page.getByRole("listitem").filter({ hasText: "Drew Student" });
  await expect(drew.getByText("Cancelled by WellMindly")).toHaveCount(1);
  await expect(drew.getByText("Cancelled by you")).toHaveCount(0);
  await expect(drew.getByText(/Master Calendar/)).toHaveCount(0);

  // A typed reason is still shown, with the usual badge.
  const emery = page.getByRole("listitem").filter({ hasText: "Emery Student" });
  await expect(emery.getByText("Cancelled by you")).toHaveCount(1);
  await expect(emery.getByText("Unwell today")).toBeVisible();
});

test("cancelledBy sets the badge: an admin's typed reason reads Cancelled by WellMindly (B-103)", async ({ page, api }) => {
  const row = (id: string, cancellationReason: string, cancelledBy: string | null, firstName: string) => ({
    ...done(),
    id,
    status: "CANCELLED_BY_COUNSELOR",
    cancellationReason,
    cancelledBy,
    student: { id: `st-${id}`, firstName, lastName: "Student", email: `${id}@example.test` },
  });
  api.json("GET", "/v1/counselors/me/sessions", {
    success: true,
    data: [
      row("ci-cb-1", "Counselor unavailable this week", "ADMIN", "Finley"),
      row("ci-cb-2", "Counselor account deleted", "SYSTEM", "Gray"),
      row("ci-cb-3", "Room booked", null, "Harper"),
    ],
  });
  await page.goto("/sessions?tab=cancelled");
  const finley = page.getByRole("listitem").filter({ hasText: "Finley Student" });
  await expect(finley.getByText("Cancelled by WellMindly")).toHaveCount(1);
  await expect(finley.getByText("Cancelled by you")).toHaveCount(0);
  await finley.getByRole("button", { name: /Finley Student/ }).first().click();
  await expect(page.locator("#session-detail-ci-cb-1").getByText("Counselor unavailable this week")).toBeVisible();

  const gray = page.getByRole("listitem").filter({ hasText: "Gray Student" });
  await expect(gray.getByText("Cancelled: account deleted")).toHaveCount(1);

  // An older row without cancelledBy keeps today's reading.
  const harper = page.getByRole("listitem").filter({ hasText: "Harper Student" });
  await expect(harper.getByText("Cancelled by you")).toHaveCount(1);
});
