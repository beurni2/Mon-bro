// A visit to a shop's public page (W03; ADR-099, ADR-101; docs/plans/stage-6-web-boutiques.md; T7, T9, T16): one for
// each time someone opens it, none for a robot, and nothing of who.
import { expect, test } from "@playwright/test";

const API = "http://127.0.0.1:4120"; // playwright.config.ts API_PORT
const PLANTED = "PLANTED-by-the-visitor";

interface Visit {
  readonly path: string;
  readonly body: string;
  readonly headers: readonly string[];
  readonly values: string;
}
const visits = async () => (await (await fetch(`${API}/__test/visits`)).json()) as Visit[];
const reset = () => fetch(`${API}/__test/reset`, { method: "POST" });

test("a page opened is one visit, told to the API without a word of who, and another the next time", async ({
  page,
  context,
}) => {
  await reset();
  await context.addCookies([{ name: "session", value: PLANTED, url: "http://localhost:3100" }]);
  await page.goto(`/boutique/sf_boutique_a?from=${PLANTED}`);
  await expect.poll(async () => (await visits()).length).toBe(1);
  const [visit] = await visits();
  expect(visit).toMatchObject({ path: "/v1/storefronts/sf_boutique_a/visits", body: '{"opened":"page"}' });
  expect(visit?.values).not.toContain(PLANTED);
  expect(visit?.headers).not.toContain("cookie");
  expect(visit?.headers).not.toContain("referer");
  // Nothing of it stays on the phone.
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  await (await context.newPage()).goto("/boutique/sf_boutique_a");
  await expect.poll(async () => (await visits()).length).toBe(2);
});

test("a plan or another page looked at and back, and a refresh, are the same visit", async ({ page }) => {
  await reset();
  await page.goto("/boutique/sf_boutique_a");
  await expect.poll(async () => (await visits()).length).toBe(1);
  // Each of these loads or shows the page again: a beacon would leave before the page is quiet.
  await page.getByRole("contentinfo").getByRole("link").first().click(); // The site's own link: the page isn't loaded anew.
  await expect(page).not.toHaveURL(/boutique/u);
  await page.goBack({ waitUntil: "networkidle" });
  await expect(page.locator(".storefront")).toBeVisible();
  await page.goto("/confidentialite");
  await page.goBack({ waitUntil: "networkidle" });
  await expect(page.locator(".storefront")).toBeVisible();
  await page.reload({ waitUntil: "networkidle" });
  expect(await visits()).toHaveLength(1);
});

test("a page prepared behind another isn't a visit until it's looked at, then once", async ({ page }) => {
  await reset();
  await page.addInitScript(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
  });
  const beacons: string[] = [];
  page.on("request", (sent) => {
    if (sent.method() === "POST") beacons.push(new URL(sent.url()).pathname);
  });
  await page.goto("/boutique/sf_boutique_a", { waitUntil: "networkidle" });
  expect(beacons).toEqual([]);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    for (let i = 0; i < 2; i += 1) document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(async () => (await visits()).length).toBe(1);
  expect(beacons).toEqual(["/boutique/sf_boutique_a/visite"]);
});

test("a robot's read, an unknown shop and another site's press add nothing, and look alike (T7)", async ({
  request,
}) => {
  await reset();
  await request.get("/boutique/sf_boutique_a", { headers: { "user-agent": "WhatsApp/2.23.20.0" } });
  const answer = async (id: string, site: string) => {
    const response = await request.post(`/boutique/${id}/visite`, { headers: { "sec-fetch-site": site } });
    return [response.status(), await response.text(), response.headers()["cache-control"]];
  };
  expect(await answer("sf_boutique_a", "cross-site")).toEqual([204, "", "no-store"]);
  expect(await visits()).toEqual([]);
  // The API says there's no such shop, or can't be asked: the page's own answer doesn't change.
  expect(await answer("inconnu", "same-origin")).toEqual([204, "", "no-store"]);
  expect(await answer("a%2Fb", "same-origin")).toEqual([204, "", "no-store"]);
  expect((await visits()).map(({ path }) => path)).toEqual(["/v1/storefronts/inconnu/visits"]);
});
