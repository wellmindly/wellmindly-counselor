import { test, expect, COUNSELOR, COUNSELOR_PROFILE } from "./fixtures";

/* ============================================================================
   Areas of expertise (C-24): a fixed list of chips, 1 to 6, in the
   counselor's order. Setup and Profile send `expertise` keys, never free text.
   ========================================================================= */

const INVITE = { email: "new.counselor@example.test", firstName: "Sam", lastName: "Rivera" };

test.describe("invite setup", () => {
  test.beforeEach(async ({ page, api }) => {
    api.json("POST", "/v1/counselors/verify-invite", { success: true, data: INVITE });
    api.json("POST", "/v1/counselors/setup-profile", { success: true, data: { token: "ci-fake-token", user: COUNSELOR } });
    api.json("GET", "/v1/counselors/me/sessions", { success: true, data: [] });
    await page.goto("/setup-profile?token=ci-fake-invite");
    await page.getByLabel("Choose a password", { exact: true }).fill("long-enough-1");
    await page.getByLabel("Credentials", { exact: true }).fill("MA Counseling");
  });

  test("no area chosen blocks the submit with a message, and focus moves to the list", async ({ page, api, pageErrors }) => {
    const areas = page.getByRole("group", { name: "Areas of expertise", exact: true });
    await page.getByRole("button", { name: "Finish and sign in" }).click();
    await expect(areas.getByRole("alert")).toHaveText("Choose at least one area of expertise.");
    await expect(areas).toHaveAttribute("aria-invalid", "true");
    await expect(areas.getByRole("button", { name: "Academic stress", exact: true })).toBeFocused();
    expect(api.count("POST", "/v1/counselors/setup-profile")).toBe(0);

    await areas.getByRole("button", { name: "Burnout", exact: true }).click();
    await expect(page.getByText("Choose at least one area of expertise.")).toHaveCount(0);
    await page.getByRole("button", { name: "Finish and sign in" }).click();
    await expect(page).toHaveURL(/\/$/);
    expect((api.lastBody("POST", "/v1/counselors/setup-profile") as Record<string, unknown>).expertise).toEqual(["burnout"]);
    expect(pageErrors).toEqual([]);
  });

  test("at most 6 areas, and the order set with Move up / Move down is the order sent", async ({ page, api, nativeDialogs }) => {
    const areas = page.getByRole("group", { name: "Areas of expertise", exact: true });
    for (const name of ["Sleep", "Anxiety", "Burnout", "Grief & loss", "Trauma", "Family issues"]) {
      await areas.getByRole("button", { name, exact: true }).click();
    }
    await expect(areas.getByText("6 of 6 chosen. Remove one to choose another.")).toBeVisible();
    await expect(areas.getByRole("button", { name: "Career & direction", exact: true })).toBeDisabled();
    await expect(areas.getByRole("button", { pressed: true })).toHaveCount(6);

    // Un-choosing one makes room again.
    await areas.getByRole("button", { name: "Trauma", exact: true }).click();
    await expect(areas.getByRole("button", { name: "Career & direction", exact: true })).toBeEnabled();
    await areas.getByRole("button", { name: "Career & direction", exact: true }).click();

    // Burnout to the top; Sleep to the end, where its Move down does nothing and keeps focus.
    await areas.getByRole("button", { name: "Move Burnout up" }).click();
    await areas.getByRole("button", { name: "Move Burnout up" }).click();
    const sleepDown = areas.getByRole("button", { name: "Move Sleep down" });
    for (let i = 0; i < 4; i++) await sleepDown.click();
    await expect(sleepDown).toHaveAttribute("aria-disabled", "true");
    await expect(sleepDown).toBeFocused();
    await page.keyboard.press("Enter"); // no-op at the end
    await expect(sleepDown).toBeFocused();
    await expect(areas.getByRole("button", { name: "Move Burnout up" })).toHaveAttribute("aria-disabled", "true");

    const order = areas.getByRole("list", { name: "Your order" }).getByRole("listitem");
    await expect(order).toHaveText([
      /^1\.Burnout/, /^2\.Anxiety/, /^3\.Grief & loss/, /^4\.Family issues/, /^5\.Career & direction/, /^6\.Sleep/,
    ]);

    await page.getByRole("button", { name: "Finish and sign in" }).click();
    await expect(page).toHaveURL(/\/$/);
    expect((api.lastBody("POST", "/v1/counselors/setup-profile") as Record<string, unknown>).expertise).toEqual([
      "burnout", "anxiety", "grief", "family", "career", "sleep",
    ]);
    expect(nativeDialogs).toEqual([]);
  });
});

