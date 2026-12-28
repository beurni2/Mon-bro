// What waits at the partner, on Finances' own pages (spec §33; ux §20; T6, T7, T9, T34, T47): how many and since when,
// said where someone acts on it, with the way to the oldest; nothing when nothing waits; and when it can't be read, the
// page says so and stays as it is.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { accessible, BASE, mock, plant, resetSeen, seenByApi, shoot, studioSession } from "./helpers.ts";

const API = "/v1/studio/money-health";
const WAITS = "example=web-money-waits";
const PAYMENTS = "/finances/paiements";
const REFUNDS = "/finances/remboursements";
const PAYOUTS = "/finances/versements";
const UNREAD = "Ce qui est en attente n’a pas pu être lu.";

async function signedIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}
const asked = async () => (await seenByApi()).filter((r) => r.path === API).length;
const lines = (page: Page) => page.getByRole("list", { name: "À savoir", exact: true }).getByRole("listitem");
const oldest = (page: Page) => page.getByRole("link", { name: "Voir le plus ancien", exact: true });

for (const { name, path, shot, line, to, also } of [
  {
    name: "S09 / Paiements",
    path: PAYMENTS,
    shot: "S09-attente",
    line: /^2 paiements n’ont pas encore de résultat définitif, le plus ancien depuis le 5\s+décembre à 6\s+h\.\s*Voir le plus ancien$/u,
    to: `${PAYMENTS}/pay_unasked`,
    also: [
      /^4 messages du partenaire ne sont pas encore traités, le premier depuis le 8\s+décembre à 09:40\.$/u,
      /^Depuis 30 jours, 2 messages du partenaire n’ont pas été compris, le dernier le 6\s+décembre à 16:20\. Demander au partenaire ce qu’ils disaient\.$/u,
    ],
  },
  {
    name: "S10 / Remboursements",
    path: REFUNDS,
    shot: "S10-attente",
    line: /^2 remboursements ne sont pas encore terminés, sans compter ceux qui attendent l’argent d’une boutique\. Le plus ancien est à rendre depuis le 5\s+décembre à 7\s+h\.\s*Voir le plus ancien$/u,
    to: `${REFUNDS}/ref_ben_kit`,
    also: [],
  },
  {
    name: "S11 / Versements",
    path: PAYOUTS,
    shot: "S11-attente",
    line: /^3 versements envoyés n’ont pas encore de résultat définitif, le plus ancien depuis le 7\s+décembre à 9\s+h\.\s*Voir le plus ancien$/u,
    to: `${PAYOUTS}/pyo_a_1208`,
    also: [/^L’argent de 3 achats est bloqué\.$/u],
  },
]) {
  test(`${name}: what waits at the partner, since when, and the way to the oldest`, async ({ page, context }) => {
    await signedIn(context, { getStudioMoneyHealth: WAITS, listStudioPayouts: "example=to_send" });
    await page.goto(path);
    await expect(lines(page).filter({ hasText: line })).toBeVisible();
    for (const other of also) await expect(lines(page).filter({ hasText: other })).toBeVisible();
    await expect(oldest(page)).toHaveAttribute("href", to);
    expect(await asked()).toBe(1);
    await accessible(page);
    await shoot(page, shot);
  });

  test(`${name}: nothing said when nothing waits, and said when it can't be read`, async ({ page, context }) => {
    await signedIn(context, { getStudioMoneyHealth: "example=quiet", listStudioPayouts: "example=to_send" });
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("table")).toBeVisible();
    await expect(lines(page)).toHaveCount(0);
    await expect(page.getByText(UNREAD)).toHaveCount(0);
    // The list stands without it, whatever kept it from being read, and never waits long for it.
    for (const choice of ["code=502", "example=web-money-waits-unread", "wait=6, example=web-money-waits"]) {
      await mock(context, { getStudioMoneyHealth: choice, listStudioPayouts: "example=to_send" });
      await page.goto(path);
      await expect(page.getByText(UNREAD)).toBeVisible();
      await expect(page.getByRole("table")).toBeVisible();
      await expect(oldest(page)).toHaveCount(0);
    }
  });
}

test("Finances: one of each is said as one, and only on the list a page opens on", async ({ page, context }) => {
  await signedIn(context, {
    getStudioMoneyHealth: "example=web-money-waits-one",
    listStudioPayouts: "example=to_send",
  });
  await page.goto(REFUNDS);
  await expect(
    page.getByText(
      /^1 remboursement n’est pas encore terminé, sans compter ceux qui attendent l’argent d’une boutique\. Il est à rendre depuis le 5\s+décembre à 7\s+h\.\s*Voir ce remboursement$/u,
    ),
  ).toBeVisible();
  await page.getByRole("link", { name: "Voir ce remboursement", exact: true }).click();
  await expect(page).toHaveURL(`${BASE}${REFUNDS}/ref_ben_kit`);
  await resetSeen();
  for (const path of [`${REFUNDS}?etat=en-cours`, `${PAYOUTS}?etat=envoyes`, `${PAYMENTS}?curseur=page-2`]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(lines(page)).toHaveCount(0);
  }
  expect(await asked()).toBe(0);
});

test("S11: the money said to wait is simulated, even over an empty list (T44)", async ({ page, context }) => {
  await signedIn(context, { getStudioMoneyHealth: WAITS, listStudioPayouts: "example=none" });
  await page.goto(PAYOUTS);
  await expect(page.getByText("Aucun versement à envoyer", { exact: true })).toBeVisible();
  await expect(lines(page)).toHaveCount(2);
  await expect(page.getByText("Simulation — aucun argent réel", { exact: true })).toBeVisible();
  await mock(context, { getStudioMoneyHealth: "example=quiet", listStudioPayouts: "example=none" });
  await page.goto(PAYOUTS);
  await expect(page.getByText("Aucun versement à envoyer", { exact: true })).toBeVisible();
  await expect(page.getByText(/Simulation/u)).toHaveCount(0);
});
