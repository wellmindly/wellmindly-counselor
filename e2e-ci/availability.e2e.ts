import { test, expect, COUNSELOR_PROFILE } from "./fixtures";
import type { ApiMock } from "./fixtures";

/* ============================================================================
   Weekly hours. A weekday with no hours set is closed (the backend no longer
   falls back to 08:00-18:00 UTC), so the portal must never show an unset day
   as open, and a counselor with no hours must be told students cannot book.
   The fixture counselor's time zone is UTC, so local hours equal stored hours.
   ========================================================================= */

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function withRules(api: ApiMock, availabilities: unknown[]) {
  api.json("GET", "/v1/counselors/me/profile", { success: true, data: { ...COUNSELOR_PROFILE, availabilities } });
  api.json("GET", "/v1/counselors/me/exceptions", { success: true, data: [] });
  api.json("GET", "/v1/counselors/me/sessions", { success: true, data: [] });
}

test("no weekly hours: every day reads closed, and both pages say students cannot book", async ({ page, api, signIn, pageErrors }) => {
  withRules(api, []);
  await signIn();

  await page.goto("/availability");
  for (const day of DAYS) {
    await expect(page.getByRole("switch", { name: day })).toHaveAttribute("aria-checked", "false");
  }
  await expect(page.getByText("Students cannot book you yet: every day is closed.")).toBeVisible();
  // The date grid offers nothing to block on a closed day.
  await expect(page.getByText("You offer no hours on this day.")).toBeVisible();
  await expect(page.getByText(/8:00 AM to 6:00 PM/)).toHaveCount(0);

  await page.goto("/");
  const nudge = page.getByRole("region", { name: "Students cannot book you yet" });
  await expect(nudge).toBeVisible();
  await nudge.getByRole("link", { name: "Set weekly hours" }).click();
  await expect(page).toHaveURL(/\/availability$/);
  expect(pageErrors).toEqual([]);
});

test("only the off markers stored still counts as no hours", async ({ page, api, signIn }) => {
  withRules(api, [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dayOfWeek: d, startTime: "00:00", endTime: "00:30", isAvailable: true })));
  await signIn();
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Students cannot book you yet" })).toBeVisible();
});

test("Monday's hours copy to Tuesday-Friday and save with the other days closed", async ({ page, api, signIn }) => {
  // Monday 09:00-17:00 only; the other six days have no rule at all.
  withRules(api, [{ dayOfWeek: 1, startTime: "09:00", endTime: "17:00", isAvailable: true }]);
  api.json("PUT", "/v1/counselors/me/availability", { success: true, data: [] });
  await signIn();
  await page.goto("/availability");

  await expect(page.getByRole("switch", { name: "Monday" })).toHaveAttribute("aria-checked", "true");
  for (const day of DAYS.slice(1)) {
    await expect(page.getByRole("switch", { name: day })).toHaveAttribute("aria-checked", "false");
  }
  await expect(page.getByText("Students cannot book you yet")).toHaveCount(0);

  await page.getByRole("button", { name: "Use Monday's hours for Tuesday to Friday" }).click();
  for (const day of ["Tuesday", "Wednesday", "Thursday", "Friday"]) {
    await expect(page.getByRole("switch", { name: day })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByLabel(`${day} block 1 from`)).toHaveValue(String(9 * 60));
    await expect(page.getByLabel(`${day} block 1 until`)).toHaveValue(String(17 * 60));
  }
  // Nothing left to copy.
  await expect(page.getByRole("button", { name: "Use Monday's hours for Tuesday to Friday" })).toHaveCount(0);

  await page.getByRole("button", { name: "Save weekly hours" }).click();
  await expect(page.getByText("Weekly hours saved.", { exact: false })).toBeVisible();
  const body = api.lastBody("PUT", "/v1/counselors/me/availability") as { availabilities: { dayOfWeek: number; startTime: string; endTime: string }[] };
  const byDay = Object.fromEntries(body.availabilities.map((r) => [r.dayOfWeek, `${r.startTime}-${r.endTime}`]));
  expect(byDay).toEqual({
    0: "00:00-00:30",
    1: "09:00-17:00",
    2: "09:00-17:00",
    3: "09:00-17:00",
    4: "09:00-17:00",
    5: "09:00-17:00",
    6: "00:00-00:30",
  });
});
