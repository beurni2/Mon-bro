// Shared steps for Studio's smoke tests.
import AxeBuilder from "@axe-core/playwright";
import { expect, type BrowserContext, type Locator, type Page } from "@playwright/test";

import { seal, unseal } from "../src/seal.ts";
import { builtId, withoutBuildId } from "./build-id.ts";
import { COOKIE_KEY } from "./key.ts";

export const BASE = "http://localhost:3200";

/** The test-only front between Studio and Prism (e2e/api-front.ts; playwright.config.ts). */
export const FRONT = "http://127.0.0.1:4111";

/** The page's HTML and its data, without the build's random id, to look for the ids it shouldn't carry (T9). */
export const sentHtml = async (page: Page): Promise<string> => withoutBuildId(await page.content(), builtId());

interface Seen {
  readonly method: string;
  readonly path: string;
  readonly bearer: string | null;
  readonly installation: string | null;
  readonly idempotencyKey: string | null;
  readonly ifMatch: string | null;
  readonly fields: Readonly<Record<string, string>>;
  readonly body: Record<string, unknown> | null;
}

/** What Studio's server sent the API since the last reset: each request's method, path, token,
 * Idempotency-Key and If-Match, the `installation_id` in its body, a geography change's, a
 * switch's or a decision's fields, and the body as sent (e2e/api-front.ts). */
export async function seenByApi(): Promise<Seen[]> {
  const answer = await fetch(`${FRONT}/__test/seen`);
  return (await answer.json()) as Seen[];
}

export async function resetSeen(): Promise<void> {
  await fetch(`${FRONT}/__test/reset`);
}

/** Chooses the mock's fixture per operation (Prism's `Prefer` header, through `mb_mock`). Who is
 * looking is the frames' operator, Ben, an administrator, unless the test says otherwise; without a
 * call here it's the contract's first example, an administrator whose account has no name. */
export async function mock(context: BrowserContext, choices: Readonly<Record<string, string>>): Promise<void> {
  const chosen = { getStudioOverview: "example=web-admin", ...choices };
  await context.addCookies([{ name: "mb_mock", value: JSON.stringify(chosen), url: BASE }]);
}

/** The menu's areas: at the left from 768 points, in the drawer below it (one shows at a time). */
export const menu = (page: Page): Locator => page.getByRole("navigation", { name: "Navigation de Founder Studio" });

/** The pages of the area the page is in, above its title. */
export const pagesOf = (page: Page, area: string): Locator =>
  page.getByRole("navigation", { name: `Pages · ${area}`, exact: true });

/** The way back above a page's title, on a page below a list. */
export const wayBack = (page: Page): Locator => page.locator(".way-back").getByRole("link");

/** Where a page stands (src/areas.ts): its area marked in the menu and no other, and, among the
 * area's pages, its own, or the way back to it from a page below it. */
export async function standsIn(
  page: Page,
  area: string,
  at: { readonly tab: string } | { readonly back: string } | null,
): Promise<void> {
  await expect(menu(page).locator("[aria-current]")).toHaveText([area]);
  if (at === null) {
    await expect(page.getByRole("navigation", { name: /^Pages · /u })).toHaveCount(0);
    await expect(wayBack(page)).toHaveCount(0);
  } else if ("tab" in at) {
    await expect(pagesOf(page, area).locator("[aria-current]")).toHaveText([at.tab]);
    await expect(wayBack(page)).toHaveCount(0);
  } else {
    await expect(page.getByRole("navigation", { name: /^Pages · /u })).toHaveCount(0);
    await expect(wayBack(page)).toHaveText(`Retour : ${at.back}`);
  }
}

/** From the skip link, the menu's areas one after the other, then the way out in the header. */
export async function tabThroughFrame(page: Page): Promise<void> {
  const areas = await menu(page).getByRole("link").all();
  for (const area of areas) {
    await page.keyboard.press("Tab");
    await expect(area).toBeFocused();
  }
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Se déconnecter" })).toBeFocused();
}

/** Who confirms a decision and when it takes effect, said once, right over its button (handoff 4's
 * parts 2 and 8), in place of the card "Accès à la décision". */
