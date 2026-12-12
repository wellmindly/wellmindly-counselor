import { test, expect } from "./fixtures";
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
