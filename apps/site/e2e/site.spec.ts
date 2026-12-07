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
  await expect(page.getByRole("img", { name: "Mon Bro" })).toBeVisible();
  await expect(page.getByText("Cherche mieux. Compare les prix. Paie moins, ensemble.")).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect([...origins]).toEqual(["http://localhost:3100"]);
  await accessible(page);
  await shoot(page, "site-accueil");
});

const PAGES = [
  { path: "/conditions", title: "Conditions d’utilisation", state: "site-conditions" },
  { path: "/confidentialite", title: "Politique de confidentialité", state: "site-confidentialite" },
  { path: "/aide", title: "Aide et contact", state: "site-aide" },
] as const;

for (const { path, title, state } of PAGES) {
  test(`${path} holds its place, without its text until counsel's`, async ({ page }) => {
    await page.goto("/");
    await page.getByRole("navigation", { name: "Informations" }).getByRole("link", { name: title }).click();
    expect(new URL(page.url()).pathname).toBe(path);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByText("Texte en préparation. Il sera publié après sa revue juridique.")).toBeVisible();
    await expect(page).toHaveTitle(`${title} · Mon Bro`);
    await accessible(page);
    await shoot(page, state);
  });
}

test("an unknown address answers 404 with a way home", async ({ page }) => {
  const response = await page.goto("/plan-d-offre/inconnu");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  await accessible(page);
  await shoot(page, "site-introuvable");
});
