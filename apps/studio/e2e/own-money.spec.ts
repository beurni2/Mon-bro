// What Mon Bro puts at the partner itself (spec §15, §16, §19; ux §20; S01, S11, S12; F13; FQ127, FQ149; T9, T34, T38, T42,
// T43), against the contract's mock: how much it has still to put and how, in « À traiter » and « Relevés »; the sale that
// waits for it; and money that came in, which two people say is Mon Bro's own, on a proof.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  fact,
  mock,
  plant,
  resetSeen,
  scripted,
  seenByApi,
  sentHtml,
  shoot,
  studioSession,
} from "./helpers.ts";

const DIFFERENCES = "/finances/differences";
const CAME = `${DIFFERENCES}/dif_argent_mon_bro`;
const TO_COVER = /^Mon Bro doit remettre 1\s700\sF\sCFA chez le partenaire$/u;
const PROOF = /^Il faut d’abord joindre une preuve\s: celle du virement, ou la réponse écrite du partenaire\.$/u;
const TO_COME =
  /^Les choix pour régler cette différence s’afficheront ici quand tous les relevés seront arrivés et que les paiements qui manquent chez le partenaire seront réglés\.$/u;
const EFFECT =
  /^La preuve montre que ces 1\s700\sF\sCFA viennent du compte de Mon Bro, pas d’un acheteur ni d’une boutique\. Ils remplacent l’argent de ses pertes et de ses frais, en commençant par les plus anciens\.$/u;

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const choices = (page: Page) => page.getByRole("group").locator("label");
async function open(
  page: Page,
  context: BrowserContext,
  path: string,
  its: Readonly<Record<string, string>>,
): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, its);
  await resetSeen();
  await page.goto(path);
}
/** What the page doesn't need stays out of its HTML and its payload (T9, T13). */
async function nothingUnshown(page: Page): Promise<void> {
  const html = await sentHtml(page);
  for (const id of ["br_", "zone_", "mer_", "ord_", "usr_", "upl_"]) expect(html, id).not.toContain(`"${id}`);
}

test("S01, S12 / what Mon Bro has to put at the partner: a line in « À traiter », and how to do it in « Relevés »", async ({
  page,
  context,
}) => {
  await open(page, context, "/a-traiter", {
    getStudioOverview: "example=finance",
    listStudioStatements: "example=to_cover",
  });
  const line = page.getByRole("listitem").filter({ hasText: "Argent que Mon Bro doit remettre" });
  // A sum, not a count.
  await expect(line).toHaveText(
    /^Argent que Mon Bro doit remettre\s*1\s700\sF\sCFA\s*Ouvrir\s:\sArgent que Mon Bro doit remettre$/u,
  );
  await accessible(page);
  await shoot(page, "S01-bureau-argent-a-remettre");
  await line.getByRole("link").click();
  await expect(page).toHaveURL(`${BASE}/finances/releves`);
  const panel = page.locator(".status").filter({ has: page.getByRole("heading", { name: TO_COVER }) });
  await expect(panel.locator("p")).toHaveText([
    "C’est ce que Mon Bro a perdu ou payé en frais, moins ce qu’il a déjà remis. Un acheteur ou une boutique ne le paie jamais.",
    /^Si ce virement n’est pas déjà parti, faites-le depuis le compte de Mon Bro\. Quand il apparaît dans un relevé, ouvrez sa différence, joignez la preuve du virement et choisissez «\sArgent de Mon Bro\s»\. Une autre personne l’approuve, et cette somme disparaît d’ici\.$/u,
  ]);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S12-releves-argent-a-remettre");
  // Nothing to put: nothing is said, in either.
  await mock(context, {
    getStudioOverview: "example=web-overview-queues-finance",
    listStudioStatements: "example=some",
  });
  for (const path of ["/finances/releves", "/a-traiter"]) {
    await page.goto(path);
    await expect(title(page)).toBeVisible();
    await expect(page.locator("main")).not.toContainText("doit remettre");
  }
});

