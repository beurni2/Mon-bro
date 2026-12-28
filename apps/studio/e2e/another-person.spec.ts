// Nobody in Studio decides about their own money (FQ150; docs/plans/stage-4-own-decisions.md; T6), against the contract's
// mock: whoever made a purchase, or works in its shop, reads its refund (S10), its payout (S11), its difference with the
// partner (S12) and its case (S07) whole, and in place of every step that decides about it, that another person does.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { accessible, BASE, mock, plant, resetSeen, seenByApi, shoot, studioSession } from "./helpers.ts";

const REFUND = "/finances/remboursements/ref_ben_kit";
const PAYOUT = "/finances/versements/pyo_a_1208";
const DIFFERENCE = "/finances/differences/dif_trop";
const CASE = "/assistance/dossiers/cas_ben_ventilateur";
/** What that person has to do, page by page. */
const RESEND = "relancer ce remboursement";
const SEND = "envoyer ce versement";
const SETTLE = "régler cette différence";
const HANDLE = "traiter ce dossier";
const BUYER = "Vous avez fait cet achat.";
const SHOP = "Vous travaillez dans cette boutique.";

async function open(
  page: Page,
  context: BrowserContext,
  path: string,
  choices: Readonly<Record<string, string>>,
): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
  await page.goto(path);
}

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
/** What stands in place of the steps: one sentence, and nothing to press but the way back. */
const another = (page: Page, what: string) =>
  page.getByRole("region", { name: `Une autre personne doit ${what}`, exact: true });
/** Nothing was asked of the API but to read. */
const onlyRead = async () => (await seenByApi()).filter(({ method }) => method !== "GET");

test("S10: whoever made the purchase reads its refund, and doesn't make a new one", async ({ page, context }) => {
  await open(page, context, REFUND, { getStudioRefund: "example=yours" });
  await expect(another(page, RESEND).locator("p")).toHaveText([BUYER]);
  await expect(page.getByRole("heading", { name: "Le paiement d’origine" })).toBeVisible();
  await expect(button(page, /Relancer/u)).toHaveCount(0);
  // What was refused is still said first, and following it is theirs too.
  await expect(page.locator("#trouble-title")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Suivi" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S10-remboursement-autre-personne");
});

