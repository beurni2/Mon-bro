// S01 / Connexion against the contract's mock: the phone code, the second factor and its
// enrolment, each refusal, the installation every call names, and what Studio keeps (ux §27;
// spec §32; ADR-008; T13, T21). Built from handoff 1's F46.
import { expect, test, type BrowserContext, type Page, type Route } from "@playwright/test";

import { accessible, mock, opened, plant, resetSeen, seenByApi, SERVER_TIME, shoot } from "./helpers.ts";

const STAFF = { verifySignInCode: "example=second_factor" };
const ENROL = { verifySignInCode: "example=second_factor_enrollment" };
const SIGN_IN_CALLS = [
  "/v1/auth/code",
  "/v1/auth/verify",
  "/v1/auth/second-factor/enrollment",
  "/v1/auth/second-factor/verify",
];
const TOTP_LABEL = "Saisissez le code actuel à six chiffres de votre application.";

// Synthetic numbers only, as the fixtures' +226 00 00 00 0x (T60): never one that could be someone's.
const NUMBER = "00 00 00 01";

async function toCodeStep(page: Page) {
  await page.goto("/connexion");
  await page.getByLabel("Numéro de téléphone").fill(NUMBER);
  await page.getByRole("button", { name: "Recevoir le code" }).click();
  await expect(page.getByRole("heading", { name: "Code reçu par SMS" })).toBeVisible();
}

/** Through the SMS code to the second factor (the mock's `second_factor` answer, or another). */
async function toSecondFactor(page: Page, context: BrowserContext, choices: Record<string, string> = {}) {
  await mock(context, { ...STAFF, ...choices });
  await toCodeStep(page);
  await page.getByLabel("Code à six chiffres").fill("123456");
  await page.getByRole("button", { name: "Vérifier le code" }).click();
  await expect(page.getByRole("heading", { name: "Application d’authentification" })).toBeVisible();
}

/** The sign-in calls Studio's server made, with the installation each named. */
async function signInCalls() {
  return (await seenByApi()).filter((r) => SIGN_IN_CALLS.includes(r.path));
}

async function installationCookie(context: BrowserContext) {
  return (await context.cookies()).find((c) => c.name === "__Host-mb_installation")?.value;
}

