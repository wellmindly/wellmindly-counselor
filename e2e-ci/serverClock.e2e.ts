import { test, expect, COUNSELOR, COUNSELOR_PROFILE } from "./fixtures";
import type { ApiMock } from "./fixtures";

/* ============================================================================
   The join window and the Today / Tomorrow labels follow the server's clock
   (meta.serverTime on GET /counselors/me/sessions), not a device clock that is
   off. Without that meta, or with one more than 24 h away, the device clock is
   used as before.
   ========================================================================= */

const MIN = 60_000;
const HOUR = 60 * MIN;
const iso = (ms: number) => new Date(ms).toISOString();
const riley = { id: "ci-st-riley", firstName: "Riley", lastName: "Shah" };

function session(id: string, start: number) {
  return {
    id,
    status: "CONFIRMED",
    startTime: iso(start),
    endTime: iso(start + HOUR),
    meetingLink: `https://meet.jit.si/wellmindly-counseling-${id}`,
    student: riley,
    notes: [],
    studentFeedback: null,
    counselorFeedback: null,
  };
}

function mockSessions(api: ApiMock, data: unknown[], meta?: unknown) {
  api.json("GET", "/v1/counselors/me/sessions", { success: true, data, ...(meta === undefined ? {} : { meta }) });
}

// The server says 12:00 UTC; the device clock is 30 minutes slow (11:30).
const SERVER = Date.parse("2026-12-11T12:00:00Z");
const DEVICE = SERVER - 30 * MIN;
const startsSoon = session("ci-soon", SERVER + 5 * MIN); // room open on the server clock (opens 11:55)

test("a slow device clock still offers Join when the server says the room is open", async ({ page, api, signIn, pageErrors }) => {
  await page.clock.install({ time: DEVICE });
  mockSessions(api, [startsSoon], { serverTime: iso(SERVER) });
  await signIn();
  await page.goto("/");
  const nextUp = page.getByRole("region", { name: "Next up" });
  await expect(nextUp.getByRole("link", { name: "Join session with Riley Shah" })).toHaveAttribute("href", startsSoon.meetingLink);
  await expect(nextUp).not.toContainText("Join opens at");

  await page.goto("/sessions");
  await expect(page.getByRole("tabpanel").getByRole("link", { name: /^Join/ })).toHaveCount(1);
  expect(pageErrors).toEqual([]);
});

test("without meta.serverTime (older backend) the device clock is used, as before", async ({ page, api, signIn }) => {
  await page.clock.install({ time: DEVICE });
  mockSessions(api, [startsSoon]);
  await signIn();
  await page.goto("/");
  const nextUp = page.getByRole("region", { name: "Next up" });
  await expect(nextUp).toContainText("Join opens at 11:55 AM");
  await expect(nextUp.getByRole("link", { name: /^Join/ })).toHaveCount(0);
});

test("a serverTime more than 24 h away is not trusted", async ({ page, api, signIn }) => {
  await page.clock.install({ time: DEVICE });
  mockSessions(api, [startsSoon], { serverTime: iso(DEVICE + 25 * HOUR) });
  await signIn();
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Next up" })).toContainText("Join opens at 11:55 AM");
});

test("an invalid serverTime falls back to the device clock", async ({ page, api, signIn, pageErrors }) => {
  await page.clock.install({ time: DEVICE });
  mockSessions(api, [startsSoon], { serverTime: "not a date" });
  await signIn();
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Next up" })).toContainText("Join opens at 11:55 AM");
  expect(pageErrors).toEqual([]);
});

test("Today / Tomorrow follow the server's date when the device is still on yesterday", async ({ page, api, signIn }) => {
  // Device 23:50 on Fri 11 Dec, server 00:10 on Sat 12 Dec (UTC, the suite's zone).
  const server = Date.parse("2026-12-12T00:10:00Z");
  await page.clock.install({ time: server - 20 * MIN });
  mockSessions(api, [session("ci-later", Date.parse("2026-12-12T15:00:00Z"))], { serverTime: iso(server) });
  await signIn();
  await page.goto("/sessions");
  const panel = page.getByRole("tabpanel");
  await expect(panel).toContainText("Today · Sat 12 Dec");
  await expect(panel).not.toContainText("Tomorrow");
});

/* An Asia/Kolkata counselor (UTC+5:30, the browser itself on UTC): the server is just past local
   midnight, 00:05 IST on Sat 12 Dec (18:35 UTC Fri), while the device is 30 minutes slow and still on
   23:35 IST Fri 11 Dec. Day labels, the calendar's today and past slots follow the server's date
   in the counselor's zone. */
const KOLKATA_SERVER = Date.parse("2026-12-11T18:35:00Z");
const KOLKATA_DEVICE = KOLKATA_SERVER - 30 * MIN;

function kolkataCounselor(api: ApiMock) {
  api.json("GET", "/v1/counselors/me/profile", {
    success: true,
    data: {
      ...COUNSELOR_PROFILE,
      user: { ...COUNSELOR, timezone: "Asia/Kolkata" },
      // Friday 18:30-20:30 UTC = Saturday 00:00-02:00 IST: slots at 12:00 AM and 1:00 AM.
      availabilities: [{ dayOfWeek: 5, startTime: "18:30", endTime: "20:30", isAvailable: true }],
    },
  });
  api.json("GET", "/v1/counselors/me/exceptions", { success: true, data: [] });
}

