import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";

/* ============================================================================
   The session row "..." menu must show every item, clear of the sticky header
   and the cookie bar, wherever the row sits on a phone screen.
   ========================================================================= */

const MIN = 60_000;
const DAY = 1440 * MIN;
const iso = (ms: number) => new Date(ms).toISOString();
const student = (id: string, firstName: string) => ({ id, firstName, lastName: "Shah", email: `${id}@example.test` });

function rows(now: number) {
  const b = { studentFeedback: null, counselorFeedback: null, notes: [], meetingLink: "https://meet.jit.si/ci-room" };
  return [
    { ...b, id: "r1", status: "CONFIRMED", startTime: iso(now - 5 * MIN), endTime: iso(now + 55 * MIN), student: student("st1", "Riley") },
    { ...b, id: "r2", status: "CONFIRMED", startTime: iso(now + DAY), endTime: iso(now + DAY + 60 * MIN), student: student("st2", "Morgan") },
  ];
}

async function expectMenuFullyVisible(page: Page) {
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  await expect.poll(async () => {
    const headerBottom = await page.locator("header").first().evaluate((h) => h.getBoundingClientRect().bottom);
    const vh = page.viewportSize()!.height;
    const boxes = await menu.getByRole("menuitem").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.top, r.bottom]));
    return boxes.every(([t, b]) => t >= headerBottom - 1 && b <= vh + 1);
  }, { message: "every menu item is below the header and on screen" }).toBe(true);
}

for (const height of [667, 740]) {
  for (const who of ["Riley", "Morgan"]) {
    test(`at 375x${height} the menu for ${who} shows every item`, async ({ page, api, signIn }) => {
      api.json("GET", "/v1/counselors/me/sessions", { success: true, data: rows(Date.now()) });
      await page.setViewportSize({ width: 375, height });
      await signIn();
      await page.goto("/sessions");
      await page.getByRole("button", { name: `More actions for ${who} Shah` }).click();
      await expectMenuFullyVisible(page);
      // The first item has focus and is the one at the top.
      await expect(page.getByRole("menuitem").first()).toBeFocused();
    });
  }
}

test.describe("with the cookie bar showing", () => {
  test.use({ cookieBar: "keep" });
  test("at 375x667 the menu stays clear of the bar", async ({ page, api, signIn }) => {
    api.json("GET", "/v1/counselors/me/sessions", { success: true, data: rows(Date.now()) });
    await page.setViewportSize({ width: 375, height: 667 });
    await signIn();
    await page.goto("/sessions");
    await page.getByRole("button", { name: "More actions for Morgan Shah" }).click();
    const barTop = await page.getByRole("region", { name: /cookie/i }).evaluate((e) => e.getBoundingClientRect().top);
    await expect.poll(async () => {
      const headerBottom = await page.locator("header").first().evaluate((h) => h.getBoundingClientRect().bottom);
      const boxes = await page.getByRole("menuitem").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.top, r.bottom]));
      return boxes.every(([t, b]) => t >= headerBottom - 1 && b <= barTop + 1);
    }).toBe(true);
  });
});

/* Opening the menu scrolls at most once (the direction and the scroll are decided in
   one pass, so a menu that flips upward does not scroll first), and with reduced
   motion that scroll is instant, not smooth. */
for (const motion of ["reduce", "no-preference"] as const) {
  test(`at 375x667 with ${motion} motion the menu scrolls at most once, ${motion === "reduce" ? "instantly" : "smoothly"}`, async ({ page, api, signIn }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await page.addInitScript(() => {
      const w = window as unknown as { __scrolls: string[] };
      w.__scrolls = [];
      const orig = window.scrollBy.bind(window);
      window.scrollBy = ((arg?: ScrollToOptions | number, y?: number) => {
        w.__scrolls.push(typeof arg === "object" ? String(arg.behavior) : "xy");
        return typeof arg === "object" ? orig(arg) : orig(arg ?? 0, y ?? 0);
      }) as typeof window.scrollBy;
    });
    api.json("GET", "/v1/counselors/me/sessions", { success: true, data: rows(Date.now()) });
    await page.setViewportSize({ width: 375, height: 667 });
    await signIn();
    await page.goto("/sessions");
    let total = 0;
    for (const who of ["Riley", "Morgan"]) {
      await page.evaluate(() => { (window as unknown as { __scrolls: string[] }).__scrolls = []; });
      await page.getByRole("button", { name: `More actions for ${who} Shah` }).click();
      await expectMenuFullyVisible(page);
      const scrolls = await page.evaluate(() => (window as unknown as { __scrolls: string[] }).__scrolls);
      expect(scrolls.length).toBeLessThanOrEqual(1);
      for (const b of scrolls) expect(b).toBe(motion === "reduce" ? "auto" : "smooth");
      // A menu that opens upward fits as it is: scrolling for the downward
      // position first and then flipping is the jump this guards against.
      const openedUp = await page.getByRole("menu").evaluate((m) => m.className.includes("bottom-full"));
      if (openedUp) expect(scrolls).toEqual([]);
      total += scrolls.length;
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menu")).toHaveCount(0);
    }
    // At this size the Riley menu opens down and scrolls, so the motion check above ran.
    expect(total).toBeGreaterThan(0);
  });
}
