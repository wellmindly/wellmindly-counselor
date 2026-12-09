import { test, expect, COUNSELOR } from "./fixtures";
import type { ApiMock } from "./fixtures";

/* ============================================================================
   Sessions hub: joining a call, and the After session sheet with its risk
   flag. A missing Join link or a lost risk flag matters in a live session.
   ========================================================================= */

const MIN = 60_000;
const STUDENT_EMAIL = "riley.private@example.test";

const iso = (ms: number) => new Date(ms).toISOString();

function sessionsAt(now: number) {
  const student = (id: string, firstName: string) => ({
    id,
    firstName,
    lastName: "Student",
    email: STUDENT_EMAIL,
  });
  return {
    // Started 5 minutes ago, link present: Join must be offered.
    live: {
      id: "ci-s-live",
      status: "CONFIRMED",
      startTime: iso(now - 5 * MIN),
      endTime: iso(now + 55 * MIN),
      meetingLink: "https://meet.jit.si/wellmindly-counseling-ci-live",
      student: student("ci-st-1", "Riley"),
      notes: [],
    },
    // Starts in 5 minutes, API has no room yet.
    noLink: {
      id: "ci-s-nolink",
      status: "CONFIRMED",
      startTime: iso(now + 5 * MIN),
      endTime: iso(now + 65 * MIN),
      meetingLink: null,
      student: student("ci-st-2", "Morgan"),
      notes: [],
    },
    // Finished and completed, no engagement record yet: After session is offered.
    done: {
      id: "ci-s-done",
      status: "COMPLETED",
      startTime: iso(now - 3 * 60 * MIN),
      endTime: iso(now - 2 * 60 * MIN),
      meetingLink: "https://meet.jit.si/wellmindly-counseling-ci-done",
      student: student("ci-st-3", "Jordan"),
      notes: [],
    },
  };
}

function mockSessions(api: ApiMock, data: unknown[]) {
  api.json("GET", "/v1/counselors/me/sessions", { success: true, data });
}

test.describe("joining a session", () => {
  test("Join is visible and points at the room inside the join window", async ({ page, api, signIn }) => {
    const s = sessionsAt(Date.now());
    mockSessions(api, [s.live]);
    await signIn();
    await page.goto("/sessions");

    const join = page.getByRole("link", { name: /^Join/ });
    await expect(join).toBeVisible();
    await expect(join).toHaveAttribute("href", s.live.meetingLink);
    await expect(page.getByText("Link not ready yet")).toHaveCount(0);
  });

  test('says "Link not ready yet" and offers no Join when the API has no meeting link', async ({ page, api, signIn }) => {
    const s = sessionsAt(Date.now());
    mockSessions(api, [s.noLink]);
    await signIn();
    await page.goto("/sessions");

    await expect(page.getByText("Link not ready yet")).toBeVisible();
    await expect(page.getByRole("link", { name: /^Join/ })).toHaveCount(0);
  });

  test("a link that only names the video host is treated as no link", async ({ page, api, signIn }) => {
    const s = sessionsAt(Date.now());
    mockSessions(api, [{ ...s.live, meetingLink: "https://meet.jit.si/" }]);
    await signIn();
    await page.goto("/sessions");

    await expect(page.getByText("Link not ready yet")).toBeVisible();
    await expect(page.getByRole("link", { name: /^Join/ })).toHaveCount(0);
  });
});

