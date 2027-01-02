// The placeholder home and the legal pages' places (docs/MILESTONES.md, Stage 0): their copy, their
// headers, nothing loaded from another origin, and WCAG 2.2 AA as axe sees it.
import { expect, test } from "@playwright/test";

import { accessible, shoot } from "./helpers.ts";

test("the home shows the wordmark and Mon Bro's line, and loads nothing from elsewhere", async ({ page }) => {
  const origins = new Set<string>();
  page.on("request", (request) => origins.add(new URL(request.url()).origin));
  const response = await page.goto("/");
  const headers = response?.headers() ?? {};
  expect(headers["content-security-policy"]).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/u);
  expect(headers["content-security-policy"]).not.toContain("unsafe-inline");
  expect(headers["referrer-policy"]).toBe("no-referrer");
  expect(headers["strict-transport-security"]).toBe("max-age=63072000");
  await expect(page.getByRole("img", { name: "Mon Bro" })).toBeVisible();
  await expect(page.getByText("Cherche mieux. Compare les prix. Paie moins, ensemble.")).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect([...origins]).toEqual(["http://localhost:3100"]);
  await accessible(page);
  await shoot(page, "site-accueil");
});

const LEGAL = "Texte en préparation. Il sera publié après sa revue juridique.";
const PAGES = [
  { path: "/conditions", title: "Conditions d’utilisation", state: "site-conditions", pending: LEGAL },
  { path: "/confidentialite", title: "Politique de confidentialité", state: "site-confidentialite", pending: LEGAL },
  {
    path: "/aide",
    title: "Aide et contact",
    state: "site-aide",
    pending: "Les moyens de nous contacter seront publiés ici avant l’ouverture du pilote.",
  },
] as const;

for (const { path, title, state, pending } of PAGES) {
  test(`${path} holds its place, without its text until counsel's or the founder's`, async ({ page }) => {
    await page.goto("/");
    await page.getByRole("navigation", { name: "Informations" }).getByRole("link", { name: title }).click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByText(pending)).toBeVisible();
    await expect(page).toHaveTitle(`${title} · Mon Bro`);
    await accessible(page);
    await shoot(page, state);
  });
}

test("no picture goes through Next's own resizing, which would keep a copy (T16)", async ({ request }) => {
  for (const url of ["/Mon_Bro_Wordmark_Forest.svg", "/plan-offre/running/image", "/boutique/sf_prix/image"]) {
    const response = await request.get(`/_next/image?url=${encodeURIComponent(url)}&w=1200&q=75`);
    expect(response.status(), url).toBe(404);
  }
});

test("an unknown address answers 404 with a way home", async ({ page }) => {
  const response = await page.goto("/plan-d-offre/inconnu");
  expect(response?.status()).toBe(404);
  // F14 (handoff 3's part 3): the same missing page at every address, W03's included.
  await expect(page.getByRole("heading", { level: 1, name: "Page introuvable" })).toBeVisible();
  await expect(page.getByText("Cette page n’existe pas ou n’est plus disponible.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Mon Bro" })).toHaveAttribute("href", "/");
  await accessible(page);
  await shoot(page, "site-introuvable");
});
