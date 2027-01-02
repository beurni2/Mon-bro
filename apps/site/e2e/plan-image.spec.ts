// W01's share image (spec §21; T4, T7, T9, T16, T28, T44) from the built site, as a messenger asks for it: the
// link's own tags, the picture of each state, and nothing where there's no plan to show. What the picture says
// is checked in src/plan-image.test.ts; here each is kept to be looked at.
import { mkdirSync, writeFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

const API = "http://127.0.0.1:4120"; // playwright.config.ts API_PORT
const PLANTED = "PLANTED-by-the-visitor";
const MESSENGER = {
  "user-agent": "WhatsApp/2.23.20.0",
  cookie: `session=${PLANTED}`,
  referer: `https://wa.me/${PLANTED}`,
};

test("a Plan d'offre's link names its image, whole, without a price anywhere in its words", async ({ page }) => {
  await page.goto("/plan-offre/deposit");
  const tag = (property: string) => page.locator(`meta[property="${property}"]`);
  await expect(tag("og:image")).toHaveAttribute("content", "http://localhost:3100/plan-offre/deposit/image");
  await expect(tag("og:image:type")).toHaveAttribute("content", "image/png");
  await expect(tag("og:image:width")).toHaveAttribute("content", "1200");
  await expect(tag("og:image:height")).toHaveAttribute("content", "630");
  await expect(tag("og:image:alt")).toHaveAttribute(
    "content",
    /^Plan d’offre\s: Ventilateur sur pied 16 pouces, Boutique A$/u,
  );
  const words = await page
    .locator("head meta, head title")
    .evaluateAll((all) => all.map((one) => `${one.getAttribute("content") ?? ""} ${one.textContent}`).join("\n"));
  expect(words).not.toMatch(/F\sCFA|pièces? réservées?|\d\s?000/u);
  // Where the service is down, there's no image to promise.
  // Nor where the shop's name can't be written: the price would have no shop.
  for (const id of ["refused", "unwritable"]) {
    await page.goto(`/plan-offre/${id}`);
    await expect(tag("og:image"), id).toHaveCount(0);
  }
});

test("the image of each state: 1 200 by 630, light, made for this request and kept by nobody", async ({ request }) => {
  await fetch(`${API}/__test/reset`, { method: "POST" });
  mkdirSync("screens", { recursive: true });
  for (const [id, state] of [
    ["scheduled", "pas-encore-ouvert"],
    ["nobody", "aucun-acheteur"],
    ["deposit", "campagne"],
    ["dropped", "prix-de-depart"],
    ["several_each", "plusieurs-pieces"],
    ["fees", "frais"],
    ["real", "argent-reel"],
    ["successful", "cloturee"],
    ["unsuccessful", "minimum-non-atteint"],
    ["cancelled", "annulee"],
    ["full_for_now", "complet"],
    ["suspended", "sans-nouvelles-places"],
    ["verifying", "verification"],
    ["long_names", "noms-longs"],
    ["long_dropped", "noms-longs-prix-baisse"],
    ["long_opening", "ouverture-lointaine"],
    ["capitals", "majuscules"],
  ] as const) {
    const response = await request.get(`/plan-offre/${id}/image`, { headers: MESSENGER });
    expect(response.status(), id).toBe(200);
    expect(response.headers(), id).toMatchObject({
      "content-type": "image/png",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex",
    });
    const picture = await response.body();
    expect([picture.readUInt32BE(16), picture.readUInt32BE(20)], id).toEqual([1200, 630]);
    expect(picture.length, id).toBeLessThan(300_000);
    // With the pages' widest pictures, as the evidence's sheets sort them by the end of their name.
    writeFileSync(`screens/W01-image-${state}-1280.png`, picture);
  }
  // The API hears each plan's id, and nothing of who asked.
  const seen = (await (await fetch(`${API}/__test/seen`)).json()) as {
    path: string;
    headers: string[];
    values: string;
  }[];
  expect(seen).toHaveLength(17);
  for (const { path, headers, values } of seen) {
    expect(path).toMatch(/^\/v1\/campaigns\/[a-z_]+$/u);
    expect(values).not.toContain(PLANTED);
    for (const name of ["cookie", "referer"]) expect(headers).not.toContain(name);
  }
});

test("no image for a plan the public can't see, whichever way, nor while the service is down (T7, T28)", async ({
  request,
}) => {
  for (const id of ["inconnu", "a%2Fb", "x".repeat(65), "unwritable"]) {
    const response = await request.get(`/plan-offre/${id}/image`);
    expect(response.status(), id).toBe(404);
    expect((await response.body()).length, id).toBe(0);
    expect(response.headers()["cache-control"], id).toBe("no-store");
  }
  // An address that isn't one is the site's missing page, here as anywhere.
  for (const path of ["/plan-offre/%zz/image", "/aide/%zz"]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
  for (const id of ["refused", "no_maximum", "wrong_price"]) {
    const response = await request.get(`/plan-offre/${id}/image`);
    expect(response.status(), id).toBe(503);
    expect((await response.body()).length, id).toBe(0);
    expect(response.headers(), id).toMatchObject({ "retry-after": "60", "cache-control": "no-store" });
  }
});

test("a messenger may read a link's page to show it, and no search engine lists any", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  const rules = robots.trim().split(/\n\n+/u);
  expect(rules).toEqual([
    [
      "User-Agent: WhatsApp",
      "User-Agent: facebookexternalhit",
      "User-Agent: TelegramBot",
      "Allow: /plan-offre/",
      "Allow: /plan-achat/",
      "Allow: /boutique/",
      "Disallow: /",
    ].join("\n"),
    ["User-Agent: *", "Disallow: /"].join("\n"),
  ]);
  for (const path of [
    "/",
    "/plan-offre/deposit",
    "/plan-offre/refused",
    "/plan-offre/inconnu",
    "/plan-achat/open",
    "/aide",
  ]) {
    expect((await request.get(path)).headers()["x-robots-tag"], path).toBe("noindex");
  }
});