export async function confirmedBy(
  page: Page,
  button: Locator,
  words = "Ben · Administration · à la confirmation",
): Promise<void> {
  // The line of the action that is open: a closed one has its own.
  const line = page.getByText(words, { exact: true }).filter({ visible: true });
  await expect(line).toHaveCount(1);
  const [above, below] = [await box(line), await box(button)];
  expect(above.y + above.height).toBeLessThanOrEqual(below.y);
  expect(below.y - (above.y + above.height)).toBeLessThan(40);
  await expect(page.getByRole("region", { name: "Accès à la décision" })).toHaveCount(0);
}

/** The cookies Studio seals (src/cookies.ts); the installation id isn't. */
const SEALED = new Set(["__Host-mb_signin", "__Host-mb_second_factor", "__Host-mb_asked", "__Host-mb_session"]);

/** Studio's environment in the smoke tests, for sealing and opening its cookies here. */
export const STUDIO_ENV = { NODE_ENV: "production", MONBRO_STUDIO_COOKIE_KEY: COOKIE_KEY } as const;

/** Plants one of Studio's own cookies, as its server would have set it (src/session.ts), sealed
 * with the test key when Studio seals it. `inClear` plants the value as it is, for the tests of
 * what Studio refuses. */
export async function plant(
  context: BrowserContext,
  name: string,
  value: object | string,
  { inClear = false } = {},
): Promise<void> {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  const stored = SEALED.has(name) && !inClear ? await seal(name, text, STUDIO_ENV) : encodeURIComponent(text);
  await context.addCookies([
    {
      name,
      value: stored,
      domain: "localhost",
      path: "/",
      httpOnly: true,
      secure: true,
      sameSite: "Strict",
    },
  ]);
}

/** What one of Studio's sealed cookies holds, opened with the test key; null when it has none. */
export async function opened(context: BrowserContext, name: string): Promise<string | null> {
  const value = (await context.cookies()).find((c) => c.name === name)?.value;
  return unseal(name, value, STUDIO_ENV);
}

/** The mock's clock: Wednesday 2 December 2026, 08:40 UTC (packages/contracts fixtures). */
export const SERVER_TIME = "2026-12-02T08:40:00Z";

export const studioSession = (accessLeftSeconds = 900) => ({
  access_token: "mock-access-token-studio",
  access_expires_at: new Date(Date.parse(SERVER_TIME) + accessLeftSeconds * 1000).toISOString(),
  refresh_token: "mock-refresh-token-studio",
  refresh_expires_at: "2026-12-02T20:40:00Z",
  server_time: SERVER_TIME,
  received_at: Date.now(),
});

/** A refusal while an earlier send is still in doubt (it got no answer, and then either the operator
 * changed what they sent, so it went under another key, or the API refused the same key without
 * settling it, src/command.ts settlesDoubt): only this send is said not to have gone, whichever action
 * the earlier one was, and the earlier one may have been recorded (`earlier`, the flow's words). No
 * title says "non enregistré" over it, and nothing says "Rien n’a été …". */
export async function notTaken(page: Page, earlier: string): Promise<void> {
  const title = page.locator("#result-title, #problem-title");
  await expect(title).toHaveText("Cet envoi n’a pas abouti");
  await expect(title).toBeFocused();
  await expect(page.getByRole("alert").filter({ has: title })).toBeVisible();
  await expect(page.getByText(earlier, { exact: true })).toBeVisible();
  await expect(page.getByText(/[Rr]ien n’a été|peut-être (?:envoyée|enregistrée)$/u)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /non (?:enregistré|fait|créé|archivé|arrêté|ouvert)/u })).toHaveCount(
    0,
  );
}

