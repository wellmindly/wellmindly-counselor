import { test, expect } from "./fixtures";
import type { ApiMock } from "./fixtures";

/* ============================================================================
   Dashboard: what a counselor needs in the minutes before a session. Next up
   carries the context from their own earlier sessions with that student, and
   every session whose room is open today can be joined from here.
   ========================================================================= */

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const iso = (ms: number) => new Date(ms).toISOString();
const riley = { id: "ci-st-riley", firstName: "Riley", lastName: "Shah" };
const morgan = { id: "ci-st-morgan", firstName: "Morgan", lastName: "Iyer" };

function session(id: string, student: typeof riley, start: number, extra: Record<string, unknown> = {}) {
  return {
    id,
    status: "CONFIRMED",
    startTime: iso(start),
    endTime: iso(start + 60 * MIN),
    meetingLink: `https://meet.jit.si/wellmindly-counseling-${id}`,
    student,
    notes: [],
    studentFeedback: null,
    counselorFeedback: null,
    ...extra,
  };
}

function mockSessions(api: ApiMock, data: unknown[]) {
  api.json("GET", "/v1/counselors/me/sessions", { success: true, data });
}

test("Next up shows the session number, last engagement and the last final note", async ({ page, api, signIn, pageErrors }) => {
  const now = Date.now();
  const next = session("ci-next", riley, now + 30 * MIN);
  mockSessions(api, [
    next,
    session("ci-p1", riley, now - 14 * DAY, {
      status: "COMPLETED",
      notes: [{ id: "n1", sessionId: "ci-p1", title: "Intake", content: "Workload and sleep.", isDraft: false, createdAt: iso(now - 14 * DAY) }],
    }),
    session("ci-p2", riley, now - 7 * DAY, {
      status: "COMPLETED",
      counselorFeedback: { id: "cf", rating: 4, summaryNote: "", createdAt: iso(now - 7 * DAY) },
      notes: [
        { id: "n2", sessionId: "ci-p2", title: "Weekly plan", content: "Agreed to try a weekly plan.", isDraft: false, createdAt: iso(now - 7 * DAY) },
        { id: "n3", sessionId: "ci-p2", title: "Unfinished", content: "DRAFT TEXT", isDraft: true, createdAt: iso(now - 6 * DAY) },
      ],
    }),
    session("ci-cancelled", riley, now - 2 * DAY, { status: "CANCELLED_BY_STUDENT" }),
    // Morgan was seen more recently, so Morgan heads the Students list and the
    // link has to pick Riley on purpose.
    session("ci-morgan", morgan, now - DAY, { status: "COMPLETED" }),
  ]);
  api.json("GET", `/v1/counselors/me/students/${riley.id}/timeline`, {
    success: true,
    data: { student: riley, sessions: [], notes: [] },
  });
  await signIn();
  await page.goto("/");

  const prep = page.getByLabel("Before your session with Riley Shah");
  await expect(prep).toContainText("Session 3 with Riley");
  await expect(prep).toContainText("Engagement last time: Good (4 of 5)");
  await expect(prep).toContainText("Your last note: Weekly plan");
  await expect(prep).toContainText("Agreed to try a weekly plan.");
  await expect(prep).not.toContainText("DRAFT TEXT");

  await prep.getByRole("link", { name: "Open Riley's history" }).click();
  await expect(page).toHaveURL(/\/students\?student=ci-st-riley$/);
  await expect(page.getByRole("heading", { level: 2, name: "Riley Shah" })).toBeVisible();
  expect(api.count("GET", `/v1/counselors/me/students/${riley.id}/timeline`)).toBeGreaterThan(0);
  expect(api.count("GET", `/v1/counselors/me/students/${morgan.id}/timeline`)).toBe(0);
  expect(pageErrors).toEqual([]);
});

