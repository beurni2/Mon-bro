// S06's three acts on a Plan d'offre, each on its page (spec §12, §19; ux §20; studio §14.1, §15; FQ143; A14; T6, T7,
// T13, T34 to T36, T44, T51, T54), against the contract's mock: what an administrator may do with a plan in each of its
// states; what the act does, said before it's made, and who reads its reason; one command for one press; then how it
// ended: recorded, the plan changed meanwhile, or refused. A send with no answer, and the ways out, are tried with
// Studio's other forms (resend.spec.ts, ways-out.spec.ts).
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { accessible, BASE, mock, plant, resetSeen, seenByApi, shoot, standsIn, studioSession } from "./helpers.ts";

const PLAN = "/assistance/marche/plans-offre/pl_ventilateur_boutique_a";
const DECISIONS = "/v1/studio/campaigns/pl_ventilateur_boutique_a/decisions";
const WHY = "Trois acheteurs disent que la boutique est fermée.";
const STOP = "Arrêter les nouvelles participations";
const RESUME = "Reprendre les participations";
const CANCEL = "Annuler le plan";
const SHOP_READS = "La boutique lira ce motif. Les acheteurs ne le verront pas.";

async function signedIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const part = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const alert = (page: Page, name: string) => page.getByRole("alert", { name, exact: true });
const said = (page: Page) => part(page, "Ce qui se passe").getByRole("listitem");
const reason = (page: Page) => page.getByRole("textbox", { name: "Motif", exact: true });
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const toPlan = (page: Page) => page.getByRole("link", { name: "Voir le plan", exact: true });
const sent = async () => (await seenByApi()).filter((r) => r.method === "POST" && r.path === DECISIONS);

test("S06: what an administrator may do with a plan, in each of its states, and nobody else", async ({
  page,
  context,
}) => {
  await signedIn(context);
  const offered = async (state: string, ...acts: readonly string[]) => {
    await mock(context, { getStudioCampaign: `example=${state}` });
    await page.goto(PLAN);
    await expect(part(page, "Conditions du plan")).toBeVisible();
    await expect(part(page, "Actions").getByRole("link")).toHaveText([...acts]);
  };
  await offered("running", STOP, CANCEL);
  await expect(part(page, "Actions").getByRole("link", { name: STOP })).toHaveAttribute("href", `${PLAN}/arreter`);
  await offered("scheduled", STOP, CANCEL);
  await offered("stopped", RESUME, CANCEL);
  await shoot(page, "S06-actions", ["390", "1280"]);
  await offered("verifying", CANCEL);
  for (const state of ["collecting", "unsuccessful", "cancelled"]) await offered(state);

  // Support and finance read the plan; an act's own address refuses them.
  for (const role of ["web-support", "web-finance"]) {
    await mock(context, { getStudioOverview: `example=${role}` });
    await page.goto(PLAN);
    await expect(title(page)).toHaveText("Ventilateur sur pied 16 pouces");
    await expect(part(page, "Actions")).toHaveCount(0);
    await page.goto(`${PLAN}/annuler`);
    await expect(title(page)).toHaveText("Accès refusé");
    await expect(page.getByText("Cet écran est réservé aux administrateurs.", { exact: true })).toBeVisible();
  }
});

