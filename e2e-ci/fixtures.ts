import { test as base, expect, type Route } from "@playwright/test";

/* ============================================================================
   Shared fixtures for the CI suite.

   Every request that does not go to the preview origin is intercepted:

     - `/api/...` is answered from the table registered with `api.on(...)`;
       a route nobody registered gets a 404 `{ error }` (the app has to cope).
     - anything else (fonts, analytics) is aborted.

   So the suite works without network access and can never hit production.
   Paths are relative to /api, so the counselor routes are `/v1/counselors/...`.
   ========================================================================= */

type Handler = (route: Route) => Promise<void> | void;

export interface RecordedRequest {
  method: string;
  path: string;
  body: unknown;
}

export class ApiMock {
  private table = new Map<string, Handler>();
  /** Every API call the page made, as "METHOD /path". */
  readonly calls: string[] = [];
  /** The same calls with their parsed JSON bodies, in order. */
  readonly requests: RecordedRequest[] = [];

  /** Register a handler for `METHOD /path` (path relative to /api, no query string). */
  on(method: string, path: string, handler: Handler): this {
    this.table.set(`${method.toUpperCase()} ${path}`, handler);
    return this;
  }

  json(method: string, path: string, body: unknown, status = 200): this {
    return this.on(method, path, (route) =>
      route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }),
    );
  }

  /** Make the API unreachable, as on a dead connection. */
  down(method: string, path: string): this {
    return this.on(method, path, (route) => route.abort("connectionrefused"));
  }

  /** How many times `METHOD /path` was called. */
  count(method: string, path: string): number {
    return this.calls.filter((c) => c === `${method.toUpperCase()} ${path}`).length;
  }

  /** The body of the most recent `METHOD /path` call, or undefined. */
  lastBody(method: string, path: string): unknown {
    const hits = this.requests.filter((r) => r.method === method.toUpperCase() && r.path === path);
    return hits[hits.length - 1]?.body;
  }

  async handle(route: Route): Promise<void> {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace(/^\/api/, "");
    const key = `${req.method()} ${path}`;
    this.calls.push(key);
    let body: unknown = undefined;
    try {
      body = req.postDataJSON();
    } catch {
      body = req.postData();
    }
    this.requests.push({ method: req.method(), path, body });
    const handler = this.table.get(key);
    if (handler) return handler(route);
    return route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({ error: "not mocked in CI" }),
    });
  }
}

/** The fixed list served by GET /v1/counselors/expertise-areas (wellmindly-backend src/lib/expertiseAreas.ts). */
export const EXPERTISE_AREAS = [
  { key: "academic_stress", label: "Academic stress" },
  { key: "exam_anxiety", label: "Exam anxiety" },
  { key: "anxiety", label: "Anxiety" },
  { key: "low_mood", label: "Low mood & depression" },
  { key: "burnout", label: "Burnout" },
  { key: "procrastination", label: "Procrastination & focus" },
  { key: "sleep", label: "Sleep" },
  { key: "self_esteem", label: "Self-esteem & confidence" },
  { key: "relationships", label: "Relationships" },
  { key: "family", label: "Family issues" },
  { key: "loneliness", label: "Loneliness & homesickness" },
  { key: "career", label: "Career & direction" },
  { key: "grief", label: "Grief & loss" },
  { key: "trauma", label: "Trauma" },
  { key: "self_harm", label: "Self-harm & suicidal thoughts" },
  { key: "lgbtq", label: "LGBTQ+ affirmative" },
  { key: "gender_identity", label: "Gender & identity" },
  { key: "mens_issues", label: "Men's issues" },
];

export const COUNSELOR = {
  id: "ci-counselor",
  email: "counselor@example.test",
  firstName: "Dana",
  lastName: "Counselor",
  role: "COUNSELOR",
  timezone: "UTC",
};

export const COUNSELOR_PROFILE = {
  id: "ci-counselor-profile",
  credentials: "MSc Psychology",
  specializations: ["Anxiety"],
  expertise: [{ key: "anxiety", label: "Anxiety" }],
  bio: "CI counselor",
  phone: "",
  avatarUrl: "",
  user: COUNSELOR,
};

interface Fixtures {
  api: ApiMock;
  /** Uncaught exceptions thrown in the page. */
  pageErrors: string[];
  /** Native dialogs (alert/confirm/prompt) the page opened. The app must never use them. */
  nativeDialogs: string[];
  /** Whether the cookie bar is dismissed automatically (default) or left on screen. */
  cookieBar: "dismiss" | "keep";
  /** Sign in as a fake counselor (localStorage token) before the page loads, with the profile endpoint mocked. */
  signIn: () => Promise<void>;
}

export const test = base.extend<Fixtures>({
  cookieBar: ["dismiss", { option: true }],

  // Auto: network isolation must apply to every test, including ones that never
  // register a mock, or an unmocked call would reach the real API.
  api: [async ({ context, baseURL }, use) => {
    const api = new ApiMock();
    const appOrigin = new URL(baseURL!).origin;
    await context.route(
      (url) => url.origin !== appOrigin,
      (route) => {
        if (new URL(route.request().url()).pathname.startsWith("/api/")) return api.handle(route);
        return route.abort("blockedbyclient");
      },
    );
    api.json("GET", "/v1/counselors/me/profile", { success: true, data: COUNSELOR_PROFILE });
    api.json("GET", "/v1/counselors/expertise-areas", { success: true, data: EXPERTISE_AREAS, meta: { max: 6 } });
    await use(api);
  }, { auto: true }],

  // Auto: choose "Essentials" whenever the cookie banner appears, so it never
  // covers the page under test. Tests about the banner opt out with cookieBar "keep".
  page: async ({ page, cookieBar }, use) => {
    if (cookieBar === "dismiss") {
      await page.addLocatorHandler(
        page.getByRole("region", { name: "Cookie and Privacy Consent" }).getByRole("button", { name: /^Essentials/ }),
        (essentials) => essentials.click(),
      );
    }
    await use(page);
  },

  pageErrors: [async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await use(errors);
  }, { auto: true }],

  // Auto, and every dialog is dismissed so the page cannot hang on one; tests assert the list is empty.
  nativeDialogs: [async ({ page }, use) => {
    const seen: string[] = [];
    page.on("dialog", (d) => {
      seen.push(`${d.type()}: ${d.message()}`);
      void d.dismiss();
    });
    await use(seen);
  }, { auto: true }],

  signIn: async ({ context }, use) => {
    await use(async () => {
      await context.addInitScript(() => {
        localStorage.setItem("counselor_token", "ci-fake-token");
      });
    });
  },
});

export { expect };
