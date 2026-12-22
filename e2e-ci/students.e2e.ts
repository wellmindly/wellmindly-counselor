import { test, expect } from "./fixtures";

/* ============================================================================
   Students page: a counselor's sessions and notes with one student. Failures
   must offer a retry, and the session list must show what the API returns
   (status, the counselor's engagement rating, the student's rating).
   ========================================================================= */

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const iso = (ms: number) => new Date(ms).toISOString();
const riley = { id: "ci-st-riley", firstName: "Riley", lastName: "Shah" };

function sessionsFor(now: number) {
  const base = { meetingLink: null, student: riley, notes: [], studentFeedback: null, counselorFeedback: null };
  return [
    { ...base, id: "ci-up", status: "CONFIRMED", startTime: iso(now + 2 * DAY), endTime: iso(now + 2 * DAY + 60 * MIN) },
    {
      ...base,
      id: "ci-done",
      status: "COMPLETED",
      startTime: iso(now - 7 * DAY),
      endTime: iso(now - 7 * DAY + 60 * MIN),
      studentFeedback: { id: "sf", rating: 5, comments: "", createdAt: iso(now - 6 * DAY) },
      counselorFeedback: { id: "cf", rating: 1, summaryNote: "", createdAt: iso(now - 7 * DAY) },
    },
    { ...base, id: "ci-cx", status: "CANCELLED_BY_STUDENT", startTime: iso(now - 3 * DAY), endTime: iso(now - 3 * DAY + 60 * MIN) },
  ];
}

test("a failed load offers Retry, which loads the list", async ({ page, api, signIn, pageErrors }) => {
  const now = Date.now();
  api.json("GET", "/v1/counselors/me/sessions", { success: false, error: "Server error" }, 500);
  await signIn();
  await page.goto("/students");

  const alert = page.getByRole("alert");
  // A server fault shows the page's own sentence, never the server's text.
  await expect(alert).toContainText("Could not load your students.");
  await expect(alert).not.toContainText("Server error");

  const sessions = sessionsFor(now);
  api.json("GET", "/v1/counselors/me/sessions", { success: true, data: sessions });
  api.json("GET", `/v1/counselors/me/students/${riley.id}/timeline`, {
    success: true,
    data: { student: riley, sessions, notes: [] },
  });
  await alert.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Riley Shah" })).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test("the history lists every session with its status and ratings, and links each to the Sessions page", async ({ page, api, signIn }) => {
  const now = Date.now();
  const sessions = sessionsFor(now);
  api.json("GET", "/v1/counselors/me/sessions", { success: true, data: sessions });
  api.json("GET", `/v1/counselors/me/students/${riley.id}/timeline`, {
    success: true,
    data: { student: riley, sessions, notes: [] },
  });
  await signIn();
  await page.goto("/students");

  await expect(page.getByRole("heading", { level: 1, name: "Students" })).toBeVisible();
  await expect(page.getByText(/^Next session /)).toBeVisible();

  const history = page.getByRole("region", { name: "Session history" });
  const rows = history.getByRole("listitem");
  await expect(rows).toHaveCount(3);
  // The count matches the list (it used to leave out the cancelled one), and says how many did not go ahead.
  const count = page.locator("main").locator("span", { hasText: /^Sessions$/ }).locator("..");
  await expect(count).toContainText("3");
  await expect(count).toContainText("1 cancelled");
  // Newest first: upcoming, cancelled, completed.
  await expect(rows.nth(0)).toContainText("Confirmed");
  await expect(rows.nth(1)).toContainText("Cancelled by student");
  await expect(rows.nth(2)).toContainText("Completed");
  await expect(rows.nth(2)).toContainText("Your engagement rating 1 of 5, flagged for follow-up");
  await expect(rows.nth(2).getByRole("img", { name: "Student rated 5 out of 5" })).toBeVisible();

  await rows.nth(2).getByRole("link").click();
  await expect(page).toHaveURL(/\/sessions\?session=ci-done$/);
});

test("a failed history load offers Retry for that student", async ({ page, api, signIn }) => {
  const sessions = sessionsFor(Date.now());
  api.json("GET", "/v1/counselors/me/sessions", { success: true, data: sessions });
  api.json("GET", `/v1/counselors/me/students/${riley.id}/timeline`, { success: false, error: "Server error" }, 500);
  await signIn();
  await page.goto("/students");

  await expect(page.getByRole("alert")).toContainText("Could not load this student's history.");
  api.json("GET", `/v1/counselors/me/students/${riley.id}/timeline`, {
    success: true,
    data: { student: riley, sessions, notes: [] },
  });
  await page.getByRole("alert").getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Riley Shah" })).toBeVisible();
});

test("no students yet explains when one appears", async ({ page, api, signIn }) => {
  api.json("GET", "/v1/counselors/me/sessions", { success: true, data: [] });
  await signIn();
  await page.goto("/students");
  await expect(page.getByText("No students yet")).toBeVisible();
  await expect(page.getByText("A student appears here once they book a session with you.")).toBeVisible();
});