test("S11: whoever works in the shop reads its payout, and doesn't send it, alone or among others", async ({
  page,
  context,
}) => {
  await open(page, context, PAYOUT, { getStudioPayout: "example=yours" });
  await expect(another(page, SEND).locator("p")).toHaveText([SHOP]);
  await expect(page.getByRole("link", { name: /^Envoyer/u })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S11-versement-autre-personne", ["390", "1280"]);

  // Among those of the day, it stays while the others leave.
  await mock(context, { listStudioPayouts: "example=to_send", previewStudioPayouts: "example=your_shop" });
  await page.goto("/finances/versements/envoi");
  const left = page.getByRole("region", { name: "Ne partent pas", exact: true });
  await expect(left.getByRole("listitem")).toHaveText([
    /^Boutique Awa · Pissy\s*L6RC-9WKB\s*Vous travaillez dans cette boutique\s: une autre personne doit envoyer ce versement\.\s*Ouvrir le versement L6RC-9WKB$/su,
  ]);
  await expect(left.getByRole("link")).toHaveAttribute("href", "/finances/versements/pyo_awa_1208");
  await expect(button(page, /^Envoyer ce versement/u)).toBeVisible();
  await accessible(page);
  await shoot(page, "S11-envoi-votre-boutique", ["390", "1280"]);
});

test("S12: whoever made the purchase reads the difference, and neither settles it nor gives the money back", async ({
  page,
  context,
}) => {
  await open(page, context, DIFFERENCE, { getStudioDifference: "example=yours" });
  await expect(another(page, SETTLE).locator("p")).toHaveText([BUYER]);
  await expect(link(page, "Corriger nos comptes")).toHaveCount(0);
  await expect(link(page, "Rendre cet argent")).toHaveCount(0);
  // The partner's own record stays theirs to ask for; its written answer, and what may still be chosen, are another's.
  await expect(page.getByRole("heading", { name: "Suivi" })).toBeVisible();
  await expect(link(page, "Joindre une preuve")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText("choix");
  await accessible(page);
  await shoot(page, "S12-difference-autre-personne");

  // The pages that settle it, or help to, opened by their address.
  for (const [page_, name] of [
    ["corriger", "Corriger nos comptes"],
    ["rendre", "Rendre cet argent"],
    ["preuve", "Joindre une preuve"],
  ] as const) {
    await page.goto(`${DIFFERENCE}/${page_}?curseur=page-2`);
    await expect(title(page)).toHaveText(name);
    await expect(another(page, SETTLE).locator("p")).toHaveText([BUYER]);
    await expect(page.getByRole("button", { name: /Proposer|Rendre|Joindre/u })).toHaveCount(0);
    await accessible(page);
    await shoot(page, `S12-${page_}-autre-personne`, ["390"]);
    await link(page, "Revenir à la différence").click();
    await expect(page).toHaveURL(`${BASE}${DIFFERENCE}?curseur=page-2`);
  }

  // While nothing may settle it yet, and once it's settled, nobody is asked for; a proof of it isn't theirs to join.
  for (const example of ["web-difference-yours-paused", "web-difference-yours-settled"]) {
    await mock(context, { getStudioDifference: `example=${example}` });
    await page.goto(DIFFERENCE);
    await expect(page.getByRole("heading", { name: "Les deux côtés" })).toBeVisible();
    await expect(another(page, SETTLE)).toHaveCount(0);
    await expect(link(page, "Joindre une preuve")).toHaveCount(0);
    await accessible(page);
  }
  await page.goto(`${DIFFERENCE}/preuve?curseur=page-2`);
  await expect(page).toHaveURL(`${BASE}${DIFFERENCE}?curseur=page-2`);
  expect(await onlyRead()).toEqual([]);
});

test("S07: whoever works in the shop reads the case whole, and takes no step on it", async ({ page, context }) => {
  await open(page, context, CASE, { getStudioSupportCase: "example=web-money-case-yours" });
  const actions = page.getByRole("region", { name: "Actions", exact: true });
  await expect(another(page, HANDLE).locator("p")).toHaveText([SHOP]);
  await expect(actions.getByRole("button")).toHaveCount(0);
  await expect(actions.getByRole("link")).toHaveCount(0);
  await expect(actions.locator("summary")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Joindre une preuve" })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S07-dossier-autre-personne");

  // Its pages of one step each, opened by their address.
  for (const [step, name, example, part] of [
    ["decider", "Décider de ce dossier", "web-money-case-yours", SHOP],
    ["preuve", "Joindre une preuve", "web-money-case-yours", SHOP],
    ["corriger", "Décider qui paie", "web-correct-case-yours", BUYER],
  ] as const) {
    await mock(context, { getStudioSupportCase: `example=${example}` });
    await page.goto(`${CASE}/${step}`);
    await expect(title(page)).toHaveText(name);
    await expect(another(page, HANDLE).locator("p")).toHaveText([part]);
    await expect(page.locator("main").getByRole("button")).toHaveCount(0);
    await accessible(page);
    await shoot(page, `S07-${step}-autre-personne`, ["390"]);
    await link(page, "Revenir au dossier").click();
    await expect(page).toHaveURL(`${BASE}${CASE}`);
  }
  // Not even the preview of a decision was asked for.
  expect(await onlyRead()).toEqual([]);
});

test("S07: of a case that waits for nobody, whoever has a part in it reads that there's nothing to do", async ({
  page,
  context,
}) => {
  const actions = page.getByRole("region", { name: "Actions", exact: true });
  await open(page, context, CASE, { getStudioSupportCase: "example=web-money-case-yours-decided" });
  await expect(page.getByRole("heading", { name: "Décision", exact: true })).toBeVisible();
  await expect(another(page, HANDLE)).toHaveCount(0);
  await expect(actions.locator("p")).toHaveText(["Rien à faire sur ce dossier."]);
  await accessible(page);
  await shoot(page, "S07-dossier-autre-personne-decide", ["390", "1280"]);
  // Nor do its pages, opened by their address, ask for somebody.
  for (const step of ["decider", "corriger"]) {
    await page.goto(`${CASE}/${step}`);
    await expect(link(page, "Revenir au dossier")).toBeVisible();
    await expect(another(page, HANDLE)).toHaveCount(0);
    await expect(page.locator("main").getByRole("button")).toHaveCount(0);
    await accessible(page);
  }

  // One that ends once the shop has given the money back says so.
  await mock(context, { getStudioSupportCase: "example=web-money-recovery-yours" });
  await page.goto(CASE);
  await expect(another(page, HANDLE)).toHaveCount(0);
  await expect(actions.locator("p")).toHaveText([/^Vous n’avez pas à fermer ce dossier/u]);

  // Who bears a payment taken back is still to settle: another person does.
  await mock(context, { getStudioSupportCase: "example=web-correct-case-yours" });
  await page.goto(CASE);
  await expect(another(page, HANDLE).locator("p")).toHaveText([BUYER]);
  await expect(link(page, "Décider qui paie")).toHaveCount(0);
  await expect(actions.locator("p")).toHaveCount(1);
  await accessible(page);
});