test("a risk rating last time is called out as flagged for follow-up", async ({ page, api, signIn }) => {
  const now = Date.now();
  mockSessions(api, [
    session("ci-next", riley, now + 30 * MIN),
    session("ci-p1", riley, now - 7 * DAY, {
      status: "COMPLETED",
      counselorFeedback: { id: "cf", rating: 1, summaryNote: "", createdAt: iso(now - 7 * DAY) },
    }),
  ]);
  await signIn();
  await page.goto("/");
  await expect(page.getByLabel("Before your session with Riley Shah")).toContainText("Engagement last time: Flagged for follow-up");
});

test("a first session says so and offers no history link", async ({ page, api, signIn }) => {
  mockSessions(api, [session("ci-next", riley, Date.now() + 30 * MIN)]);
  await signIn();
  await page.goto("/");
  const prep = page.getByLabel("Before your session with Riley Shah");
  await expect(prep).toHaveText("First session with Riley.");
  await expect(prep.getByRole("link")).toHaveCount(0);
});

test("back-to-back: the second session can be joined from Today while the first is still Next up", async ({ page, api, signIn }) => {
  const now = Date.now();
  const d = new Date(now);
  // Morgan's session must fall on today's date (UTC) to be listed under Today.
  test.skip(now + 10 * MIN > Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + DAY, "too close to midnight UTC");
  // Riley started 55 minutes ago (ends in 5); Morgan starts in 5 minutes.
  const first = session("ci-first", riley, now - 55 * MIN);
  const second = session("ci-second", morgan, now + 5 * MIN);
  mockSessions(api, [first, second]);
  await signIn();
  await page.goto("/");

  await expect(page.getByRole("link", { name: "Join session with Riley Shah" })).toHaveAttribute("href", first.meetingLink);
  const today = page.getByRole("region", { name: "Today" });
  await expect(today.getByRole("link", { name: "Join session with Morgan Iyer" })).toHaveAttribute("href", second.meetingLink);

  // The student's name opens that session on the Sessions page.
  await today.getByRole("link", { name: "Morgan Iyer", exact: true }).click();
  await expect(page).toHaveURL(/\/sessions\?session=ci-second$/);
});

test("Today shows no Join for a later session whose room is not open yet", async ({ page, api, signIn }) => {
  const now = Date.now();
  const startOfDayUtc = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate());
  // Pick two times later today but keep the test independent of the clock: if
  // the day is nearly over there is no "later today", so skip.
  test.skip(now + 3 * 60 * MIN > startOfDayUtc + DAY, "too close to midnight UTC for a later-today session");
  mockSessions(api, [session("ci-a", riley, now + 30 * MIN), session("ci-b", morgan, now + 2 * 60 * MIN)]);
  await signIn();
  await page.goto("/");
  const today = page.getByRole("region", { name: "Today" });
  await expect(today.getByText("Morgan Iyer")).toBeVisible();
  await expect(today.getByRole("link", { name: /^Join/ })).toHaveCount(0);
});

test("a session waiting for a note opens on the Sessions page, which links to the student's history", async ({ page, api, signIn }) => {
  const now = Date.now();
  mockSessions(api, [session("ci-ended", morgan, now - 3 * 60 * MIN)]);
  api.json("GET", `/v1/counselors/me/students/${morgan.id}/timeline`, {
    success: true,
    data: { student: morgan, sessions: [], notes: [] },
  });
  await signIn();
  await page.goto("/");

  await page.getByRole("region", { name: "Needs attention" }).getByRole("link", { name: "Morgan Iyer" }).click();
  await expect(page).toHaveURL(/\/sessions\?session=ci-ended$/);
  // Opened from a link, the row is expanded.
  await page.getByRole("link", { name: "All notes and sessions with Morgan" }).click();
  await expect(page).toHaveURL(/\/students\?student=ci-st-morgan$/);
  await expect(page.getByRole("heading", { level: 2, name: "Morgan Iyer" })).toBeVisible();
});

