// What a shop shares of its page (the founder's Mes boutiques, §9.3; docs/plans/stage-6-web-boutiques.md; T7, T9, T16,
// T47): the picture of its link, its QR code and its poster, from the built site. What the picture says is checked in
// src/storefront-image.test.ts, a photo in it too; here each is kept to be looked at.
import { mkdirSync, writeFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { shopCode } from "../src/shop-code.ts";
import { SENTINEL } from "./fixtures.ts";
import { accessible, narrowest, served, shoot } from "./helpers.ts";

const SITE = "http://localhost:3100";
const API = "http://127.0.0.1:4120"; // playwright.config.ts API_PORT
const PLANTED = "PLANTED-by-the-visitor";

const code = (page: Page) => page.getByRole("img", { name: "QR code de Maison Awa" });

test("a shop's link names its picture, whole, without a price anywhere in its words", async ({ page }) => {
  await page.goto("/boutique/sf_prix");
  const tag = (property: string) => page.locator(`meta[property="${property}"]`);
  await expect(tag("og:image")).toHaveAttribute("content", `${SITE}/boutique/sf_prix/image`);
  await expect(tag("og:image:width")).toHaveAttribute("content", "1200");
  await expect(tag("og:image:height")).toHaveAttribute("content", "630");
  await expect(tag("og:image:alt")).toHaveAttribute("content", "Maison Awa, Gounghin · Ouagadougou");
});

test("the picture and the QR code: made for this request, kept by nobody, the API told nothing of who asked", async ({
  request,
}) => {
  await fetch(`${API}/__test/reset`, { method: "POST" });
  mkdirSync("screens", { recursive: true });
  const headers = { "user-agent": "WhatsApp/2.23.20.0", cookie: `session=${PLANTED}`, referer: `https://x/${PLANTED}` };
  for (const [path, state, size] of [
    ["/boutique/sf_boutique_a/image", "image", [1200, 630]],
    ["/boutique/sf_boutique_a/qr", "qr", [1200, 1200]],
  ] as const) {
    const response = await request.get(path, { headers });
    expect(response.status(), path).toBe(200);
    expect(response.headers(), path).toMatchObject({
      "content-type": "image/png",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex",
    });
    const picture = await response.body();
    expect([picture.readUInt32BE(16), picture.readUInt32BE(20)], path).toEqual(size);
    if (state === "qr") expect(picture.equals(await shopCode(SITE, "sf_boutique_a"))).toBe(true);
    writeFileSync(`screens/W03-${state}-1280.png`, picture);
  }
  const seen = (await (await fetch(`${API}/__test/seen`)).json()) as { path: string; values: string }[];
  expect(seen.map(({ path }) => path)).toEqual(["/v1/storefronts/sf_boutique_a", "/v1/storefronts/sf_boutique_a"]);
  for (const { values } of seen) expect(values).not.toContain(PLANTED);
});

test("neither for a shop the public can't see, whichever way, nor while the service is down (T7)", async ({
  request,
}) => {
  for (const kind of ["image", "qr"]) {
    for (const id of ["inconnu", "a%2Fb", "x".repeat(65)]) {
      const response = await request.get(`/boutique/${id}/${kind}`);
      expect(response.status(), `${id} ${kind}`).toBe(404);
      expect((await response.body()).length, `${id} ${kind}`).toBe(0);
      expect(response.headers()["cache-control"], `${id} ${kind}`).toBe("no-store");
    }
    const response = await request.get(`/boutique/sf_indisponible/${kind}`);
    expect(response.status(), kind).toBe(503);
    expect(response.headers(), kind).toMatchObject({ "retry-after": "60", "cache-control": "no-store" });
  }
  // One that welcomes no buyer has no picture, and its code still opens its page.
  expect((await request.get("/boutique/sf_fermee/image")).status()).toBe(404);
  expect((await request.get("/boutique/sf_fermee/qr")).status()).toBe(200);
});

test("the poster: the shop, its code and what it's for, on one sheet, without the site's header or its button", async ({
  page,
}) => {
  const response = await page.goto("/boutique/sf_prix/affiche");
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle("Affiche · Maison Awa · Mon Bro");
  await expect(page.getByRole("heading", { level: 1, name: "Maison Awa" })).toBeVisible();
  await expect(page.getByText("Gounghin · Ouagadougou")).toBeVisible();
  await expect(page.getByText("Scanne pour voir nos produits et suivre notre boutique")).toBeVisible();
  await expect(code(page)).toHaveAttribute("src", "/boutique/sf_prix/qr");
  await expect.poll(() => code(page).evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1200);
  // Nothing of what the shop sells, nor of what the page doesn't read (T9).
  const html = (await response?.text()) ?? "";
  for (const absent of [SENTINEL, "Riz", "14500", "Avenue"]) expect(html, absent).not.toContain(absent);
  await accessible(page);
  await shoot(page, "W03-affiche");

  await page.evaluate(() => {
    window.print = () => {
      document.body.setAttribute("data-printed", "yes");
    };
  });
  await page.getByRole("button", { name: "Imprimer" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-printed", "yes");

  // On paper, A4 as Letter: one sheet, the poster alone.
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("button", { name: "Imprimer" })).toBeHidden();
  await expect(page.getByRole("contentinfo")).toBeHidden();
  await expect(code(page)).toBeVisible();
  for (const format of ["A4", "Letter"]) {
    const sheet = (await page.pdf({ format, preferCSSPageSize: false })).toString("latin1");
    expect(sheet.match(/\/Type\s*\/Page\b/gu), format).toHaveLength(1);
  }
});

test("a shop's name in one long word breaks on its poster, rather than widen it (T51)", async ({ page }) => {
  await page.goto("/boutique/sf_long_mot/affiche");
  await expect(page.getByRole("heading", { level: 1, name: "ÉtablissementsOuédraogoEtFrères" })).toBeVisible();
  await shoot(page, "W03-affiche-nom-long");
  expect(await narrowest(page)).toBe(320);
});

test("a poster for no shop is the site's missing page, and an API that doesn't answer says so (T7)", async ({
  page,
  request,
}) => {
  const missing = await served(await request.get("/plan-d-offre/inconnu"));
  expect(await served(await request.get("/boutique/inconnu/affiche"))).toEqual(missing);
  const response = await page.goto("/boutique/sf_indisponible/affiche");
  expect(response?.status()).toBe(503);
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute(
    "href",
    "/boutique/sf_indisponible/affiche",
  );
});
