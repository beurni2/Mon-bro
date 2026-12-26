// S07 / Joindre une preuve, against the contract's mock (spec §17; FQ71; T6, T7, T14, T15, T54): from a case about
// money, one press sends a photo or a PDF to the project's storage, waits for its check, then attaches it with its
// note. A press after a stop takes up where it stopped; a lost answer never attaches it twice. The storage is a test
// host, answered by ./storage.ts.
import { expect, test, type BrowserContext, type Page, type Route } from "@playwright/test";

import { PROOF_PUT } from "./case-money-fixtures.ts";
import {
  accessible,
  mock,
  notTaken,
  plant,
  resetSeen,
  scripted,
  seenByApi,
  shoot,
  studioSession,
  wayBack,
} from "./helpers.ts";
import { storage, unreadableOnce } from "./storage.ts";

const CASE = "/assistance/dossiers/cas_debby_huile";
const PAGE = `${CASE}/preuve`;
const API = "/v1/studio/support-cases/cas_debby_huile/proofs";
const DOOR = "/v1/studio/proof-uploads";
const PDF = { name: "reponse-partenaire.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 a test") };
const NOTE = "Le partenaire écrit que le remboursement n’est jamais parti.";
const ALL = {
  getStudioSupportCase: "example=web-proof-case",
  createStudioProofUpload: "example=web-proof-ticket",
  getStudioProofUpload: "example=web-proof-file-ready",
  addStudioCaseProofs: "example=web-proof-attached",
} as const;

async function open(page: Page, context: BrowserContext, more: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { ...ALL, ...more });
  await resetSeen();
  await page.goto(PAGE);
}
const file = (page: Page) => page.locator("#field-file");
const note = (page: Page) => page.getByRole("textbox", { name: "Ce que montre ce fichier" });
const send = (page: Page) => page.getByRole("button", { name: "Joindre ce fichier" });
const result = (page: Page) => page.locator("#result-title");
const sent = async (path: string) =>
  (await seenByApi()).filter((r) => r.method === "POST" && r.path.split("?")[0] === path);
const fill = async (page: Page) => {
  await scripted(page, "main form");
  await file(page).setInputFiles(PDF);
  await note(page).fill(NOTE);
};

/** The next answer to an attach is lost on its way: the API was asked, and the page hears nothing. */
async function cutAttach(page: Page): Promise<void> {
  let cut = false;
  await page.route(
    (url) => url.pathname === PAGE,
    async (route) => {
      const request = route.request();
      if (cut || request.method() !== "POST" || !(request.postData() ?? "").includes("uploadId"))
        return route.fallback();
      cut = true;
      await route.fetch();
      return route.abort("connectionreset");
    },
  );
}