/** Refused for Studio: back to the number, saying so, with nothing kept. */
async function expectRefused(page: Page, context: BrowserContext) {
  await expect(page.getByRole("status").filter({ hasText: "Ce compte n’a pas accès à Founder Studio." })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/connexion");
  const names = (await context.cookies()).map((c) => c.name);
  expect(names).not.toContain("__Host-mb_session");
  expect(names).not.toContain("__Host-mb_signin");
  expect(names).not.toContain("__Host-mb_second_factor");
}

test("a visitor without a session is sent to the sign-in, with Studio's headers", async ({ page }) => {
  const response = await page.goto("/");
  expect(new URL(page.url()).pathname).toBe("/connexion");
  const headers = response?.headers() ?? {};
  expect(headers["content-security-policy"]).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/u);
  expect(headers["content-security-policy"]).not.toContain("unsafe-inline");
  expect(headers["x-robots-tag"]).toBe("noindex, nofollow");
  expect(headers["cache-control"]).toBe("private, no-store");
  // No referrer to another origin; within Studio, a form posted before hydration keeps its Origin.
  expect(headers["referrer-policy"]).toBe("same-origin");
  expect(headers["strict-transport-security"]).toBe("max-age=63072000; includeSubDomains");
  await expect(page.getByRole("heading", { name: "Connexion à Founder Studio" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S01-connexion-numero");
});

test("a number that isn't eight digits is refused inline, before any call, and kept", async ({ page }) => {
  await page.goto("/connexion");
  await page.getByLabel("Numéro de téléphone").fill("00 00");
  await page.getByRole("button", { name: "Recevoir le code" }).click();
  const input = page.getByLabel("Numéro de téléphone");
  await expect(page.getByRole("alert").filter({ hasText: "Vérifiez les huit chiffres du numéro." })).toBeVisible();
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(input).toBeFocused();
  // ux §03: forms retain input after failure.
  await expect(input).toHaveValue("00 00");
  await accessible(page);
  await shoot(page, "S01-connexion-numero-invalide");
});

test("staff sign in with the SMS code, then the second factor, and reach the overview", async ({ page, context }) => {
  await mock(context, STAFF);
  await resetSeen();
  await toCodeStep(page);
  // The masked destination: only the number's last two digits (T13).
  await expect(page.getByText("Code envoyé au +226 •• •• •• 01")).toBeVisible();
  // The resend waits for the server's time (resend_available_at, 60 s after server_time).
  const resend = page.getByRole("button", { name: "Recevoir un nouveau code" });
  await expect(resend).toBeDisabled();
  // Disabled as F07 draws a waiting resend: a dashed edge, not only a colour.
  expect(await resend.evaluate((e) => getComputedStyle(e).borderStyle)).toBe("dashed");
  await expect(page.getByText(/Nouveau code possible dans \d+\u00a0s/u)).toBeVisible();
  await accessible(page);
  await shoot(page, "S01-connexion-code");

  const cookies = await context.cookies();
  const signIn = cookies.find((c) => c.name === "__Host-mb_signin");
  expect(signIn?.httpOnly).toBe(true);
  expect(signIn?.secure).toBe(true);
  expect(signIn?.sameSite).toBe("Strict");
  // Nothing of the sign-in reaches the page's own JavaScript, and the cookie, sealed, shows neither
  // the number nor its digits (src/seal.ts); Studio's server opens it.
  expect(await page.evaluate(() => document.cookie)).not.toContain("mb_signin");
  // Only strings long enough that a random sealed value can't hold them by chance.
  for (const shown of ["+22600000001", "00000001", "chl_ben_1"]) expect(signIn?.value).not.toContain(shown);
  expect(await opened(context, "__Host-mb_signin")).toContain("+22600000001");

  await page.getByLabel("Code à six chiffres").fill("123456");
  await page.getByRole("button", { name: "Vérifier le code" }).click();
  // F46: the verified number above the authenticator's code.
  await expect(page.getByRole("heading", { level: 1, name: "Vérifier votre identité" })).toBeVisible();
  await expect(page.getByText("Étape 3 sur 3 · second facteur")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Code du téléphone vérifié" })).toBeVisible();
  await expect(page.getByText("Code envoyé au +226 •• •• •• 01")).toBeVisible();
  await expect(page.getByRole("list", { name: "Étapes de connexion" }).locator("[aria-current=step]")).toHaveText(
    "3 · Code de l’application d’authentification",
  );
  await accessible(page);
  await shoot(page, "S01-connexion-second-facteur");

  await page.getByLabel(TOTP_LABEL).fill("654321");
  await page.getByRole("button", { name: "Vérifier et ouvrir Studio" }).click();
  await expect(page.getByRole("heading", { name: "Vue d’ensemble" })).toBeVisible();
  // Every sign-in call names this browser's installation, the one in its cookie (PR #9).
  const installation = await installationCookie(context);
  expect(installation).toMatch(/^[0-9a-f-]{36}$/u);
  const calls = await signInCalls();
  expect(calls.map((r) => r.path)).toEqual(["/v1/auth/code", "/v1/auth/verify", "/v1/auth/second-factor/verify"]);
  expect(calls.map((r) => r.installation)).toEqual([installation, installation, installation]);
  const after = await context.cookies();
  expect(after.find((c) => c.name === "__Host-mb_session")?.httpOnly).toBe(true);
  expect(after.find((c) => c.name === "__Host-mb_signin")).toBeUndefined();
  expect(after.find((c) => c.name === "__Host-mb_second_factor")).toBeUndefined();
  const html = await page.content();
  expect(html).not.toContain("mock-access-token");
  expect(html).not.toContain("mock-refresh-token");
  expect(html).not.toContain("+22600000001");
});

test("a wrong SMS code says how many tries are left, and keeps the step", async ({ page, context }) => {
  await mock(context, { verifySignInCode: "code=422, example=CODE_INVALID" });
  await toCodeStep(page);
  await page.getByLabel("Code à six chiffres").fill("000000");
  await page.getByRole("button", { name: "Vérifier le code" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Ce code est incorrect. Il reste 2 essais." })).toBeVisible();
  await expect(page.getByLabel("Code à six chiffres")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Code à six chiffres")).toHaveValue("000000");
  await accessible(page);
  await shoot(page, "S01-connexion-code-invalide");
});

test("an expired SMS code asks for a new one", async ({ page, context }) => {
  await mock(context, { verifySignInCode: "code=422, example=CODE_EXPIRED" });
  await toCodeStep(page);
  await page.getByLabel("Code à six chiffres").fill("000000");
  await page.getByRole("button", { name: "Vérifier le code" }).click();
  await expect(page.getByText("Ce code n’est plus valable. Demandez un nouveau code.")).toBeVisible();
  await accessible(page);
  await shoot(page, "S01-connexion-code-expire");
  // The new SMS, pasted whole over the old code, is the new code.
  const field = page.getByLabel("Code à six chiffres");
  await expect(field).toBeFocused();
  await page.keyboard.insertText("Votre code Mon Bro : 123 456");
  await expect(field).toHaveValue("123456");
  await expect(page.locator(".digit")).toHaveText(["1", "2", "3", "4", "5", "6"]);
});

test("a code typed before the page's JavaScript runs is still there once it does", async ({ page, context }) => {
  await mock(context, STAFF);
  await toCodeStep(page);
  // A slow phone: the page arrives, its scripts don't yet.
  let release: () => void = () => undefined;
  const scripts = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/_next/static/**/*.js", async (route: Route) => {
    await scripts;
    await route.continue();
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  const field = page.getByLabel("Code à six chiffres");
  await field.pressSequentially("123 456");
  await expect(page.locator(".digit")).toHaveCount(0);
  release();
  await expect(page.locator(".digit")).toHaveCount(6);
  await expect(field).toHaveValue("123456");
  await expect(page.locator(".digit")).toHaveText(["1", "2", "3", "4", "5", "6"]);
  await page.getByRole("button", { name: "Vérifier le code" }).click();
  await expect(page.getByRole("heading", { name: "Application d’authentification" })).toBeVisible();
});

test("a pasted code with a space in it is one code, its digits in the six cells", async ({ page, context }) => {
  await mock(context, STAFF);
  await toCodeStep(page);
  await page.getByLabel("Code à six chiffres").fill("123 456");
  await expect(page.getByLabel("Code à six chiffres")).toHaveValue("123456");
  await expect(page.locator(".digit")).toHaveText(["1", "2", "3", "4", "5", "6"]);
  await page.getByRole("button", { name: "Vérifier le code" }).click();
  await expect(page.getByRole("heading", { name: "Application d’authentification" })).toBeVisible();
});

test("without the page's JavaScript, the code is a plain field that still signs in", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await mock(context, STAFF);
  await page.goto("/connexion");
  await page.getByLabel("Numéro de téléphone").fill(NUMBER);
  await page.getByRole("button", { name: "Recevoir le code" }).click();
  await expect(page.getByRole("heading", { name: "Code reçu par SMS" })).toBeVisible();
  const field = page.getByLabel("Code à six chiffres");
  await expect(page.locator(".digit")).toHaveCount(0);
  expect(await field.evaluate((e) => getComputedStyle(e).opacity)).toBe("1");
  await field.fill("123 456");
  await page.getByRole("button", { name: "Vérifier le code" }).click();
  await expect(page.getByRole("heading", { name: "Application d’authentification" })).toBeVisible();
  await context.close();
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
  await page.getByLabel("Numéro de téléphone").fill("00000001");
  await page.getByRole("button", { name: "Recevoir le code" }).click();
  await expect(page.getByText("Trop de tentatives. Réessayez dans 30 s.")).toBeVisible();
  await expect(page.getByLabel("Numéro de téléphone")).toHaveValue("00000001");
  await accessible(page);
  await shoot(page, "S01-connexion-trop-de-tentatives");
});

test("when the API doesn't answer, the sign-in says so and keeps the number", async ({ page, context }) => {
  // A status the contract doesn't define: Prism answers outside the contract's error body.
  await mock(context, { requestSignInCode: "code=502" });
  await page.goto("/connexion");
  await page.getByLabel("Numéro de téléphone").fill(NUMBER);
  await page.getByRole("button", { name: "Recevoir le code" }).click();
  await expect(page.getByText("Le service ne répond pas. Réessayez dans un instant.")).toBeVisible();
  await expect(page.getByLabel("Numéro de téléphone")).toHaveValue(NUMBER);
  await accessible(page);
  await shoot(page, "S01-connexion-indisponible");
});

for (const [motif, notice] of [
  ["fin", "Session terminée."],
  ["session", "La session a expiré. Reconnectez-vous."],
  ["refus", "Ce compte n’a pas accès à Founder Studio."],
  ["etape", "Cette étape a expiré. Recommencez la connexion."],
] as const) {
  test(`the sign-in says why it starts again: ${motif}`, async ({ page }) => {
    await page.goto(`/connexion?motif=${motif}`);
    await expect(page.getByRole("status").filter({ hasText: notice })).toBeVisible();
    await accessible(page);
    // The refusal is the inventory's "S01 / Connexion / Accès refusé" (handoff 2's F25).
    await shoot(page, motif === "refus" ? "S01-connexion-acces-refuse" : `S01-connexion-motif-${motif}`);
  });
}

test("a reason it doesn't know, an object's own key included, shows nothing and never fails", async ({ page }) => {
  for (const motif of ["constructor", "__proto__", "toString", "hasOwnProperty", "autre"]) {
    const response = await page.goto(`/connexion?motif=${motif}`);
    expect(response?.status(), motif).toBe(200);
    await expect(page.getByRole("heading", { name: "Connexion à Founder Studio" })).toBeVisible();
    await expect(page.locator(".notice")).toHaveCount(0);
  }
});

test("a number that isn't Studio staff is refused at its code, with no account and no session", async ({
  page,
  context,
}) => {
  await mock(context, { verifySignInCode: "code=403, example=FORBIDDEN" });
  await resetSeen();
  await toCodeStep(page);
  await page.getByLabel("Code à six chiffres").fill("123456");
  await page.getByRole("button", { name: "Vérifier le code" }).click();
  await expectRefused(page, context);
  await page.goto("/");
  expect(new URL(page.url()).pathname).toBe("/connexion");
});

test("a session answered to a Studio code, which the contract never gives, is refused and never kept", async ({
  page,
  context,
}) => {
  // The mock's default answer to a right code is Ben's ordinary session (`signed_in`).
  await resetSeen();
  await toCodeStep(page);
  await page.getByLabel("Code à six chiffres").fill("123456");
  await page.getByRole("button", { name: "Vérifier le code" }).click();
  await expectRefused(page, context);
  // It was revoked at once, and used for nothing else.
  const withToken = (await seenByApi()).filter((r) => r.bearer !== null);
  expect(withToken.map((r) => [r.path, r.bearer])).toEqual([["/v1/auth/sign-out", "mock-access-token-ben"]]);
});

test("a wrong authenticator code reads as handoff 1 writes it, with the tries left before the lock", async ({
  page,
  context,
}) => {
  await toSecondFactor(page, context, { verifySecondFactor: "code=422, example=TOTP_INVALID" });
  await page.getByLabel(TOTP_LABEL).fill("000000");
  await page.getByRole("button", { name: "Vérifier et ouvrir Studio" }).click();
  await expect(
    page.getByRole("alert").filter({
      hasText:
        "Code incorrect ou expiré. Saisissez le code actuel de votre application. Il reste 4 essais avant le blocage du compte.",
    }),
  ).toBeVisible();
  const field = page.getByLabel(TOTP_LABEL);
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toHaveValue("000000");
  await expect(page.locator(".digit")).toHaveText(["0", "0", "0", "0", "0", "0"]);
  await accessible(page);
  await shoot(page, "S01-connexion-second-facteur-invalide");
});

test("after a wrong code the next one types straight in, the caret kept after the last digit", async ({
  page,
  context,
}) => {
  await toSecondFactor(page, context, { verifySecondFactor: "code=422, example=TOTP_INVALID" });
  const field = page.getByLabel(TOTP_LABEL);
  await field.pressSequentially("000000");
  await page.getByRole("button", { name: "Vérifier et ouvrir Studio" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Il reste 4 essais" })).toBeVisible();
  await expect(field).toBeFocused();
  // Typed over the wrong code, a new code: not the old one kept.
  await page.keyboard.type("654321");
  await expect(field).toHaveValue("654321");
  await expect(page.locator(".digit")).toHaveText(["6", "5", "4", "3", "2", "1"]);
  // A click on the first cell leaves the caret at the end: Backspace takes the last digit, and a
  // digit typed goes after the others.
  const box = await field.boundingBox();
  if (box === null) throw new Error("the code field has no box");
  await page.mouse.click(box.x + 12, box.y + box.height / 2);
  await page.keyboard.press("Backspace");
  await expect(field).toHaveValue("65432");
  await page.mouse.click(box.x + 12, box.y + box.height / 2);
  await page.keyboard.type("9");
  await expect(field).toHaveValue("654329");
});

test("help for the second factor opens in place, and says who can reopen it", async ({ page, context }) => {
  await toSecondFactor(page, context);
  await page.getByText("Besoin d’aide pour votre second facteur\u00a0?").click();
  await expect(
    page.getByText(
      "Sans votre application d’authentification, un administrateur Mon Bro doit rouvrir la configuration du second facteur de ce compte.",
    ),
  ).toBeVisible();
  await accessible(page);
  await shoot(page, "S01-connexion-second-facteur-aide");
});

test("a locked account is told an administrator must unlock it", async ({ page, context }) => {
  await toSecondFactor(page, context, { verifySecondFactor: "code=429, example=RATE_LIMITED" });
  await page.getByLabel(TOTP_LABEL).fill("000000");
  await page.getByRole("button", { name: "Vérifier et ouvrir Studio" }).click();
  await expect(page.getByText("Compte bloqué après trop d’essais. Un administrateur doit le débloquer.")).toBeVisible();
  // Nothing more to try: the field and its button are disabled (ux §03).
  await expect(page.getByLabel(TOTP_LABEL)).toBeDisabled();
  await expect(page.getByRole("button", { name: "Vérifier et ouvrir Studio" })).toBeDisabled();
  await accessible(page);
  await shoot(page, "S01-connexion-compte-bloque");
});

test("a role revoked since the code is refused at the second factor", async ({ page, context }) => {
  await toSecondFactor(page, context, { verifySecondFactor: "code=403, example=FORBIDDEN" });
  await page.getByLabel(TOTP_LABEL).fill("654321");
  await page.getByRole("button", { name: "Vérifier et ouvrir Studio" }).click();
  await expectRefused(page, context);
});

test("an account without a second factor enrols, with its key shown once", async ({ page, context }) => {
  await resetSeen();
  await mock(context, ENROL);
  await toCodeStep(page);
  await page.getByLabel("Code à six chiffres").fill("123456");
  await page.getByRole("button", { name: "Vérifier le code" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Configurer le second facteur" })).toBeVisible();
  await expect(page.getByText("Code envoyé au +226 •• •• •• 01")).toBeVisible();
  await accessible(page);
  await shoot(page, "S01-connexion-enrolement-debut");
  await page.getByRole("button", { name: "Afficher la clé à ajouter" }).click();
  await expect(page.getByRole("img", { name: /Code QR de la clé/u })).toBeVisible();
  await expect(page.getByText("JBSW Y3DP EHPK 3PXP")).toBeVisible();
  await expect(page.getByText("À ajouter avant le 2 décembre à 08:50.")).toBeVisible();
  // The QR code in the brand's ink on its surface, drawn on Studio's server.
  const qr = await page.locator(".qr").innerHTML();
  expect(qr).toContain('stroke="#172D25"');
  expect(qr).toContain('fill="#FFFEFA"');
  // The enrolment named the same installation as the code before it (PR #9).
  const installation = await installationCookie(context);
  const calls = await signInCalls();
  expect(calls.map((r) => r.path)).toEqual(["/v1/auth/code", "/v1/auth/verify", "/v1/auth/second-factor/enrollment"]);
  expect(calls.every((r) => r.installation === installation)).toBe(true);
  await accessible(page);
  await shoot(page, "S01-connexion-enrolement");
});

test("an enrolment that isn't open says an administrator must open it", async ({ page, context }) => {
  // The step as Studio's server keeps it after the `second_factor_enrollment` answer, its token
  // valid until 08:50 like the fixture's (PR #9's review).
  await plant(context, "__Host-mb_second_factor", {
    token: "mock-second-factor-token",
    phone_suffix: "01",
    enrollment_required: true,
    expires_at: "2026-12-02T08:50:00Z",
    server_time: SERVER_TIME,
    received_at: Date.now(),
  });
  await mock(context, { enrollSecondFactor: "code=409, example=STATE_CONFLICT" });
  await page.goto("/connexion");
  await page.getByRole("button", { name: "Afficher la clé à ajouter" }).click();
  await expect(
    page.getByText(
      "La configuration du second facteur n’est pas ouverte pour ce compte. Un administrateur doit l’ouvrir.",
    ),
  ).toBeVisible();
  await accessible(page);
  await shoot(page, "S01-connexion-enrolement-ferme");
});

test("a role revoked since the code is refused at the enrolment", async ({ page, context }) => {
  await mock(context, { ...ENROL, enrollSecondFactor: "code=403, example=FORBIDDEN" });
  await toCodeStep(page);
  await page.getByLabel("Code à six chiffres").fill("123456");
  await page.getByRole("button", { name: "Vérifier le code" }).click();
  await page.getByRole("button", { name: "Afficher la clé à ajouter" }).click();
  await expectRefused(page, context);
});

test("a sign-in step kept in clear, as before sealing, is no step: the number is asked again", async ({
  page,
  context,
}) => {
  const step = {
    challenge_id: "chl_ben_1",
    phone: "+22600000001",
    phone_suffix: "01",
    expires_at: "2026-12-02T08:45:00Z",
    resend_available_at: "2026-12-02T08:41:00Z",
    server_time: SERVER_TIME,
    received_at: Date.now(),
  };
  await plant(context, "__Host-mb_signin", step, { inClear: true });
  await page.goto("/connexion");
  await expect(page.getByLabel("Numéro de téléphone")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Code reçu par SMS" })).toHaveCount(0);
  // The same step, sealed with Studio's key, is the SMS code's step: only sealing made the difference.
  await plant(context, "__Host-mb_signin", step);
  await page.goto("/connexion");
  await expect(page.getByRole("heading", { name: "Code reçu par SMS" })).toBeVisible();
});

test("changing the number forgets the steps so far, from the SMS code or the second factor", async ({
  page,
  context,
}) => {
  await mock(context, STAFF);
  await toCodeStep(page);
  await page.getByRole("button", { name: "Modifier le numéro" }).click();
  await expect(page.getByLabel("Numéro de téléphone")).toBeVisible();
  expect((await context.cookies()).find((c) => c.name === "__Host-mb_signin")).toBeUndefined();

  await toSecondFactor(page, context);
  await page.getByRole("button", { name: "Modifier le numéro" }).click();
  await expect(page.getByLabel("Numéro de téléphone")).toBeVisible();
  expect((await context.cookies()).find((c) => c.name === "__Host-mb_second_factor")).toBeUndefined();
});
