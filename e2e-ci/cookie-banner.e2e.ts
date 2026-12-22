import { test, expect } from "./fixtures";

test.use({ cookieBar: "keep" });

// The banner must be true for this portal: Google Analytics only (Clarity is off
// here), in plain words, with no "clinical" or "telemetry" jargon.
test("cookie banner and choices describe Google Analytics only, in plain words", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/login");
  const banner = page.getByRole("region", { name: "Cookie and Privacy Consent" });
  await expect(banner.getByRole("heading", { name: "Cookies on the Counselor Portal" })).toBeVisible();
  await expect(banner).toContainText("Google Analytics counts which pages are opened");
  const banned = ["clarity", "clinical", "telemetry", "session recordings"];
  const check = (text: string) => {
    for (const word of banned) expect(text.toLowerCase(), `"${word}" should not appear`).not.toContain(word);
  };
  check(await banner.innerText());
  await banner.getByRole("button", { name: "Options" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Google Analytics");
  check(await dialog.innerText());
});