test("S07 / Joindre une preuve: from the case, one press sends the file, waits for its check, and attaches it with its note", async ({
  page,
  context,
}) => {
  const put = await storage(context);
  await open(page, context, { getStudioProofUpload: "example=web-proof-file" });
  await page.goto(CASE);
  const proofs = page.getByRole("region", { name: "Preuves" });
  await expect(proofs).toContainText(/^Preuves\s*Aucune pour le moment\./u);
  await shoot(page, "S07-preuves-aucune");
  await proofs.getByRole("link", { name: "Joindre une preuve" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Joindre une preuve");
  await expect(
    page.getByText("Pour l’équipe Mon Bro seulement. Un fichier joint ne peut plus être retiré."),
  ).toBeVisible();
  await expect(file(page)).toHaveAccessibleName("Fichier Choisir un fichier");
  await accessible(page);
  await shoot(page, "S07-preuve");

  // Nothing chosen, nothing written: both said, and nothing asked.
  await send(page).click();
  await expect(page.getByText("Choisissez un fichier.")).toBeVisible();
  await expect(page.getByText("Dites ce que montre ce fichier.")).toBeVisible();
  await expect(file(page)).toBeFocused();
  await accessible(page);
  await shoot(page, "S07-preuve-vide");
  await file(page).setInputFiles({ ...PDF, name: "lettre.docx", mimeType: "application/msword" });
  await send(page).click();
  await expect(page.getByText(/^Ce type de fichier n’est pas accepté\s: JPEG, PNG ou PDF\.$/u)).toBeVisible();
  expect(await sent(DOOR)).toHaveLength(0);

  await fill(page);
  // The case is read again once it's joined: what's done is said even when that read fails.
  await mock(context, { ...ALL, getStudioProofUpload: "example=web-proof-file", getStudioSupportCase: "code=502" });
  await send(page).click();
  await expect(page.getByRole("button", { name: "Vérification du fichier…" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Annuler" })).toBeDisabled();
  // What's being sent can't change meanwhile, and what runs is said (T51).
  await expect(file(page)).toBeDisabled();
  await expect(note(page)).toHaveJSProperty("readOnly", true);
  await expect(page.getByRole("status").filter({ hasText: "Vérification du fichier…" })).toHaveCount(1);
  await expect(result(page)).toHaveText("Fichier joint");
  await expect(result(page)).toBeFocused();
  await expect(page.getByRole("form")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S07-preuve-jointe");
  // The bytes went once, to the ticket's own address, with nothing of the session.
  expect(put).toHaveLength(1);
  expect(put[0]).toMatchObject({ method: "PUT", url: PROOF_PUT, bytes: PDF.buffer.length });
  for (const name of ["cookie", "authorization", "referer"]) expect(put[0]?.headers[name]).toBeUndefined();
  const [ticket, ...others] = await sent(DOOR);
  expect(others).toHaveLength(0);
  expect(ticket?.body).toEqual({ content_type: "application/pdf", byte_size: PDF.buffer.length });
  const [proof, ...twice] = await sent(API);
  expect(twice).toHaveLength(0);
  expect(proof?.body).toEqual({ proof_upload_ids: ["upl_proof_1"], note: NOTE });
  expect(proof?.ifMatch).toMatch(/^"\d+"$/u);

  await mock(context, { ...ALL, getStudioSupportCase: "example=web-money-case-refund" });
  // The browser's own way back shows it there too: the case is read again.
  await page.goBack();
  await expect(proofs).toContainText("Document 1");
  await expect(proofs.getByRole("link", { name: "Joindre une preuve" })).toBeVisible();
});

test("S07 / Joindre une preuve: a file that didn't leave, or whose check lasts, is said not joined, and the next press goes on from there", async ({
  page,
  context,
}) => {
  const put = await storage(context, [500]);
  await page.clock.install();
  await open(page, context, { getStudioProofUpload: "example=web-proof-file-checking" });
  await fill(page);
  await send(page).click();
  await expect(result(page)).toHaveText("Fichier pas encore joint");
  await expect(result(page)).toBeFocused();
  await expect(page.getByText("L’envoi du fichier n’a pas abouti. Réessayez.")).toBeVisible();
  await accessible(page);
  await shoot(page, "S07-preuve-non-envoyee");
  // The same file under the same key; its check is still going on after half a minute.
  await send(page).click();
  await expect(page.getByRole("button", { name: "Vérification du fichier…" })).toBeVisible();
  // Each read's answer comes in real time, the wait between two on the page's clock.
  const lasting = page.getByText(/^Le fichier est arrivé, et sa vérification continue/u);
  await expect(async () => {
    await page.clock.runFor(2_000);
    await expect(lasting).toBeVisible({ timeout: 200 });
  }).toPass({ timeout: 20_000 });
  await shoot(page, "S07-preuve-en-verification");
  const doors = await sent(DOOR);
  expect(doors).toHaveLength(2);
  expect(doors[1]?.idempotencyKey).toBe(doors[0]?.idempotencyKey);
  expect(await sent(API)).toHaveLength(0);
  // Checked since: the next press sends the file no more.
  await mock(context, ALL);
  await send(page).click();
  await expect(result(page)).toHaveText("Fichier joint");
  expect(put).toHaveLength(2);
  expect(await sent(DOOR)).toHaveLength(2);
  expect(await sent(API)).toHaveLength(1);
});

test("S07 / Joindre une preuve: a file refused by its check is chosen again, and goes as another", async ({
  page,
  context,
}) => {
  await storage(context);
  await open(page, context, { getStudioProofUpload: "example=web-proof-file-refused" });
  await fill(page);
  await send(page).click();
  await expect(page.getByText("Ce fichier ne s’ouvre pas. Choisissez-en un autre.")).toBeVisible();
  await expect(file(page)).toBeFocused();
  await expect(note(page)).toHaveValue(NOTE);
  await accessible(page);
  await shoot(page, "S07-preuve-refusee");
  await mock(context, ALL);
  await file(page).setInputFiles({ ...PDF, buffer: Buffer.from("%PDF-1.4 another") });
  await send(page).click();
  await expect(result(page)).toHaveText("Fichier joint");
  const doors = await sent(DOOR);
  expect(doors).toHaveLength(2);
  expect(doors[1]?.idempotencyKey).not.toBe(doors[0]?.idempotencyKey);
});

test("S07 / Joindre une preuve: while it's in doubt only the same send is left, so it's never joined twice (T54)", async ({
  page,
  context,
}) => {
  const put = await storage(context);
  await open(page, context, { addStudioCaseProofs: "code=502" });
  await fill(page);
  await send(page).click();
  await expect(result(page)).toHaveText("Fichier peut-être joint");
  await expect(result(page)).toBeFocused();
  // The file and the note stay as they were sent, and there's nothing left to cancel.
  await expect(page.getByRole("paragraph").filter({ hasText: "reponse-partenaire.pdf" })).toBeVisible();
  await expect(file(page)).toBeHidden();
  // A label opens its field even hidden: not this one's.
  let opened = false;
  page.on("filechooser", () => {
    opened = true;
  });
  await page.getByText("Fichier", { exact: true }).click({ force: true });
  await expect(file(page)).toBeDisabled();
  await expect(note(page)).toHaveJSProperty("readOnly", true);
  await expect(page.getByRole("link", { name: "Annuler" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Revenir au dossier" })).toHaveAttribute("href", CASE);
  await accessible(page);
  await shoot(page, "S07-preuve-sans-reponse");
  // A throttle settles nothing: still in doubt.
  await mock(context, { ...ALL, addStudioCaseProofs: "code=429, example=RATE_LIMITED" });
  await page.getByRole("button", { name: "Réessayer" }).click();
  await notTaken(page, "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.");
  await mock(context, ALL);
  await page.getByRole("button", { name: "Réessayer" }).click();
  await expect(result(page)).toHaveText("Fichier joint");
  expect(opened).toBe(false);
  const all = await sent(API);
  expect(all).toHaveLength(3);
  expect(new Set(all.map((one) => JSON.stringify([one.idempotencyKey, one.ifMatch, one.body]))).size).toBe(1);
  expect(await sent(DOOR)).toHaveLength(1);
  expect(put).toHaveLength(1);
});

test("S07 / Joindre une preuve: a case that changed is read again, and the next press goes at its new version", async ({
  page,
  context,
}) => {
  await storage(context);
  await open(page, context, {
    addStudioCaseProofs: "example=web-proof-changed",
    getStudioSupportCase: "example=web-proof-case-changed",
  });
  await fill(page);
  await send(page).click();
  await expect(result(page)).toHaveText("Le dossier a changé");
  await expect(note(page)).toHaveValue(NOTE);
  await shoot(page, "S07-preuve-dossier-change");
  await mock(context, { ...ALL, getStudioSupportCase: "example=web-proof-case-changed" });
  await send(page).click();
  await expect(result(page)).toHaveText("Fichier joint");
  const [first, second] = await sent(API);
  expect([first?.ifMatch, second?.ifMatch]).toEqual(['"2"', '"3"']);
  expect(second?.idempotencyKey).not.toBe(first?.idempotencyKey);
  expect(await sent(DOOR)).toHaveLength(1);
});

test("S07 / Joindre une preuve: a file that arrived all the same isn't sent twice, one gone is sent anew, one that can't be read is said so", async ({
  page,
  context,
}) => {
  const put = await storage(context, [500]);
  await open(page, context);
  await fill(page);
  await send(page).click();
  await expect(result(page)).toHaveText("Fichier pas encore joint");
  // Its first try had arrived; then its check isn't over for the API; then the service has it no more.
  await mock(context, {
    ...ALL,
    createStudioProofUpload: "example=web-proof-ticket-arrived",
    addStudioCaseProofs: "example=web-proof-not-ready",
  });
  await send(page).click();
  await expect(page.getByText(/^Le fichier est arrivé, et sa vérification continue/u)).toBeVisible();
  expect(put).toHaveLength(1);
  await mock(context, { ...ALL, addStudioCaseProofs: "example=web-proof-file-gone" });
  await send(page).click();
  await expect(page.getByText("Le service n’a plus ce fichier.")).toBeVisible();
  await unreadableOnce(page);
  await send(page).click();
  await expect(page.getByText("Ce fichier ne s’ouvre pas. Choisissez-en un autre.")).toBeVisible();
  await expect(send(page)).toBeEnabled();
  await mock(context, ALL);
  await send(page).click();
  await expect(result(page)).toHaveText("Fichier joint");
  expect(put).toHaveLength(2);
  const doors = (await sent(DOOR)).map((one) => one.idempotencyKey);
  expect(doors).toHaveLength(3);
  expect(doors[1]).toBe(doors[0]);
  expect(doors[2]).not.toBe(doors[0]);
});

test("S07 / Joindre une preuve: support is told that it won't open the file; a session that ends mid-way goes to the sign-in", async ({
  page,
  context,
}) => {
  await storage(context);
  await open(page, context, { getStudioOverview: "example=support" });
  await expect(
    page.getByText(
      "Seules les finances et l’administration peuvent ouvrir ces fichiers. Un fichier joint ne peut plus être retiré.",
    ),
  ).toBeVisible();
  await fill(page);
  await mock(context, { ...ALL, getStudioProofUpload: "code=401, example=UNAUTHENTICATED" });
  await send(page).click();
  await expect(page).toHaveURL(/\/connexion\?motif=session$/u);
});

test("S07 / Joindre une preuve: an answer lost between Studio and the page keeps its key too", async ({
  page,
  context,
}) => {
  await storage(context);
  await open(page, context);
  await fill(page);
  await cutAttach(page);
  await send(page).click();
  await expect(result(page)).toHaveText("Fichier peut-être joint");
  await page.getByRole("button", { name: "Réessayer" }).click();
  await expect(result(page)).toHaveText("Fichier joint");
  const [first, second, ...more] = await sent(API);
  expect(more).toHaveLength(0);
  expect(second?.idempotencyKey).toBe(first?.idempotencyKey);
});

test("S07 / Joindre une preuve: a lost answer that turns out a refusal frees the form, after another refusal too", async ({
  page,
  context,
}) => {
  await storage(context);
  await open(page, context, {
    addStudioCaseProofs: "example=web-proof-changed",
    getStudioSupportCase: "example=web-proof-case-changed",
  });
  await fill(page);
  await send(page).click();
  await expect(result(page)).toHaveText("Le dossier a changé");
  await cutAttach(page);
  await send(page).click();
  await expect(result(page)).toHaveText("Fichier peut-être joint");
  await page.getByRole("button", { name: "Réessayer" }).click();
  await expect(result(page)).toHaveText("Le dossier a changé");
  await expect(note(page)).toHaveJSProperty("readOnly", false);
  await expect(file(page)).toBeEnabled();
  await mock(context, ALL);
  await send(page).click();
  await expect(result(page)).toHaveText("Fichier joint");
  const keys = (await sent(API)).map((one) => one.idempotencyKey);
  expect(keys).toHaveLength(4);
  expect(keys[2]).toBe(keys[1]);
  expect(new Set(keys).size).toBe(3);
});

test("S07 / Joindre une preuve: Studio updated meanwhile, nothing goes; with a send in doubt, only the case can tell", async ({
  page,
  context,
}) => {
  await storage(context);
  await open(page, context, { addStudioCaseProofs: "code=502" });
  await fill(page);
  // What Next's server answers to a step it doesn't know.
  const updated = async (route: Route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 404,
          headers: { "x-nextjs-action-not-found": "1", "content-type": "text/plain" },
          body: "Server action not found.",
        })
      : route.fallback();
  const here = (url: URL) => url.pathname === PAGE;
  await page.route(here, updated);
  await send(page).click();
  await expect(result(page)).toHaveText("Studio a été mis à jour");
  await expect(page.getByText("Notez ce que vous avez saisi, puis rechargez la page.")).toBeVisible();
  await page.unroute(here, updated);
  await send(page).click();
  await expect(result(page)).toHaveText("Fichier peut-être joint");
  await page.route(here, updated);
  await page.getByRole("button", { name: "Réessayer" }).click();
  await expect(
    page.getByText(/^Studio a été mis à jour pendant l’envoi\. Revenez à la page précédente/u),
  ).toBeVisible();
  await expect(result(page)).toBeFocused();
  await expect(page.locator("main form").getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Revenir au dossier" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S07-preuve-studio-mis-a-jour");
  expect(await sent(API)).toHaveLength(1);
});

test("S07 / Joindre une preuve: a case that changed and can't be read again keeps the file and the note", async ({
  page,
  context,
}) => {
  await storage(context);
  await open(page, context, { addStudioCaseProofs: "example=web-proof-changed" });
  await fill(page);
  await mock(context, { ...ALL, addStudioCaseProofs: "example=web-proof-changed", getStudioSupportCase: "code=502" });
  await send(page).click();
  await expect(result(page)).toHaveText("Dossier indisponible");
  await expect(result(page)).toBeFocused();
  await mock(context, { ...ALL, getStudioSupportCase: "example=web-proof-case-newer" });
  await page.getByRole("link", { name: "Réessayer" }).click();
  await expect(result(page)).toHaveText("Le dossier a changé");
  await expect(note(page)).toHaveValue(NOTE);
  await expect(page.getByText("reponse-partenaire.pdf")).toBeVisible();
  await send(page).click();
  await expect(result(page)).toHaveText("Fichier joint");
  expect((await sent(API)).map((one) => one.ifMatch)).toEqual(['"2"', '"3"']);
  expect(await sent(DOOR)).toHaveLength(1);
});

test("S07 / Joindre une preuve: a page left while the file is checked attaches nothing", async ({ page, context }) => {
  await storage(context);
  await open(page, context, { getStudioProofUpload: "example=web-proof-file-checking" });
  await fill(page);
  await send(page).click();
  await expect(page.getByRole("button", { name: "Vérification du fichier…" })).toBeVisible();
  await wayBack(page).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Problème sur un paiement");
  // Only now would its next question find the file ready: before, the page was still there, and rightly attached it.
  await mock(context, ALL);
  await page.waitForTimeout(2_500);
  expect(await sent(API)).toHaveLength(0);
});

test("S07 / Joindre une preuve: refused, a role or a case gone, and a case about no money", async ({
  page,
  context,
}) => {
  await storage(context);
  await open(page, context, { addStudioCaseProofs: "code=409, example=STATE_CONFLICT" });
  await fill(page);
  await send(page).click();
  await expect(result(page)).toHaveText("Fichier pas encore joint");
  await expect(page.getByText(/^Référence/u)).toBeVisible();

  for (const [answer, title] of [
    ["code=403, example=FORBIDDEN", /^Le service a refusé cette action/u],
    ["code=404, example=NOT_FOUND", /introuvable/u],
  ] as const) {
    await open(page, context, { addStudioCaseProofs: answer });
    await fill(page);
    await send(page).click();
    await expect(result(page)).toHaveText(title);
    await expect(result(page)).toBeFocused();
    await expect(page.locator("main")).not.toContainText("C7JY-4RTP");
    await accessible(page);
  }

  // A case about no money, a buyer's or a shop's, takes no proof: neither the page nor the link.
  for (const about of ["web-case-resolved", "web-money-restriction"]) {
    await open(page, context, { getStudioSupportCase: `example=${about}` });
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dossier introuvable");
    await page.goto(CASE);
    await expect(page.getByRole("region", { name: "Historique" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Joindre une preuve" })).toHaveCount(0);
  }
  // The case can't be read for want of the role: the role that reads it is named, not the one that attaches.
  await open(page, context, { getStudioSupportCase: "code=403, example=FORBIDDEN" });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Accès refusé");
});

test("S07 / Joindre une preuve: with a send in doubt, the way back reads the case again, and the sign-in says it may be there (T54)", async ({
  page,
  context,
}) => {
  await storage(context);
  await open(page, context);
  await page.goto(CASE);
  const proofs = page.getByRole("region", { name: "Preuves" });
  await expect(proofs).toContainText("Aucune pour le moment.");
  await proofs.getByRole("link", { name: "Joindre une preuve" }).click();
  await fill(page);
  await cutAttach(page);
  await send(page).click();
  await expect(result(page)).toHaveText("Fichier peut-être joint");
  // It was joined: the case the browser kept from before the send isn't shown again as it was.
  await mock(context, { ...ALL, getStudioSupportCase: "example=web-money-case-refund" });
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${CASE}$`, "u"));
  await expect(proofs).toContainText("Document 1");
  await expect(proofs).not.toContainText("Aucune pour le moment.");
  expect(await sent(API)).toHaveLength(1);

  for (const [answer, motif] of [
    ["code=502", "envoi"],
    ["code=401, example=UNAUTHENTICATED", "session"],
  ] as const) {
    await open(page, context, { addStudioCaseProofs: answer });
    await fill(page);
    await send(page).click();
    if (motif === "envoi") {
      await expect(result(page)).toHaveText("Fichier peut-être joint");
      await context.clearCookies({ name: "__Host-mb_session" });
      await page.getByRole("button", { name: "Réessayer" }).click();
    }
    await expect(page).toHaveURL(new RegExp(`/connexion\\?motif=${motif}$`, "u"));
    expect(await sent(API)).toHaveLength(1);
  }
});

test("S07 / Joindre une preuve: what's chosen and typed before the page's scripts run is kept (T13)", async ({
  page,
  context,
}) => {
  await storage(context);
  let run: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    run = resolve;
  });
  await page.route(/\/_next\/static\/.*\.js(?:\?.*)?$/u, async (route) => {
    await held;
    await route.fallback();
  });
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, ALL);
  await resetSeen();
  await page.goto(PAGE, { waitUntil: "commit" });
  await expect(send(page)).toBeDisabled();
  await note(page).fill(NOTE);
  await file(page).setInputFiles(PDF);
  run();
  await expect(send(page)).toBeEnabled();
  await expect(note(page)).toHaveValue(NOTE);
  await send(page).click();
  await expect(result(page)).toHaveText("Fichier joint");
  expect((await sent(API))[0]?.body).toEqual({ proof_upload_ids: ["upl_proof_1"], note: NOTE });
});
