// Shared checks for the site's smoke tests.
import AxeBuilder from "@axe-core/playwright";
import { expect, type APIResponse, type Page } from "@playwright/test";

/** A missing page as served, with what differs on every response set aside: the nonce, the date,
 * and the address itself where the router's state repeats it. */
export async function served(response: APIResponse) {
  const csp = response.headers()["content-security-policy"] ?? "";
  const nonce = /'nonce-([^']+)'/u.exec(csp)?.[1] ?? "(none)";
  const headers = Object.fromEntries(
    Object.entries(response.headers()).filter(
      ([name]) => !["date", "content-security-policy", "x-middleware-rewrite"].includes(name),
    ),
  );
  const body = (await response.text()).replaceAll(nonce, "NONCE").replace(/\\"c\\":\[[^\]]*\]/u, "ADDRESS");
  return { status: response.status(), headers, body, csp: csp.replaceAll(nonce, "NONCE") };
}

/** No WCAG 2.2 A or AA violation axe can find (docs/TECH-DESIGN.md section 9). */
export async function accessible(page: Page): Promise<void> {
  await expect(page).toHaveTitle(/Mon Bro/u);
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

/** Screenshots a page at 390 and 320 points, at 200 % text, and at 1280 (CLAUDE.md, "Snapshot
 * every state"), into screens/ for the evidence branch, checking nothing overflows sideways. */
export async function shoot(page: Page, state: string): Promise<void> {
  for (const { suffix, width, height, text } of WIDTHS) {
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
    await page.screenshot({ path: `screens/${state}-${suffix}.png`, fullPage: true });
  }
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "";
  });
}