test("today's timing: day and end time, when Join opens, and an ended session without a status", async ({ page, api, signIn, pageErrors }) => {
  // A fixed UTC noon keeps both sessions on the same day whenever the suite runs.
  const now = Date.parse("2026-12-11T12:00:00Z");
  await page.clock.install({ time: now });
  const start = now + 25 * MIN;
  mockSessions(api, [
    session("ci-soon", riley, start),
    session("ci-unclosed", morgan, now - 3 * 60 * MIN, { startTime: iso(now - 3 * 60 * MIN), endTime: iso(now - 2 * 60 * MIN) }),
  ]);
  await signIn();
  await page.goto("/");

  const nextUp = page.getByRole("region", { name: "Next up" });
  await expect(nextUp).toContainText("Today, 12:25 PM – 1:25 PM");
  await expect(nextUp).toContainText("Join opens at 12:15 PM");

  // The ended session was never marked complete: the Today list says so, not "Ended".
  const todayList = page.getByRole("region", { name: "Today" });
  await expect(todayList).toContainText("Status not set");
  await expect(todayList).not.toContainText("Ended");

  // The Sessions list gives the same Join time for today's upcoming session.
  await page.goto("/sessions");
  await expect(page.getByRole("tabpanel")).toContainText("Join opens at 12:15 PM");
  expect(pageErrors).toEqual([]);
});

test("no upcoming sessions points to the weekly hours students book from", async ({ page, api, signIn }) => {
  mockSessions(api, []);
  await signIn();
  await page.goto("/");
  const nextUp = page.getByRole("region", { name: "Next up" });
  await expect(nextUp).toContainText("No upcoming sessions.");
  await nextUp.getByRole("link", { name: "Check your availability" }).click();
  await expect(page).toHaveURL(/\/availability$/);
});

test("a session ending after midnight names the next day, and an ended pending session reads Pending", async ({ page, api, signIn }) => {
  const now = Date.parse("2026-12-11T23:00:00Z");
  await page.clock.install({ time: now });
  mockSessions(api, [
    session("ci-late", riley, now + 30 * MIN),
    session("ci-pending", morgan, now - 12 * 60 * MIN, { status: "PENDING" }),
  ]);
  await signIn();
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Next up" })).toContainText("Today, 11:30 PM – Tomorrow, 12:30 AM");
  // Same word as the Sessions page badge, not a generic "Ended".
  const todayList = page.getByRole("region", { name: "Today" });
  await expect(todayList).toContainText("Pending");
  await expect(todayList).not.toContainText("Ended");
});

test("the session tabs fit a 320 px screen", async ({ page, api, signIn }) => {
  const now = Date.parse("2026-12-11T12:00:00Z");
  await page.clock.install({ time: now });
  await page.setViewportSize({ width: 320, height: 700 });
  // Two-digit counts, the widest a tab gets in practice.
  mockSessions(api, Array.from({ length: 12 }, (_, i) =>
    session(`ci-n${i}`, morgan, now - (i + 2) * DAY, { status: "CONFIRMED" })));
  await signIn();
  await page.goto("/sessions?tab=needs-notes");
  await expect(page.getByRole("tab", { name: /Needs notes/ })).toContainText("12");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBe(0);
  for (const tab of await page.getByRole("tab").all()) {
    const box = (await tab.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
  }
});

test("the phone tab bar shows every label in full at 320 px", async ({ page, api, signIn }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  mockSessions(api, []);
  await signIn();
  await page.goto("/");
  const links = page.getByRole("navigation", { name: "Primary" }).filter({ visible: true }).getByRole("link");
  await expect(links).toHaveCount(5);
  for (const link of await links.all()) {
    const box = (await link.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    // A label wider than its box would be cut short with an ellipsis.
    expect(await link.evaluate((el) => [el, ...el.querySelectorAll("span")].every((n) => n.scrollWidth <= n.clientWidth))).toBe(true);
  }
  await expect(links.nth(1)).toHaveText("Availability");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
});