test("Asia/Kolkata just past midnight: Sessions and Next up say Today for the new local day", async ({ page, api, signIn, pageErrors }) => {
  await page.clock.install({ time: KOLKATA_DEVICE });
  kolkataCounselor(api);
  // 10:00 IST on Sat 12 Dec.
  mockSessions(api, [session("ci-ist", Date.parse("2026-12-12T04:30:00Z"))], { serverTime: iso(KOLKATA_SERVER) });
  await signIn();
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Next up" })).toContainText("Today, 10:00 AM");

  await page.goto("/sessions");
  const panel = page.getByRole("tabpanel");
  await expect(panel).toContainText("Today · Sat 12 Dec");
  await expect(panel).not.toContainText("Tomorrow");
  expect(pageErrors).toEqual([]);
});

test("Asia/Kolkata just past midnight: Availability opens on the server's today and marks its 12:00 AM slot past", async ({ page, api, signIn, pageErrors }) => {
  await page.clock.install({ time: KOLKATA_DEVICE });
  kolkataCounselor(api);
  mockSessions(api, [], { serverTime: iso(KOLKATA_SERVER) });
  await signIn();
  await page.goto("/availability");
  await expect(page.getByRole("button", { name: /^Sat 12 Dec 2026/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "12:00 AM, Past" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "1:00 AM, Open. Tap to block" })).toBeEnabled();
  // Picking another day still works and sticks.
  await page.getByRole("button", { name: /^Sun 13 Dec 2026/ }).click();
  await expect(page.getByRole("button", { name: /^Sun 13 Dec 2026/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: /^Sat 12 Dec 2026/ })).toHaveAttribute("aria-pressed", "false");
  expect(pageErrors).toEqual([]);
});

test("Asia/Kolkata without meta.serverTime: Availability stays on the device's day, as before", async ({ page, api, signIn }) => {
  await page.clock.install({ time: KOLKATA_DEVICE });
  kolkataCounselor(api);
  mockSessions(api, []);
  await signIn();
  await page.goto("/availability");
  await expect(page.getByRole("button", { name: /^Fri 11 Dec 2026/ })).toHaveAttribute("aria-pressed", "true");
});

/* The sessions list (and with it the server time) can arrive after the counselor has already
   chosen a day or a month. A late offset that moves "today", and the clock ticking on, must not
   take that choice away. */
function holdSessions(api: ApiMock) {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  api.on("GET", "/v1/counselors/me/sessions", async (route) => {
    await gate;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ success: true, data: [], meta: { serverTime: iso(KOLKATA_SERVER) } }),
    });
  });
  return release;
}

const dayButton = (page: import("@playwright/test").Page, label: string) => page.getByRole("button", { name: new RegExp(`^${label}`) });

test("a day picked before the server time arrives stays picked when today moves and time passes", async ({ page, api, signIn, pageErrors }) => {
  await page.clock.install({ time: KOLKATA_DEVICE });
  kolkataCounselor(api);
  const release = holdSessions(api);
  await signIn();
  await page.goto("/availability");
  // Device clock: today is Fri 11 Dec (IST).
  await expect(dayButton(page, "Fri 11 Dec 2026")).toHaveAttribute("aria-pressed", "true");
  await dayButton(page, "Sun 13 Dec 2026").click();
  await expect(dayButton(page, "Sun 13 Dec 2026")).toHaveAttribute("aria-pressed", "true");

  const loaded = page.waitForResponse((r) => r.url().includes("/v1/counselors/me/sessions"));
  release();
  await loaded;
  // The server time moved today to Sat 12 Dec (highlighted, not selected); the pick stays.
  await expect(dayButton(page, "Sat 12 Dec 2026")).toHaveClass(/bg-indigo-50/);
  await expect(dayButton(page, "Sat 12 Dec 2026")).toHaveAttribute("aria-pressed", "false");
  await expect(dayButton(page, "Sun 13 Dec 2026")).toHaveAttribute("aria-pressed", "true");

  await page.clock.fastForward("02:00:00");
  await expect(dayButton(page, "Sun 13 Dec 2026")).toHaveAttribute("aria-pressed", "true");
  await expect(dayButton(page, "Sat 12 Dec 2026")).toHaveAttribute("aria-pressed", "false");
  expect(pageErrors).toEqual([]);
});

test("a month chosen with Next month before the server time arrives stays shown when today moves and time passes", async ({ page, api, signIn, pageErrors }) => {
  await page.clock.install({ time: KOLKATA_DEVICE });
  kolkataCounselor(api);
  const release = holdSessions(api);
  await signIn();
  await page.goto("/availability");
  await expect(page.getByRole("heading", { name: "December 2026" })).toBeVisible();
  await page.getByRole("button", { name: "Next month" }).click();
  await expect(page.getByRole("heading", { name: "January 2027" })).toBeVisible();

  const loaded = page.waitForResponse((r) => r.url().includes("/v1/counselors/me/sessions"));
  release();
  await loaded;
  // Give React a moment (real time) to apply the new offset, then check right away, before the
  // fast-forward brings the device and server days back together.
  await page.waitForTimeout(300);
  await expect(page.getByRole("heading", { name: "January 2027" })).toBeVisible();
  await page.clock.fastForward("02:00:00");
  await expect(page.getByRole("heading", { name: "January 2027" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "December 2026" })).toHaveCount(0);

  // Back in December, no day was picked, so the selection is the server's today (Sat 12), not the
  // device's Fri 11: the offset did arrive, and only the month choice was kept.
  await page.getByRole("button", { name: "Previous month" }).click();
  await expect(dayButton(page, "Sat 12 Dec 2026")).toHaveAttribute("aria-pressed", "true");
  expect(pageErrors).toEqual([]);
});