test.describe("profile", () => {
  test("saved areas start chosen in their order, and a save sends the new order", async ({ page, api, signIn, pageErrors }) => {
    api.json("GET", "/v1/counselors/me/profile", {
      success: true,
      data: { ...COUNSELOR_PROFILE, specializations: ["Sleep", "Anxiety"], expertise: [{ key: "sleep", label: "Sleep" }, { key: "anxiety", label: "Anxiety" }] },
    });
    api.json("PUT", "/v1/counselors/me/profile", { success: true, data: {} });
    await signIn();
    await page.goto("/profile");

    const areas = page.getByRole("group", { name: "Areas of expertise", exact: true });
    await expect(areas.getByRole("button", { name: "Sleep", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(areas.getByRole("button", { name: "Anxiety", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(areas.getByText("2 of 6 chosen.")).toBeVisible();
    await expect(areas.getByText("Students see your top 3 first; change the order below.")).toBeVisible();

    await areas.getByRole("button", { name: "Move Anxiety up" }).click();
    await areas.getByRole("button", { name: "Exam anxiety", exact: true }).click();
    await page.getByRole("button", { name: "Save profile" }).click();
    await expect(page.getByText("Profile saved.")).toBeVisible();

    const body = api.lastBody("PUT", "/v1/counselors/me/profile") as Record<string, unknown>;
    expect(body.expertise).toEqual(["anxiety", "sleep", "exam_anxiety"]);
    expect(body).not.toHaveProperty("specializations");
    expect(pageErrors).toEqual([]);
  });

  test("an older profile without expertise keeps only text that matches an area", async ({ page, api, signIn }) => {
    api.json("GET", "/v1/counselors/me/profile", {
      success: true,
      data: { ...COUNSELOR_PROFILE, specializations: ["Burnout", "Stress Management", "CBT"], expertise: undefined },
    });
    await signIn();
    await page.goto("/profile");
    const areas = page.getByRole("group", { name: "Areas of expertise", exact: true });
    await expect(areas.getByRole("button", { name: "Burnout", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(areas.getByRole("button", { pressed: true })).toHaveCount(1);
  });

  test("a legacy profile with 7 areas shows all 7 and blocks the save until one is removed", async ({ page, api, signIn, pageErrors }) => {
    const seven = [
      { key: "procrastination", label: "Procrastination & focus" },
      { key: "anxiety", label: "Anxiety" },
      { key: "low_mood", label: "Low mood & depression" },
      { key: "self_harm", label: "Self-harm & suicidal thoughts" },
      { key: "relationships", label: "Relationships" },
      { key: "lgbtq", label: "LGBTQ+ affirmative" },
      { key: "gender_identity", label: "Gender & identity" },
    ];
    api.json("GET", "/v1/counselors/me/profile", {
      success: true,
      data: { ...COUNSELOR_PROFILE, specializations: seven.map((e) => e.label), expertise: seven },
    });
    api.json("PUT", "/v1/counselors/me/profile", { success: true, data: {} });
    await signIn();
    await page.goto("/profile");

    const areas = page.getByRole("group", { name: "Areas of expertise", exact: true });
    await expect(areas.getByRole("button", { pressed: true })).toHaveCount(7);
    for (const e of seven) await expect(areas.getByRole("button", { name: e.label, exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(areas.getByRole("list", { name: "Your order" }).getByRole("listitem")).toHaveCount(7);
    await expect(areas.getByText("7 chosen \u2014 the limit is 6. Remove one to save.")).toBeVisible();
    // Adding is blocked; nothing was dropped silently.
    await expect(areas.getByRole("button", { name: "Sleep", exact: true })).toBeDisabled();

    await page.getByRole("button", { name: "Save profile" }).click();
    await expect(areas.getByRole("alert")).toHaveText("Choose at most 6 areas of expertise.");
    // Focus lands on the first chosen area, not on a disabled chip.
    await expect(areas.getByRole("button", { name: "Procrastination & focus", exact: true })).toBeFocused();
    expect(api.count("PUT", "/v1/counselors/me/profile")).toBe(0);

    // The counselor chooses which one to drop.
    await areas.getByRole("button", { name: "Relationships", exact: true }).click();
    await expect(page.getByText("Choose at most 6 areas of expertise.")).toHaveCount(0);
    await expect(areas.getByText("6 of 6 chosen. Remove one to choose another.")).toBeVisible();
    await page.getByRole("button", { name: "Save profile" }).click();
    await expect(page.getByText("Profile saved.")).toBeVisible();
    expect((api.lastBody("PUT", "/v1/counselors/me/profile") as Record<string, unknown>).expertise).toEqual([
      "procrastination", "anxiety", "low_mood", "self_harm", "lgbtq", "gender_identity",
    ]);
    expect(pageErrors).toEqual([]);
  });

  test("removing every area blocks the save with a message", async ({ page, api, signIn }) => {
    await signIn();
    await page.goto("/profile");
    const areas = page.getByRole("group", { name: "Areas of expertise", exact: true });
    await areas.getByRole("button", { name: "Anxiety", exact: true }).click();
    await expect(areas.getByText("0 of 6 chosen.")).toBeVisible();
    await page.getByRole("button", { name: "Save profile" }).click();
    await expect(areas.getByRole("alert")).toHaveText("Choose at least one area of expertise.");
    await expect(areas.getByRole("button", { name: "Academic stress", exact: true })).toBeFocused();
    expect(api.count("PUT", "/v1/counselors/me/profile")).toBe(0);
  });

  test("when the list cannot be loaded, the bundled list is shown", async ({ page, api, signIn, pageErrors }) => {
    api.json("GET", "/v1/counselors/expertise-areas", { error: "not found" }, 404);
    await signIn();
    await page.goto("/profile");
    const areas = page.getByRole("group", { name: "Areas of expertise", exact: true });
    await expect(areas.getByRole("button", { name: "Men's issues", exact: true })).toBeVisible();
    await expect(areas.getByRole("button", { name: "Anxiety", exact: true })).toHaveAttribute("aria-pressed", "true");
    expect(api.count("GET", "/v1/counselors/expertise-areas")).toBeGreaterThan(0);
    expect(pageErrors).toEqual([]);
  });
});