test("S06 / Une autre personne: no act on a plan of one's own shop, or that one has joined, by its page or its address", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioCampaign: "example=web-plan-of-your-shop" });
  await page.goto(PLAN);
  const another = part(page, "Une autre personne décide pour ce plan");
  await expect(another.getByRole("paragraph")).toHaveText("Vous travaillez dans cette boutique.");
  await expect(part(page, "Actions")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S06-une-autre-personne");
  for (const [act, name] of [
    ["arreter", STOP],
    ["annuler", CANCEL],
  ] as const) {
    await page.goto(`${PLAN}/${act}`);
    await expect(title(page)).toHaveText(name);
    await expect(another).toBeVisible();
    await expect(page.locator("main").getByRole("button")).toHaveCount(0);
    await expect(reason(page)).toHaveCount(0);
    await expect(toPlan(page)).toHaveAttribute("href", PLAN);
  }
  await accessible(page);

  await mock(context, { getStudioCampaign: "example=web-plan-you-joined" });
  await page.goto(`${PLAN}/annuler`);
  await expect(another.getByRole("paragraph")).toHaveText("Vous avez une place dans ce plan.");
  // Nothing is left to decide: nobody is said to do it.
  await mock(context, { getStudioCampaign: "example=web-plan-of-your-shop-ended" });
  await page.goto(PLAN);
  await expect(part(page, "Conditions du plan")).toBeVisible();
  await expect(another).toHaveCount(0);
  await page.goto(`${PLAN}/annuler`);
  await expect(page.getByText("Le résultat de ce plan est fixé")).toBeVisible();
  await expect(another).toHaveCount(0);

  // Joined, or taken on by the shop, since the page was read: the service refuses, and the plan says why.
  await mock(context, { getStudioCampaign: "example=running", decideStudioCampaign: "code=403, example=FORBIDDEN" });
  await page.goto(`${PLAN}/annuler`);
  await reason(page).fill(WHY);
  await press(page, CANCEL);
  await expect(part(page, "Le service a refusé cette action.")).toBeVisible();
  await mock(context, { getStudioCampaign: "example=web-plan-of-your-shop" });
  await toPlan(page).click();
  await expect(another).toBeVisible();
});

test("S06 / Suspension: new places stopped, what it does said before, and its reason read by the shop alone", async ({
  page,
  context,
}) => {
  await signedIn(context, { decideStudioCampaign: "example=stopped" });
  await page.goto(`${PLAN}?etat=termines&curseur=c1`);
  await page.getByRole("link", { name: STOP, exact: true }).click();
  await expect(page).toHaveURL(`${BASE}${PLAN}/arreter?etat=termines&curseur=c1`);
  await expect(title(page)).toHaveText(STOP);
  await standsIn(page, "Assistance", { back: "Plans d’offre" });
  await expect(page.getByText("Boutique A · Gounghin", { exact: true })).toBeVisible();
  await expect(page.getByText("Simulation — aucun argent réel", { exact: true })).toBeVisible();
  await expect(said(page)).toHaveText([
    "Plus personne ne peut rejoindre ce plan.",
    "Un acheteur en train de payer peut finir.",
    "Les acheteurs qui ont payé gardent leur place, et le plan se termine à la date prévue.",
    "Vous pourrez revenir sur cette décision jusqu’à la fin du plan, le 4 décembre à 18 h.",
  ]);
  await expect(page.getByText(SHOP_READS, { exact: true })).toBeVisible();
  await accessible(page);
  await shoot(page, "S06-suspension", ["390", "1280", "320", "390-200"]);

  // No reason, nothing sent; the field says what it lacks and takes the focus.
  await press(page, STOP);
  await expect(page.getByText("Écrivez le motif, en 300 caractères au plus.", { exact: true })).toBeVisible();
  await expect(reason(page)).toBeFocused();
  expect(await sent()).toEqual([]);

  await reason(page).fill(`  ${WHY}  `);
  await press(page, STOP);
  await expect(title(page)).toHaveText("Nouvelles participations arrêtées");
  await expect(title(page)).toBeFocused();
  await expect(page.getByText("La boutique est prévenue.", { exact: true })).toBeVisible();
  const [one, ...more] = await sent();
  expect(more).toEqual([]);
  expect(one?.body).toEqual({ decision: "stop", reason: WHY });
  expect(one?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/u);
  await accessible(page);
  await shoot(page, "S06-suspension-enregistree", ["390", "1280"]);
  await expect(toPlan(page)).toHaveAttribute("href", `${PLAN}?etat=termines&curseur=c1`);

  // Nobody in it, and not open yet: nothing is said of those who paid or are paying.
  await mock(context, { getStudioCampaign: "example=scheduled" });
  await page.goto(`${PLAN}/arreter`);
  await expect(said(page)).toHaveText([
    "Personne ne pourra rejoindre ce plan à son ouverture.",
    /^Vous pourrez revenir sur cette décision jusqu’à la fin du plan, le /u,
  ]);
});

