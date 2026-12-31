// How many pieces a sale is of (ADR-095), against the contract's mock: said beside the product on every page that says
// the sale's amounts, which are for all of its pieces, and only once there are several: S04's cases, S09's payments,
// S10's refunds, S11's payouts and the sales whose money can't leave yet.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { accessible, fact, mock, plant, resetSeen, shoot, studioSession } from "./helpers.ts";

async function signedIn(context: BrowserContext, choices: Readonly<Record<string, string>>): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}
const section = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const rows = (page: Page) => page.getByRole("table").first().locator("tbody").getByRole("row");
/** The page says how many of one sale, and nothing of the others: one piece goes without saying. */
const onceOnly = (page: Page) => expect(page.locator("main").getByText(/quantité\s\d/u)).toHaveCount(1);

test("S09 / several pieces: said of the sale a search finds, and of a payment's own", async ({ page, context }) => {
  await signedIn(context, {
    listStudioPaymentsToCheck: "example=some",
    searchStudioPayments: "example=web-pieces-found",
    getStudioPayment: "example=web-pieces-payment",
  });
  await page.goto("/finances/paiements");
  const reference = page.getByRole("searchbox", { name: "Référence" });
  await reference.fill("A8HV-2NZE");
  await reference.press("Enter");
  await expect(rows(page).first()).toContainText(/· sac de 25\skg · quantité\s3/u);
  await onceOnly(page);
  await accessible(page);
  await shoot(page, "S09-recherche-plusieurs-pieces");

  await page.goto("/finances/paiements/pay_debby_ventilateur");
  await expect(fact(section(page, "Achat"), "Produit")).toHaveText(/^Ventilateur sur pied 16 pouces · quantité\s3$/u);
  await onceOnly(page);
});

test("S10 / several pieces: said of a refund in its list and on its page", async ({ page, context }) => {
  await signedIn(context, {
    listStudioRefunds: "example=web-pieces-refunds",
    getStudioRefund: "example=web-pieces-refund",
  });
  await page.goto("/finances/remboursements");
  await expect(rows(page).first()).toContainText(/\S · quantité\s3/u);
  await onceOnly(page);
  await page.goto("/finances/remboursements/ref_debby_huile");
  await expect(fact(section(page, "Ce remboursement"), "Produit")).toHaveText(/\S · quantité\s3$/u);
  await onceOnly(page);
});

test("S11 / several pieces: said of a payout's sale, and of one whose money can't leave yet", async ({
  page,
  context,
}) => {
  await signedIn(context, {
    getStudioPayout: "example=web-pieces-payout",
    listStudioHeldSales: "example=web-pieces-held",
  });
  await page.goto("/finances/versements/pyo_a_1207");
  await onceOnly(page);
  await expect(page.getByRole("rowheader", { name: /\S · quantité\s3/u })).toHaveCount(1);
  await accessible(page);
  await shoot(page, "S11-versement-plusieurs-pieces");
  await page.goto("/finances/versements/bloques");
  await expect(rows(page).first()).toContainText(/\S · quantité\s3/u);
  await onceOnly(page);
});

test("S04 / several pieces: said of what a case is about, a buyer's or a shop's", async ({ page, context }) => {
  await signedIn(context, { getStudioSupportCase: "example=web-pieces-case" });
  await page.goto("/assistance/dossiers/cas_debby_a");
  await expect(fact(page, "Produit").first()).toHaveText(/\S · quantité\s3$/u);
  await onceOnly(page);
  await accessible(page);
  // Said again where a decision is checked, before it's sent.
  const actions = page.getByRole("region", { name: "Actions", exact: true });
  await actions.locator("summary").filter({ hasText: "Résoudre le dossier" }).click();
  await page.getByRole("radio", { name: /^Annuler la réservation/u }).check();
  await page.getByRole("textbox", { name: "Ce que lira l’acheteur" }).fill("Ta réservation est annulée.");
  await page.getByRole("textbox", { name: "Motif interne" }).fill("La boutique le confirme.");
  await page.getByRole("button", { name: "Vérifier la décision" }).click();
  await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeFocused();
  await expect(fact(actions, "Réservation")).toHaveText(/^W4RT-6MHC · .*\S · quantité\s3$/u);

  await mock(context, { getStudioSupportCase: "example=web-pieces-shop-case" });
  await page.goto("/assistance/dossiers/cas_debby_a");
  await expect(fact(page, "Produit").first()).toHaveText(/\S · quantité\s3$/u);
  await onceOnly(page);

  // What a paid sale's money goes to is decided on a page of its own.
  await mock(context, {
    getStudioSupportCase: "example=web-pieces-decide-case",
    previewStudioCaseDecision: "example=web-decide",
  });
  await page.goto("/assistance/dossiers/cas_ben_ventilateur/decider");
  await expect(fact(page.locator(".record-main"), "Produit")).toHaveText(
    /^Ventilateur sur pied 16 pouces · quantité\s3$/u,
  );
});