/** No WCAG 2.2 A or AA violation axe can find (docs/TECH-DESIGN.md section 9). */
export async function accessible(page: Page): Promise<void> {
  // Next sets the title after a navigation: wait for it, and fail if it never comes.
  await expect(page).toHaveTitle(/Founder Studio/u);
  await inPlace(page);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

const WIDTHS = [
  { suffix: "390", width: 390, height: 844, text: 1 },
  { suffix: "320", width: 320, height: 720, text: 1 },
  { suffix: "390-200", width: 390, height: 844, text: 2 },
  { suffix: "1280", width: 1280, height: 800, text: 1 },
] as const;

/** An element's box on the page, failing when it isn't shown (a layout test measures what it sees). */
export async function box(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const found = await locator.boundingBox();
  if (found === null) throw new Error(`The element has no box: it isn't shown (${String(locator)}).`);
  return found;
}

/** The page's parts at their places. A part the server sends after the page's first arrives hidden, and React puts it in
 * place up to 0.3 s later: a test can read its words while the page still shows its loading frame. A part that isn't
 * whole yet holds a `P:` template where the rest will go, and isn't waited for: a page that loads is seen loading. */
export async function inPlace(page: Page): Promise<void> {
  await page.waitForFunction(() => document.querySelector('[hidden][id^="S:"]:not(:has(template[id^="P:"]))') === null);
}

/** Screenshots a state at 390 and 320 points, at 200 % text, and at 1280 (CLAUDE.md, "Snapshot
 * every state"), or at the sizes given, into screens/ for the evidence branch, checking nothing
 * overflows sideways. */
export async function shoot(page: Page, state: string, only?: readonly string[]): Promise<void> {
  await inPlace(page);
  // The pointer off every control, so that no link is shot underlined by the hover of the last click.
  await page.mouse.move((page.viewportSize()?.width ?? 1280) - 1, 0);
  for (const { suffix, width, height, text } of WIDTHS.filter((w) => only === undefined || only.includes(w.suffix))) {
    await page.setViewportSize({ width, height });
    await page.evaluate((scale) => {
      document.documentElement.style.fontSize = `${String(scale * 100)}%`;
    }, text);
    const wide = await page.evaluate(() => {
      const limit = document.documentElement.clientWidth;
      if (document.documentElement.scrollWidth <= limit) return [];
      return [...document.querySelectorAll("body *")]
        .filter((e) => e.getBoundingClientRect().right > limit + 0.5)
        .map(
          (e) => `${e.tagName.toLowerCase()}.${e.className} (${String(Math.round(e.getBoundingClientRect().right))})`,
        )
        .slice(0, 6);
    });
    expect(wide, `${state} at ${suffix} scrolls sideways`).toEqual([]);
    // From the top, where the menu that stays in view while the page scrolls stands at its own place.
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    await page.screenshot({ path: `screens/${state}-${suffix}.png`, fullPage: true });
  }
  // A picture named for a loading page shows one: the answer didn't come while it was taken.
  if (state.endsWith("-chargement")) await expect(page.locator(".loading"), state).toBeVisible();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "";
  });
  await page.setViewportSize({ width: 1280, height: 800 });
}

/** What a page says under a label, in one of its facts (app/(studio)/facts.tsx). */
export function fact(within: Page | Locator, label: string): Locator {
  const page = "page" in within ? within.page() : within;
  return within.locator(".facts > div", { has: page.locator("dt").getByText(label, { exact: true }) }).locator("dd");
}

/** The page's scripts run: a field typed in before them would be read again as the server sent it. */
export async function scripted(page: Page, form: string): Promise<void> {
  await page.waitForFunction(
    (selector) => Object.keys(document.querySelector(selector) ?? {}).some((key) => key.startsWith("__react")),
    form,
  );
}

/** What the page says of a send cut on its way (app/interrupted.tsx). */
export const cut = (page: Page): Locator => page.getByRole("alert", { name: "Connexion interrompue" });

/** Drops what Studio answers to the next `times` sends, once Studio has done its work (`arrived`) or
 * before anything reaches it. */
export async function dropAnswers(
  page: Page,
  { times = 1, arrived }: { readonly times?: number; readonly arrived: boolean },
): Promise<void> {
  let left = times;
  await page.route(`${BASE}/**`, async (route) => {
    if (route.request().method() !== "POST" || left === 0) return route.fallback();
    left -= 1;
    if (arrived) await route.fetch({ maxRedirects: 0 });
    return route.abort("connectionreset");
  });
}