test("S06 / Suspension lifted: until when buyers may join again, or why the plan still takes nobody", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioCampaign: "example=stopped", decideStudioCampaign: "example=web-plan-resumed" });
  await page.goto(`${PLAN}/reprendre`);
  await expect(title(page)).toHaveText(RESUME);
  await expect(said(page)).toHaveText([
    "De nouveaux acheteurs peuvent rejoindre ce plan tant qu’il reste des pièces, jusqu’à sa fin, le 4 décembre à 18 h.",
  ]);
  await expect(
    page.getByText("Ce motif reste dans Studio. Ni la boutique ni les acheteurs ne le verront.", { exact: true }),
  ).toBeVisible();
  await accessible(page);
  await shoot(page, "S06-reprise", ["390", "1280"]);
  await reason(page).fill("La boutique a rouvert.");
  await press(page, RESUME);
  await expect(title(page)).toHaveText("Arrêt des participations levé");
  // Its shop sees the stop gone, not why.
  await expect(page.getByText("La boutique est prévenue.", { exact: true })).toHaveCount(0);
  await expect(part(page, "Le plan restera fermé aux nouveaux acheteurs")).toHaveCount(0);
  expect((await sent()).map(({ body }) => body)).toEqual([{ decision: "resume", reason: "La boutique a rouvert." }]);

  // Every place taken: said, since nobody can join before one is given up.
  await mock(context, { getStudioCampaign: "example=web-plan-full-stopped" });
  await page.goto(`${PLAN}/reprendre`);
  await expect(said(page).first()).toHaveText("Toutes les places sont prises pour le moment.");

  // Another reason holds: opening it again opens nothing yet, said before and after.
  await mock(context, {
    getStudioCampaign: "example=web-plan-stopped-twice",
    decideStudioCampaign: "example=web-plan-resumed-short",
  });
  await page.goto(`${PLAN}/reprendre`);
  const still = part(page, "Le plan restera fermé aux nouveaux acheteurs").getByRole("paragraph");
  await expect(still).toHaveText(["La boutique n’a plus assez de pièces en stock pour tout ce qu’elle a promis."]);
  await expect(part(page, "Ce qui se passe")).toHaveCount(0);
  await reason(page).fill("La boutique a rouvert.");
  await press(page, RESUME);
  await expect(title(page)).toHaveText("Arrêt des participations levé");
  await expect(still).toHaveCount(1);
  await shoot(page, "S06-reprise-toujours-ferme", ["390", "1280"]);

  // Not open yet.
  await mock(context, { getStudioCampaign: "example=web-plan-scheduled-stopped-by-us" });
  await page.goto(`${PLAN}/reprendre`);
  await expect(said(page)).toHaveText([/^De nouveaux acheteurs pourront rejoindre ce plan dès son ouverture, le /u]);
});