test.describe("After session sheet", () => {
  test.beforeEach(async ({ page, api, signIn }) => {
    mockSessions(api, [sessionsAt(Date.now()).done]);
    await signIn();
    await page.goto("/sessions?tab=needs-notes");
    await page.getByRole("button", { name: /^After session/ }).click();
    await expect(page.getByRole("dialog", { name: "After session: Jordan" })).toBeVisible();
  });

  test("Save needs an engagement choice and posts nothing without one", async ({ page, api }) => {
    const dialog = page.getByRole("dialog", { name: "After session: Jordan" });
    // Nothing is pre-selected.
    await expect(dialog.getByRole("radio", { checked: true })).toHaveCount(0);

    await dialog.getByRole("button", { name: "Save", exact: true }).click();

    await expect(dialog.getByRole("alert")).toHaveText("Choose how engaged the student was before saving.");
    expect(api.count("POST", "/v1/counselors/me/sessions/ci-s-done/feedback")).toBe(0);
    expect(api.count("POST", "/v1/counselors/me/sessions/ci-s-done/flag-risk")).toBe(0);
  });

  test('"Flag a risk concern now" posts to flag-risk and shows the success banner', async ({ page, api }) => {
    api.json("POST", "/v1/counselors/me/sessions/ci-s-done/flag-risk", {
      success: true,
      data: { alreadyFlagged: false, emailed: true },
    });
    await page.getByRole("button", { name: "Flag a risk concern now" }).click();

    const flag = page.getByRole("dialog", { name: /^Flag for urgent follow-up/ });
    await expect(flag).toBeVisible();
    await flag.getByLabel("Note for the team (optional)").fill("Mentioned feeling unsafe.");
    await flag.getByRole("button", { name: "Flag session" }).click();

    await expect(
      page.getByText("The Wellmindly team has been alerted and will follow up.", { exact: false }),
    ).toBeVisible();
    expect(api.count("POST", "/v1/counselors/me/sessions/ci-s-done/flag-risk")).toBe(1);
    expect(api.lastBody("POST", "/v1/counselors/me/sessions/ci-s-done/flag-risk")).toEqual({
      note: "Mentioned feeling unsafe.",
    });
    // A recorded flag closes both dialogs so nothing sits over the confirmation.
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // Flagging is not the engagement record: no feedback was saved.
    expect(api.count("POST", "/v1/counselors/me/sessions/ci-s-done/feedback")).toBe(0);
  });

  test("a flag that cannot be confirmed is not reported as success", async ({ page, api }) => {
    api.json("POST", "/v1/counselors/me/sessions/ci-s-done/flag-risk", { success: false }, 500);
    await page.getByRole("button", { name: "Flag a risk concern now" }).click();
    const flag = page.getByRole("dialog", { name: /^Flag for urgent follow-up/ });
    await flag.getByRole("button", { name: "Flag session" }).click();

    await expect(flag.getByRole("alert")).toContainText("Follow your safeguarding procedure now");
    await expect(page.getByText("The Wellmindly team has been alerted")).toHaveCount(0);
  });

  test("rating 1 posts the feedback, then flag-risk, and says the team was alerted", async ({ page, api }) => {
    api.json("POST", "/v1/counselors/me/sessions/ci-s-done/feedback", { success: true, data: {} });
    api.json("POST", "/v1/counselors/me/sessions/ci-s-done/flag-risk", {
      success: true,
      data: { alreadyFlagged: true },
    });
    const dialog = page.getByRole("dialog", { name: "After session: Jordan" });
    await dialog.getByRole("radio", { name: "1 - Risk: needs immediate follow-up" }).check();
    await expect(dialog.getByText("Saving this rating also alerts the Wellmindly team")).toBeVisible();
    await dialog.getByRole("button", { name: "Save", exact: true }).click();

    await expect(page.getByText("Engagement saved. The Wellmindly team has been alerted", { exact: false })).toBeVisible();

    const feedback = "POST /v1/counselors/me/sessions/ci-s-done/feedback";
    const flag = "POST /v1/counselors/me/sessions/ci-s-done/flag-risk";
    expect(api.calls.filter((c) => c === feedback || c === flag)).toEqual([feedback, flag]);
    expect(api.lastBody("POST", "/v1/counselors/me/sessions/ci-s-done/feedback")).toMatchObject({ rating: 1 });
  });

  test("rating 1 whose flag cannot be confirmed tells the counselor to follow their procedure", async ({ page, api }) => {
    api.json("POST", "/v1/counselors/me/sessions/ci-s-done/feedback", { success: true, data: {} });
    api.down("POST", "/v1/counselors/me/sessions/ci-s-done/flag-risk");
    const dialog = page.getByRole("dialog", { name: "After session: Jordan" });
    await dialog.getByRole("radio", { name: "1 - Risk: needs immediate follow-up" }).check();
    await dialog.getByRole("button", { name: "Save", exact: true }).click();

    await expect(page.getByText("could not confirm the Wellmindly team was alerted", { exact: false })).toBeVisible();
    await expect(page.getByText("The Wellmindly team has been alerted")).toHaveCount(0);
  });

  test("a rating above 1 posts the feedback only, with no flag", async ({ page, api }) => {
    api.json("POST", "/v1/counselors/me/sessions/ci-s-done/feedback", { success: true, data: {} });
    const dialog = page.getByRole("dialog", { name: "After session: Jordan" });
    await dialog.getByRole("radio", { name: "4 - Good" }).check();
    await dialog.getByRole("button", { name: "Save", exact: true }).click();

    await expect(page.getByText("Engagement saved.", { exact: true })).toBeVisible();
    expect(api.lastBody("POST", "/v1/counselors/me/sessions/ci-s-done/feedback")).toMatchObject({ rating: 4 });
    expect(api.count("POST", "/v1/counselors/me/sessions/ci-s-done/flag-risk")).toBe(0);
  });
});

