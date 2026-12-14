import { test, expect, COUNSELOR } from "./fixtures";

/* ============================================================================
   Invite setup (/setup-profile?token=): a new counselor sets a password and
   their profile, then lands signed in. Every call is mocked; the token is fake.
   ========================================================================= */

const INVITE = { email: "new.counselor@example.test", firstName: "Sam", lastName: "Rivera" };

test("the setup form uses plain labels and signs the counselor in", async ({ page, api, pageErrors }) => {
  api.json("POST", "/v1/counselors/verify-invite", { success: true, data: INVITE });
  api.json("POST", "/v1/counselors/setup-profile", { success: true, data: { token: "ci-fake-token", user: COUNSELOR } });
  api.json("GET", "/v1/counselors/me/sessions", { success: true, data: [] });
  await page.goto("/setup-profile?token=ci-fake-invite");

  await expect(page.getByRole("heading", { level: 1, name: "Set up your profile" })).toBeVisible();
  await expect(page.getByLabel("Sign-in email")).toHaveValue(INVITE.email);
  // Each label's accessible name is just its text: the icons are hidden from screen readers.
  for (const name of ["Choose a password", "Credentials", "Phone", "Time zone", "About you"]) {
    await expect(page.getByLabel(name, { exact: true })).toBeVisible();
  }
  await expect(page.getByRole("group", { name: "Areas of expertise", exact: true })).toBeVisible();

  // Password problems are announced next to the field, and focus moves there.
  const password = page.getByLabel("Choose a password", { exact: true });
  const submit = page.getByRole("button", { name: "Finish and sign in" });
  await submit.click();
  await expect(page.getByRole("alert").filter({ hasText: "Enter a password." })).toBeVisible();
  await expect(password).toBeFocused();
  await expect(password).toHaveAttribute("aria-invalid", "true");
  await expect(password).toHaveAttribute("aria-describedby", "setup-password-error setup-password-hint");

  await password.fill("short7!");
  await expect(password).not.toHaveAttribute("aria-invalid", "true");
  await submit.click();
  await expect(page.getByRole("alert").filter({ hasText: "Password must be at least 8 characters long." })).toBeVisible();
  await expect(password).toBeFocused();
  await expect(password).toHaveAttribute("aria-invalid", "true");
  expect(api.count("POST", "/v1/counselors/setup-profile")).toBe(0);

  await page.getByLabel("Choose a password", { exact: true }).fill("long-enough-1");
  await page.getByLabel("Credentials", { exact: true }).fill("MA Counseling");
  await page.getByRole("button", { name: "Anxiety", exact: true }).click();
  await page.getByRole("button", { name: "Finish and sign in" }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(api.lastBody("POST", "/v1/counselors/setup-profile")).toMatchObject({ token: "ci-fake-invite", password: "long-enough-1", credentials: "MA Counseling", expertise: ["anxiety"] });
  expect(pageErrors).toEqual([]);
});

test("an expired invite explains what to do", async ({ page, api }) => {
  api.json("POST", "/v1/counselors/verify-invite", { error: "nope" }, 400);
  await page.goto("/setup-profile?token=ci-expired");
  await expect(page.getByRole("heading", { level: 1, name: "This invite link does not work" })).toBeVisible();
});

// The form used to start with example credentials and specializations as real
// values, which were published to students when a counselor left them as is.
const OLD_DEFAULTS = ["M.Sc. Clinical Psychology", "Licensed Counselor", "Depression", "Academic Stress"];

test("credentials and areas of expertise start empty and the payload has no invented defaults", async ({ page, api }) => {
  api.json("POST", "/v1/counselors/verify-invite", { success: true, data: INVITE });
  api.json("POST", "/v1/counselors/setup-profile", { success: true, data: { token: "ci-fake-token", user: COUNSELOR } });
  api.json("GET", "/v1/counselors/me/sessions", { success: true, data: [] });
  await page.goto("/setup-profile?token=ci-fake-invite");

  await expect(page.getByLabel("Credentials", { exact: true })).toHaveValue("");
  const areas = page.getByRole("group", { name: "Areas of expertise", exact: true });
  await expect(areas.getByRole("button", { pressed: true })).toHaveCount(0);
  await expect(areas.getByText("0 of 6 chosen.")).toBeVisible();
  await expect(page.getByLabel("About you", { exact: true })).toHaveValue("");

  await page.getByLabel("Choose a password", { exact: true }).fill("long-enough-1");
  await page.getByLabel("Credentials", { exact: true }).fill("  MA Counseling  ");
  await areas.getByRole("button", { name: "Sleep", exact: true }).click();
  await page.getByRole("button", { name: "Finish and sign in" }).click();
  await expect(page).toHaveURL(/\/$/);

  const body = api.lastBody("POST", "/v1/counselors/setup-profile") as Record<string, unknown>;
  expect(body.credentials).toBe("MA Counseling");
  expect(body.expertise).toEqual(["sleep"]);
  expect(body).not.toHaveProperty("specializations");
  expect(body.bio).toBe("");
  for (const old of OLD_DEFAULTS) expect(JSON.stringify(body)).not.toContain(old);
});

test("empty credentials block the submit with a message next to the field", async ({ page, api }) => {
  api.json("POST", "/v1/counselors/verify-invite", { success: true, data: INVITE });
  await page.goto("/setup-profile?token=ci-fake-invite");

  await page.getByLabel("Choose a password", { exact: true }).fill("long-enough-1");
  await page.getByLabel("Credentials", { exact: true }).fill("   ");
  await page.getByRole("button", { name: "Finish and sign in" }).click();

  const field = page.getByLabel("Credentials", { exact: true });
  await expect(page.getByRole("alert").filter({ hasText: "Enter your credentials." })).toBeVisible();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toBeFocused();
  expect(api.count("POST", "/v1/counselors/setup-profile")).toBe(0);

  // Typing clears the message.
  await field.fill("MA Counseling");
  await expect(page.getByText("Enter your credentials.")).toHaveCount(0);
});

test("credentials sent with the invitation prefill the field", async ({ page, api }) => {
  // verify-invite does not return credentials today; the page uses them if it ever does.
  api.json("POST", "/v1/counselors/verify-invite", { success: true, data: { ...INVITE, credentials: "MSW, Registered Counselor" } });
  await page.goto("/setup-profile?token=ci-fake-invite");
  await expect(page.getByLabel("Credentials", { exact: true })).toHaveValue("MSW, Registered Counselor");
});

test("a server error on submit is announced", async ({ page, api }) => {
  api.json("POST", "/v1/counselors/verify-invite", { success: true, data: INVITE });
  api.json("POST", "/v1/counselors/setup-profile", { error: { code: "ALREADY_ACTIVATED", message: "This account is already set up. Sign in instead." } }, 409);
  await page.goto("/setup-profile?token=ci-fake-invite");
  await page.getByLabel("Choose a password", { exact: true }).fill("long-enough-1");
  await page.getByLabel("Credentials", { exact: true }).fill("MA Counseling");
  await page.getByRole("button", { name: "Anxiety", exact: true }).click();
  await page.getByRole("button", { name: "Finish and sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "This account is already set up. Sign in instead." })).toBeVisible();
  await expect(page).toHaveURL(/\/setup-profile/);
});

test("a network failure while checking the invite offers Try again", async ({ page, api }) => {
  api.down("POST", "/v1/counselors/verify-invite");
  await page.goto("/setup-profile?token=ci-fake-invite");
  await expect(page.getByRole("heading", { level: 1, name: "Could not check your invite" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveText("Check your connection and try again.");

  api.json("POST", "/v1/counselors/verify-invite", { success: true, data: INVITE });
  await page.getByRole("button", { name: "Try again" }).click();
  // Focus lands on the new screen's heading, not on <body>.
  await expect(page.getByRole("heading", { level: 1, name: "Set up your profile" })).toBeFocused();
  expect(api.count("POST", "/v1/counselors/verify-invite")).toBe(2);
});

for (const status of [502, 503, 504]) {
  test(`a ${status} while checking the invite offers Try again, not "link does not work"`, async ({ page, api }) => {
    api.json("POST", "/v1/counselors/verify-invite", { error: "Service Unavailable" }, status);
    await page.goto("/setup-profile?token=ci-fake-invite");
    await expect(page.getByRole("heading", { level: 1, name: "Could not check your invite" })).toBeVisible();
    await expect(page.getByRole("alert")).toHaveText("Check your connection and try again.");
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(page.getByText("This invite link does not work")).toHaveCount(0);
  });
}

test("a second failure after Try again is announced and focused", async ({ page, api }) => {
  api.json("POST", "/v1/counselors/verify-invite", { error: "Service Unavailable" }, 503);
  await page.goto("/setup-profile?token=ci-fake-invite");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => api.count("POST", "/v1/counselors/verify-invite")).toBe(2);
  const heading = page.getByRole("heading", { level: 1, name: "Could not check your invite" });
  await expect(heading).toBeFocused();
  await expect(page.getByRole("alert")).toHaveText("Check your connection and try again.");
});

test("a rejected link after Try again is announced and focused", async ({ page, api }) => {
  api.json("POST", "/v1/counselors/verify-invite", { error: "Service Unavailable" }, 503);
  await page.goto("/setup-profile?token=ci-fake-invite");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();

  api.json("POST", "/v1/counselors/verify-invite", { error: { code: "INVALID_INVITE", message: "Invitation link is invalid or expired" } }, 400);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "This invite link does not work" })).toBeFocused();
  await expect(page.getByRole("alert")).toHaveText("Invitation link is invalid or expired");
  // A rejected link cannot be fixed by retrying.
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
});

test("a 429 while checking the invite offers Try again, not \"link does not work\"", async ({ page, api }) => {
  // The backend's general rate limiter covers verify-invite.
  api.json("POST", "/v1/counselors/verify-invite", { error: "Too many requests" }, 429);
  await page.goto("/setup-profile?token=ci-fake-invite");
  await expect(page.getByRole("heading", { level: 1, name: "Could not check your invite" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveText("Too many attempts right now. Wait a minute, then try again.");
  await expect(page.getByText("This invite link does not work")).toHaveCount(0);

  api.json("POST", "/v1/counselors/verify-invite", { success: true, data: INVITE });
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Set up your profile" })).toBeFocused();
});