test("S06 / Annulation: how many buyers get their money back and how much, then the plan cancelled", async ({
  page,
  context,
}) => {
  await signedIn(context, { decideStudioCampaign: "example=cancelled" });
  await page.goto(`${PLAN}/annuler`);
  await expect(title(page)).toHaveText(CANCEL);
  const what = part(page, "Ce qui se passe");
  await expect(what.locator(".facts > div")).toHaveText([
    /^Acheteurs à rembourser\s*24$/u,
    /^Argent qui revient aux acheteurs\s*72\s000\sF\sCFA$/u,
  ]);
  await expect(said(page)).toHaveText([
    "C’est définitif : un plan annulé ne peut pas reprendre.",
    "Chaque acheteur récupère ce qu’il a payé pour le produit.",
    "Un paiement encore sans réponse, s’il est accepté, reviendra en entier.",
    "Les pièces gardées pour ce plan reviennent dans le stock de la boutique.",
  ]);
  await expect(page.getByText(SHOP_READS, { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Garder le plan", exact: true })).toHaveAttribute("href", PLAN);
  await accessible(page);
  await shoot(page, "S06-annulation", ["390", "1280", "320", "390-200"]);

  await reason(page).fill(WHY);
  await press(page, CANCEL);
  await expect(title(page)).toHaveText("Plan annulé");
  await expect(page.locator("main .facts > div")).toHaveText([/^Argent qui revient aux acheteurs\s*51\s000\sF\sCFA$/u]);
  // Only the partner says that money has gone back (T34).
  await expect(page.locator("main")).not.toContainText(/rembours/iu);
  // With what the page said goes back: the API cancels nothing that gives back more (T54).
  const seen = { buyers: 24, pieces: 24, back_xof: 72_000 };
  expect((await sent()).map(({ body }) => body)).toEqual([{ decision: "cancel", reason: WHY, seen }]);
  await accessible(page);
  await shoot(page, "S06-annulation-enregistree", ["390", "1280"]);

  // Fees stay with the partner; with no payment confirmed, no money is spoken of.
  await mock(context, { getStudioCampaign: "example=web-plan-not-open" });
  await page.goto(`${PLAN}/annuler`);
  await expect(said(page).filter({ hasText: "Les frais d’une place confirmée ne reviennent pas." })).toHaveCount(1);
  // Closed, its last payments being checked: it can still be cancelled, until its result is fixed.
  await mock(context, { getStudioCampaign: "example=late" });
  await page.goto(`${PLAN}/annuler`);
  await expect(what.locator(".facts > div").first()).toHaveText(/^Acheteurs à rembourser\s*28$/u);
  await expect(said(page)).toHaveCount(4);
  // The partner gave one of them their payment back since the close: they get nothing more.
  await mock(context, { getStudioCampaign: "example=web-plan-given-back" });
  await page.goto(`${PLAN}/annuler`);
  await expect(what.locator(".facts > div")).toHaveText([
    /^Acheteurs à rembourser\s*27$/u,
    /^Argent qui revient aux acheteurs\s*81\s000\sF\sCFA$/u,
  ]);
  await expect(said(page)).toHaveText([
    "C’est définitif : un plan annulé ne peut pas reprendre.",
    "Le partenaire a déjà rendu l’argent d’une pièce.",
    "Chaque autre acheteur récupère ce qu’il a payé pour le produit.",
    "Un paiement encore sans réponse, s’il est accepté, reviendra en entier.",
    "Les pièces gardées pour ce plan reviennent dans le stock de la boutique.",
  ]);
  await shoot(page, "S06-annulation-deja-rendu", ["390", "1280"]);
  await mock(context, { getStudioCampaign: "example=web-plan-given-back-two" });
  await page.goto(`${PLAN}/annuler`);
  await expect(said(page).nth(1)).toHaveText("Le partenaire a déjà rendu l’argent de 2 pièces.");
  await mock(context, { getStudioCampaign: "example=web-plan-given-back-all" });
  await page.goto(`${PLAN}/annuler`);
  await expect(what.locator(".facts > div").last()).toHaveText(/^Argent qui revient aux acheteurs\s*0\sF\sCFA$/u);
  await expect(said(page)).toHaveText([
    "C’est définitif : un plan annulé ne peut pas reprendre.",
    "Le partenaire a déjà rendu l’argent d’une pièce.",
    "Un paiement encore sans réponse, s’il est accepté, reviendra en entier.",
    "Les pièces gardées pour ce plan reviennent dans le stock de la boutique.",
  ]);
  // Up to three pieces each: the buyers and what they bought, apart (ADR-095).
  await mock(context, { getStudioCampaign: "example=several_each" });
  await page.goto(`${PLAN}/annuler`);
  await expect(what.locator(".facts > div")).toHaveText([
    /^Acheteurs à rembourser\s*14$/u,
    /^Pièces qu’ils ont payées\s*24$/u,
    /^Argent qui revient aux acheteurs\s*72\s000\sF\sCFA$/u,
  ]);
  await accessible(page);
  await shoot(page, "S06-annulation-plusieurs-pieces", ["390", "1280"]);
  await mock(context, { getStudioCampaign: "example=web-plan-several-given-back" });
  await page.goto(`${PLAN}/annuler`);
  await expect(what.locator(".facts > div")).toHaveText([
    /^Acheteurs à rembourser\s*15$/u,
    /^Pièces qu’ils ont payées\s*26$/u,
    /^Argent qui revient aux acheteurs\s*78\s000\sF\sCFA$/u,
  ]);
  await expect(said(page).nth(1)).toHaveText("Le partenaire a déjà rendu l’argent de 2 pièces.");
  // One paying, nobody confirmed.
  await mock(context, { getStudioCampaign: "example=web-plan-first-paying" });
  await page.goto(`${PLAN}/annuler`);
  await expect(what.locator(".facts")).toHaveCount(0);
  await expect(said(page)).toHaveText([
    "C’est définitif : un plan annulé ne peut pas reprendre.",
    "Aucun paiement n’est confirmé pour le moment.",
    "Un paiement encore sans réponse, s’il est accepté, reviendra en entier.",
    "Les pièces gardées pour ce plan reviennent dans le stock de la boutique.",
  ]);
  await mock(context, { getStudioCampaign: "example=scheduled" });
  await page.goto(`${PLAN}/annuler`);
  await expect(what.locator(".facts")).toHaveCount(0);
  await expect(said(page)).toHaveText([
    "C’est définitif : un plan annulé ne peut pas reprendre.",
    "Aucun paiement n’est confirmé pour le moment.",
    "Les pièces gardées pour ce plan reviennent dans le stock de la boutique.",
  ]);
});

test("S06 / Annulation: buyers who paid since the page was read, and nothing cancelled until it says so (T54)", async ({
  page,
  context,
}) => {
  const stale = { decideStudioCampaign: "code=409, example=PREVIEW_STALE" };
  const nothing = { getStudioCampaign: "example=web-plan-grown" };
  await signedIn(context, { ...nothing, ...stale });
  await page.goto(`${PLAN}/annuler`);
  const what = part(page, "Ce qui se passe");
  await expect(what.locator(".facts")).toHaveCount(0);
  await reason(page).fill(WHY);
  await press(page, CANCEL);
  const changed = alert(page, "Ce plan a changé entre-temps");
  await expect(changed.getByRole("heading")).toBeFocused();
  await expect(changed).toContainText(/Rien n’a été annulé\s: au moins un acheteur a payé depuis votre lecture\./u);
  await expect(what.locator(".facts > div")).toHaveText([
    /^Acheteurs à rembourser\s*24$/u,
    /^Argent qui revient aux acheteurs\s*72\s000\sF\sCFA$/u,
  ]);
  await expect(reason(page)).toHaveValue(WHY);
  await accessible(page);
  await shoot(page, "S06-annulation-plus-d-acheteurs", ["390", "1280", "320", "390-200"]);

  // Pressed again: the new figures, under a key of their own.
  await mock(context, { decideStudioCampaign: "example=cancelled" });
  await press(page, CANCEL);
  await expect(title(page)).toHaveText("Plan annulé");
  const [first, second] = await sent();
  expect(first?.body).toMatchObject({ seen: { buyers: 0, pieces: 0, back_xof: 0 } });
  expect(second?.body).toEqual({
    ...{ decision: "cancel", reason: WHY },
    seen: { buyers: 24, pieces: 24, back_xof: 72_000 },
  });
  expect(second?.idempotencyKey).not.toBe(first?.idempotencyKey);

  // Cancelled by someone else before the page was read again: said, and focused (T51).
  await mock(context, { getStudioCampaign: "example=web-plan-cancelled-meanwhile", ...stale });
  await page.goto(`${PLAN}/annuler`);
  await reason(page).fill(WHY);
  await press(page, CANCEL);
  await expect(page.getByText("Ce plan est déjà annulé.", { exact: true })).toBeVisible();
  await expect(alert(page, "Votre envoi n’a rien changé.")).toContainText(WHY);
  await expect(page.getByText("Votre envoi n’a rien changé.", { exact: true })).toBeFocused();
  await expect(page.locator("main form")).toHaveCount(0);
  await accessible(page);

  // The same before the page's scripts run: the page that comes back says both, and sends the new figures.
  await page.route(/\/_next\/static\/.*\.js(?:\?.*)?$/u, (route) => route.abort());
  await resetSeen();
  await mock(context, { ...nothing, ...stale });
  await page.goto(`${PLAN}/annuler`);
  await expect(what.locator(".facts")).toHaveCount(0);
  await reason(page).fill(WHY);
  await press(page, CANCEL);
  await expect(changed).toBeVisible();
  await expect(what.locator(".facts > div").first()).toHaveText(/^Acheteurs à rembourser\s*24$/u);
  await expect(reason(page)).toHaveValue(WHY);
  await press(page, CANCEL);
  await expect(changed).toBeVisible();
  expect((await sent()).map(({ body }) => (body?.["seen"] as { buyers: number }).buyers)).toEqual([0, 24]);
});

test("S06: a plan that changed before the act, or while it was typed, and one that takes no act", async ({
  page,
  context,
}) => {
  await signedIn(context, { decideStudioCampaign: "code=409, example=STATE_CONFLICT" });
  await page.goto(`${PLAN}/annuler`);
  await reason(page).fill(WHY);
  await press(page, CANCEL);
  const changed = alert(page, "Ce plan a changé entre-temps");
  await expect(changed.getByRole("heading").first()).toBeFocused();
  await expect(changed).toContainText("Votre envoi n’a rien changé.");
  // The words typed are kept to be used again; what the act would have done is no longer said.
  await expect(changed).toContainText(WHY);
  await expect(part(page, "Ce qui se passe")).toHaveCount(0);
  await expect(page.locator("main form")).toHaveCount(0);
  await expect(toPlan(page)).toHaveAttribute("href", PLAN);
  await accessible(page);
  await shoot(page, "S06-acte-plan-change", ["390", "1280"]);

  // A send with no answer, then another in other words refused because the plan changed: maybe by the first.
  await mock(context, { decideStudioCampaign: "code=502" });
  await page.goto(`${PLAN}/annuler`);
  await reason(page).fill(WHY);
  await press(page, CANCEL);
  await expect(alert(page, "Décision peut-être enregistrée")).toBeVisible();
  await mock(context, { decideStudioCampaign: "code=409, example=STATE_CONFLICT" });
  await reason(page).fill("Un autre motif.");
  await press(page, CANCEL);
  await expect(changed).toContainText("Votre envoi précédent, resté sans réponse, est peut-être celui");
  await expect(changed).not.toContainText("n’a rien changé");

  // Words the service doesn't take are said at the field, until they're changed.
  await mock(context, { decideStudioCampaign: "example=web-plan-reason-refused" });
  await page.goto(`${PLAN}/annuler`);
  await reason(page).fill(WHY);
  await press(page, CANCEL);
  const refused = page.getByText("Le service n’a pas accepté ce texte. Modifiez-le, puis réessayez.", { exact: true });
  await expect(refused).toBeVisible();
  await expect(reason(page)).toBeFocused();
  await reason(page).fill("Un autre motif.");
  await expect(refused).toHaveCount(0);

  for (const [state, act, name, words] of [
    ["stopped", "arreter", STOP, "Mon Bro a déjà arrêté les nouvelles participations."],
    ["running", "reprendre", RESUME, "Mon Bro n’a pas arrêté les participations de ce plan."],
    ["verifying", "arreter", STOP, "Ce plan est fini : plus personne ne peut le rejoindre."],
    ["collecting", "annuler", CANCEL, "Le résultat de ce plan est fixé : plus rien n’y change."],
    ["cancelled", "annuler", CANCEL, "Ce plan est déjà annulé."],
  ] as const) {
    await mock(context, { getStudioCampaign: `example=${state}` });
    await page.goto(`${PLAN}/${act}`);
    await expect(title(page)).toHaveText(name);
    await expect(page.locator("main").getByText(words, { exact: true })).toBeVisible();
    await expect(page.locator("main form")).toHaveCount(0);
    await expect(toPlan(page)).toHaveAttribute("href", PLAN);
  }
  await shoot(page, "S06-acte-impossible", ["390", "1280"]);

  // The plan taken off the page once it's gone, or unread.
  await mock(context, { decideStudioCampaign: "code=404, example=NOT_FOUND" });
  await page.goto(`${PLAN}/annuler`);
  await reason(page).fill(WHY);
  await press(page, CANCEL);
  await expect(alert(page, "Plan introuvable").getByRole("heading")).toBeFocused();
  await expect(page.locator("main")).not.toContainText("Ventilateur");
  await mock(context, { getStudioCampaign: "code=404, example=NOT_FOUND" });
  await page.goto(`${PLAN}/annuler`);
  await expect(title(page)).toHaveText("Plan introuvable");
  await mock(context, { getStudioCampaign: "code=502" });
  await page.goto(`${PLAN}/annuler`);
  await expect(page.getByRole("heading", { name: "Plan indisponible" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", `${PLAN}/annuler`);
});

test("S06: before the page's scripts run, an act recorded is still said, and one that may have been, whether the plan is read next or not (T13, T54)", async ({
  page,
  context,
}) => {
  await page.route(/\/_next\/static\/.*\.js(?:\?.*)?$/u, (route) => route.abort());
  await signedIn(context);
  /** The act pressed on a plan that takes it, the plan then read as `next`. */
  const pressed = async (next: string, answer: string) => {
    await mock(context, {});
    await page.goto(`${PLAN}/annuler`);
    await reason(page).fill(WHY);
    await mock(context, { getStudioCampaign: next, decideStudioCampaign: answer });
    await press(page, CANCEL);
  };
  const earlier = page.getByText("Un envoi précédent est resté sans réponse : il a peut-être été enregistré.", {
    exact: true,
  });
  const kept = page.locator(".kept-text");

  for (const next of ["example=cancelled", "code=502"]) {
    await pressed(next, "example=cancelled");
    await expect(title(page)).toHaveText("Plan annulé");
    await expect(page.getByText("La boutique est prévenue.", { exact: true })).toBeVisible();
    await expect(page.locator("main form")).toHaveCount(0);
  }

  // No answer: the plan read as cancelled, maybe by this very send; not read at all; or as it was, with the form.
  await pressed("example=cancelled", "code=502");
  await expect(page.getByText("Ce plan est déjà annulé.", { exact: true })).toBeVisible();
  await expect(earlier).toBeVisible();
  await expect(kept).toHaveText(WHY);
  await expect(toPlan(page)).toHaveAttribute("href", PLAN);
  await accessible(page);
  await shoot(page, "S06-acte-sans-reponse-plan-annule", ["390", "1280"]);
  await pressed("code=502", "code=502");
  await expect(page.getByRole("heading", { name: "Plan indisponible" })).toBeVisible();
  await expect(earlier).toBeVisible();
  await expect(kept).toHaveText(WHY);
  await pressed("example=running", "code=502");
  await expect(alert(page, "Décision peut-être enregistrée")).toBeVisible();
  await expect(reason(page)).toHaveValue(WHY);

  // Refused, and the plan decided meanwhile: that send changed nothing.
  await pressed("example=collecting", "code=429, example=RATE_LIMITED");
  await expect(page.getByText("Votre envoi n’a rien changé.", { exact: true })).toBeVisible();
  await expect(earlier).toHaveCount(0);
  await expect(kept).toHaveText(WHY);

  // Sent twice by the browser: one command, under the key its form held.
  await resetSeen();
  await pressed("example=running", "code=502");
  await press(page, CANCEL);
  const sends = await sent();
  expect(sends).toHaveLength(2);
  expect(sends[1]?.idempotencyKey).toBe(sends[0]?.idempotencyKey);
});