test.describe("student privacy and native dialogs", () => {
  test("no student email is rendered on the dashboard, sessions or students pages", async ({ page, api, signIn, nativeDialogs }) => {
    const s = sessionsAt(Date.now());
    const all = [s.live, s.noLink, s.done];
    mockSessions(api, all);
    api.json("GET", "/v1/counselors/me/students/ci-st-1/timeline", {
      success: true,
      data: { student: s.live.student, sessions: [s.live], notes: [] },
    });
    api.json("GET", "/v1/counselors/me/students/ci-st-3/timeline", {
      success: true,
      data: { student: s.done.student, sessions: [s.done], notes: [] },
    });
    await signIn();

    // Dashboard.
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.content()).not.toContain(STUDENT_EMAIL);

    // Sessions: every tab, and a row expanded.
    await page.goto("/sessions");
    await expect(page.getByRole("link", { name: /^Join/ })).toBeVisible();
    await page.locator('button[aria-controls="session-detail-ci-s-live"]').click();
    expect(await page.content()).not.toContain(STUDENT_EMAIL);
    for (const tab of ["Needs notes", "Past", "Cancelled"]) {
      await page.getByRole("tab", { name: new RegExp(`^${tab}`) }).click();
      expect(await page.content()).not.toContain(STUDENT_EMAIL);
    }

    // The Email student dialog names the student, not the address.
    await page.getByRole("tab", { name: /^Upcoming/ }).click();
    await page.getByRole("button", { name: "More actions for Riley Student" }).click();
    await page.getByRole("menuitem", { name: "Email student" }).click();
    await expect(page.getByRole("heading", { name: /Email Student: Riley Student/ })).toBeVisible();
    expect(await page.content()).not.toContain(STUDENT_EMAIL);
    await page.keyboard.press("Escape");

    // Students page, list and a loaded timeline.
    await page.goto("/students");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("Riley Student").first()).toBeVisible();
    expect(await page.content()).not.toContain(STUDENT_EMAIL);
    expect(nativeDialogs).toEqual([]);
  });

  test("destructive actions use the in-app dialog, never a native confirm", async ({ page, api, signIn, nativeDialogs }) => {
    const s = sessionsAt(Date.now());
    mockSessions(api, [s.noLink]);
    await signIn();
    await page.goto("/sessions");

    await page.getByRole("button", { name: "More actions for Morgan Student" }).click();
    await page.getByRole("menuitem", { name: "Cancel session" }).click();

    const confirm = page.getByRole("dialog", { name: "Cancel this session?" });
    await expect(confirm).toBeVisible();
    // Nothing is sent until the counselor confirms.
    expect(api.count("PATCH", "/v1/counselors/me/sessions/ci-s-nolink/status")).toBe(0);
    await confirm.getByRole("button", { name: "Keep Session" }).click();
    await expect(confirm).toHaveCount(0);
    expect(api.count("PATCH", "/v1/counselors/me/sessions/ci-s-nolink/status")).toBe(0);
    expect(nativeDialogs).toEqual([]);
  });
});

test("the signed-in counselor is identified in the page", async ({ page, api, signIn }) => {
  mockSessions(api, []);
  await signIn();
  await page.goto("/sessions");
  await expect(page.getByRole("heading", { level: 1, name: "Sessions" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Account menu" })).toContainText(COUNSELOR.firstName);
});
