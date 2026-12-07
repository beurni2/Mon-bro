// S01 / Connexion against the contract's mock: the phone code, the second factor and its
// enrolment, each refusal, and what Studio keeps (ux §27; spec §32; ADR-008; T13, T21).
import { expect, test } from "@playwright/test";

import { accessible, mock, plant, SERVER_TIME, shoot } from "./helpers.ts";

const STAFF = { verifySignInCode: "example=second_factor" };

async function toCodeStep(page: import("@playwright/test").Page) {
  await page.goto("/connexion");
  await page.getByLabel("Numéro de téléphone").fill("70 00 00 01");
  await page.getByRole("button", { name: "Recevoir le code" }).click();
  await expect(page.getByRole("heading", { name: "Code reçu par SMS" })).toBeVisible();
}

test("a visitor without a session is sent to the sign-in, with Studio's headers", async ({ page }) => {
  const response = await page.goto("/");
  expect(new URL(page.url()).pathname).toBe("/connexion");
  const headers = response?.headers() ?? {};
  expect(headers["content-security-policy"]).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/u);
  expect(headers["content-security-policy"]).not.toContain("unsafe-inline");
  expect(headers["x-robots-tag"]).toBe("noindex, nofollow");
  expect(headers["cache-control"]).toBe("private, no-store");
  expect(headers["referrer-policy"]).toBe("no-referrer");
  await expect(page.getByRole("heading", { name: "Connexion à Founder Studio" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S01-connexion-numero");
});

test("a number that isn't eight digits is refused inline, before any call", async ({ page }) => {
  await page.goto("/connexion");
  await page.getByLabel("Numéro de téléphone").fill("70 00");
  await page.getByRole("button", { name: "Recevoir le code" }).click();
  const input = page.getByLabel("Numéro de téléphone");
  await expect(page.getByRole("alert").filter({ hasText: "Vérifiez les huit chiffres du numéro." })).toBeVisible();
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(input).toBeFocused();
  await accessible(page);
  await shoot(page, "S01-connexion-numero-invalide");
});

test("staff sign in with the SMS code, then the second factor, and reach the overview", async ({ page, context }) => {
  await mock(context, STAFF);
  await toCodeStep(page);
  // The masked destination: only the number's last two digits (T13).
  await expect(page.getByText("Code envoyé au +226 •• •• •• 01.")).toBeVisible();
  // The resend waits for the server's time (resend_available_at, 60 s after server_time).
  await expect(page.getByRole("button", { name: "Recevoir un nouveau code" })).toBeDisabled();
  await expect(page.getByText(/Nouveau code possible dans \d+ s/u)).toBeVisible();
  await accessible(page);
  await shoot(page, "S01-connexion-code");

  const cookies = await context.cookies();
  const signIn = cookies.find((c) => c.name === "__Host-mb_signin");
  expect(signIn?.httpOnly).toBe(true);
  expect(signIn?.secure).toBe(true);
  expect(signIn?.sameSite).toBe("Strict");
  // Nothing of the sign-in reaches the page's own JavaScript.
  expect(await page.evaluate(() => document.cookie)).not.toContain("mb_signin");

  await page.getByLabel("Code à six chiffres").fill("123456");
  await page.getByRole("button", { name: "Vérifier le code" }).click();
  await expect(page.getByRole("heading", { name: "Second facteur" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S01-connexion-second-facteur");

  await page.getByLabel("Code de l’application d’authentification").fill("654321");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("heading", { name: "Vue d’ensemble" })).toBeVisible();
  const after = await context.cookies();
  expect(after.find((c) => c.name === "__Host-mb_session")?.httpOnly).toBe(true);
  expect(after.find((c) => c.name === "__Host-mb_signin")).toBeUndefined();
  expect(after.find((c) => c.name === "__Host-mb_second_factor")).toBeUndefined();
  const html = await page.content();
  expect(html).not.toContain("mock-access-token");
  expect(html).not.toContain("mock-refresh-token");
  expect(html).not.toContain("+22670000001");
});

test("a wrong SMS code says how many tries are left, and keeps the step", async ({ page, context }) => {
  await mock(context, { verifySignInCode: "code=422, example=CODE_INVALID" });
  await toCodeStep(page);
  await page.getByLabel("Code à six chiffres").fill("000000");
  await page.getByRole("button", { name: "Vérifier le code" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Ce code est incorrect. Il reste 2 essais." })).toBeVisible();
  await expect(page.getByLabel("Code à six chiffres")).toHaveAttribute("aria-invalid", "true");
  await accessible(page);
  await shoot(page, "S01-connexion-code-invalide");
});

test("an expired SMS code asks for a new one", async ({ page, context }) => {
  await mock(context, { verifySignInCode: "code=422, example=CODE_EXPIRED" });
  await toCodeStep(page);
  await page.getByLabel("Code à six chiffres").fill("000000");
  await page.getByRole("button", { name: "Vérifier le code" }).click();
  await expect(page.getByText("Ce code n’est plus valable. Demandez un nouveau code.")).toBeVisible();
});

test("a code of the wrong length is refused before any call", async ({ page, context }) => {
  await mock(context, STAFF);
  await toCodeStep(page);
  await page.getByLabel("Code à six chiffres").fill("12");
  await page.getByRole("button", { name: "Vérifier le code" }).click();
  await expect(page.getByText("Saisissez les six chiffres du code.")).toBeVisible();
});

test("too many attempts give the server's wait", async ({ page, context }) => {
  await mock(context, { requestSignInCode: "code=429, example=RATE_LIMITED" });
  await page.goto("/connexion");
  await page.getByLabel("Numéro de téléphone").fill("70000001");
  await page.getByRole("button", { name: "Recevoir le code" }).click();
  await expect(page.getByText("Trop de tentatives. Réessayez dans 30 s.")).toBeVisible();
});

test("an account that isn't Studio staff is signed out at once", async ({ page, context }) => {
  // The mock's default answer to a right code is Ben's ordinary session.
  await toCodeStep(page);
  await page.getByLabel("Code à six chiffres").fill("123456");
  await page.getByRole("button", { name: "Vérifier le code" }).click();
  await expect(page.getByText("Ce compte n’a pas accès à Founder Studio.")).toBeVisible();
  const cookies = await context.cookies();
  expect(cookies.find((c) => c.name === "__Host-mb_session")).toBeUndefined();
  await page.goto("/");
  expect(new URL(page.url()).pathname).toBe("/connexion");
});

test("a wrong authenticator code says how many tries are left before the lock", async ({ page, context }) => {
  await mock(context, { ...STAFF, verifySecondFactor: "code=422, example=TOTP_INVALID" });
  await toCodeStep(page);
  await page.getByLabel("Code à six chiffres").fill("123456");
  await page.getByRole("button", { name: "Vérifier le code" }).click();
  await page.getByLabel("Code de l’application d’authentification").fill("000000");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(
    page.getByText("Ce code ne correspond pas. Il reste 4 essais avant le blocage du compte."),
  ).toBeVisible();
  await accessible(page);
  await shoot(page, "S01-connexion-second-facteur-invalide");
});

test("a locked account is told an administrator must unlock it", async ({ page, context }) => {
  await mock(context, { ...STAFF, verifySecondFactor: "code=429, example=RATE_LIMITED" });
  await toCodeStep(page);
  await page.getByLabel("Code à six chiffres").fill("123456");
  await page.getByRole("button", { name: "Vérifier le code" }).click();
  await page.getByLabel("Code de l’application d’authentification").fill("000000");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByText("Compte bloqué après trop d’essais. Un administrateur doit le débloquer.")).toBeVisible();
});

test("an account without a second factor enrols, with its key shown once", async ({ page, context }) => {
  // The mock has no `enrollment_required: true` fixture yet (docs/PROGRESS.md, web lane's needs),
  // so the step is planted as Studio's server keeps it after such an answer.
  await plant(context, "__Host-mb_second_factor", {
    token: "mock-second-factor-token",
    enrollment_required: true,
    expires_at: "2026-12-02T08:45:00Z",
    server_time: SERVER_TIME,
    received_at: Date.now(),
  });
  await page.goto("/connexion");
  await expect(page.getByRole("heading", { name: "Configurer le second facteur" })).toBeVisible();
  await page.getByRole("button", { name: "Afficher la clé à ajouter" }).click();
  await expect(page.getByRole("img", { name: /Code QR de la clé/u })).toBeVisible();
  await expect(page.getByText("JBSW Y3DP EHPK 3PXP")).toBeVisible();
  await expect(page.getByText("À ajouter avant 2 décembre à 8 h 50.")).toBeVisible();
  await accessible(page);
  await shoot(page, "S01-connexion-enrolement");
});

test("restarting forgets the steps so far", async ({ page, context }) => {
  await mock(context, STAFF);
  await toCodeStep(page);
  await page.getByRole("button", { name: "Changer de numéro" }).click();
  await expect(page.getByLabel("Numéro de téléphone")).toBeVisible();
  const cookies = await context.cookies();
  expect(cookies.find((c) => c.name === "__Host-mb_signin")).toBeUndefined();
});