test("S11 / Argent bloqué: a sale whose money Mon Bro lost waits for it, and the way to how much (T42)", async ({
  page,
  context,
}) => {
  await open(page, context, "/finances/versements/bloques", { listStudioHeldSales: "example=loss_to_cover" });
  const row = page.getByRole("table", { name: "Achats dont l’argent est bloqué" }).locator("tbody").getByRole("row");
  await expect(row).toHaveText(
    /Mon Bro a perdu de l’argent de cet achat\. Il doit d’abord le remettre chez le partenaire\.\s*Voir combien Mon Bro doit remettre/su,
  );
  await expect(link(page, "Voir combien Mon Bro doit remettre")).toHaveAttribute("href", "/finances/releves");
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S11-argent-bloque-perte");
});

test("S12 / Différence: money that came in for nothing of ours has no answer while a statement or a payment is missing", async ({
  page,
  context,
}) => {
  await open(page, context, CAME, { getStudioDifference: "example=own_money_waits" });
  await expect(page.getByText(TO_COME)).toHaveCount(1);
  await expect(link(page, "Corriger nos comptes")).toHaveCount(0);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S12-difference-argent-a-expliquer");
});

test("S12 / Corriger nos comptes: money that came in is Mon Bro's own, on a proof, and by two people", async ({
  page,
  context,
}) => {
  // It's that, or our books have it already. A proof comes first: that's said once for both, with the way to attach it.
  await open(page, context, CAME, { getStudioDifference: "example=own_money" });
  await link(page, "Corriger nos comptes").click();
  await expect(title(page)).toHaveText("Corriger nos comptes");
  await expect(choices(page).locator(".strong")).toHaveText(["Nos comptes sont justes", "Argent de Mon Bro"]);
  await expect(choices(page).getByText(EFFECT)).toBeVisible();
  for (const radio of await page.getByRole("radio").all()) await expect(radio).toBeDisabled();
  await expect(page.getByText(PROOF)).toHaveCount(1);
  await expect(link(page, "Joindre une preuve")).toHaveAttribute("href", `${CAME}/preuve`);
  await expect(button(page, "Proposer la correction")).toHaveCount(0);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S12-corriger-argent-de-mon-bro");
  // With no line, the same.
  await mock(context, { getStudioDifference: "example=off_statement_in" });
  await page.goto(`${DIFFERENCES}/dif_sans_ligne_entree/corriger`);
  await expect(choices(page).locator(".strong")).toHaveText(["Nos comptes sont justes", "Argent de Mon Bro"]);
  await expect(page.getByText(PROOF)).toHaveCount(1);
  await accessible(page);
  await shoot(page, "S12-corriger-argent-sans-ligne", ["390", "1280"]);

  // Another person reads what was said, and its proof, then approves it: never a sum is sent (T43).
  await mock(context, {
    getStudioDifference: "example=own_money_to_decide",
    decideStudioCorrection: "example=own_money_approved",
  });
  await page.goto(`${CAME}/corriger`);
  await expect(title(page)).toHaveText("Correction à approuver");
  await expect(fact(page, "Correction")).toHaveText("Argent de Mon Bro");
  await expect(fact(page, "Ce qui change")).toHaveText(EFFECT);
  await expect(link(page, "Lire les preuves jointes")).toBeVisible();
  await accessible(page);
  await shoot(page, "S12-approuver-argent-de-mon-bro", ["390", "1280"]);
  await scripted(page, "form.edit-form");
  await page.getByRole("textbox", { name: "Votre motif", exact: true }).fill("Le reçu du virement est joint.");
  await button(page, "Approuver la correction").click();
  await expect(page.locator("#result-title")).toHaveText("Correction approuvée");
  const [only, ...others] = (await seenByApi()).filter(({ method }) => method === "POST");
  expect(others).toEqual([]);
  expect(only).toMatchObject({
    path: "/v1/studio/corrections/cor_argent_mon_bro/decision",
    body: { decision: "approve", note: "Le reçu du virement est joint." },
  });
  // Settled, it says so, and what it was.
  await mock(context, { getStudioDifference: "example=own_money_settled" });
  await page.goto(CAME);
  await expect(page.locator("main")).toContainText("Argent de Mon Bro");
  await expect(link(page, "Corriger nos comptes")).toHaveCount(0);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S12-argent-de-mon-bro-regle", ["390", "1280"]);
});
