// Every Studio form before the page's scripts run (T13, T14): a slow connection or a script that
// failed leaves the page as Studio's server streamed it, and a form pressed then is sent by the
// browser itself. A form with no step of its own would go as a GET to the page, with its fields (a
// reason, a name, digits) in the address, the history and the logs. Each page here is opened with its
// scripts refused (the streamed content still shows, as React's inline instructions need none of
// them), and each of its forms must post to Studio's server, or be one of the few searches that go in
// the address on purpose (`method="get"`, with nothing private), or have every button that sends it
// disabled until the scripts run. Two presses then show a form's fields going to Studio's server, never
// to the address, and a creation sent twice carrying one key (T54).
import { expect, test, type BrowserContext, type Page, type Response } from "@playwright/test";

import { BASE, mock, plant, resetSeen, seenByApi, studioSession } from "./helpers.ts";
import { PAGES } from "./pages.ts";

const title = (page: Page) => page.getByRole("heading", { level: 1 });

async function signIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

interface Form {
  readonly name: string;
  /** The frame's own: "Se déconnecter", in the header and in the drawer of every signed-in page
   * (app/(studio)/layout.tsx), checked below with the page's forms. */
  readonly frame: boolean;
  readonly method: string;
  readonly action: string | null;
  readonly declaredGet: boolean;
  readonly sendable: boolean;
}

/** Each form on the page: where and how the browser would send it, and whether a press or Enter
 * would send it now (a form with no button to send it still goes with Enter in its one field). */
async function formsOf(page: Page): Promise<Form[]> {
  return page.locator("form").evaluateAll((forms) =>
    forms.map((element) => {
      const form = element as HTMLFormElement;
      const senders = [...form.elements].filter(
        (field): field is HTMLButtonElement | HTMLInputElement =>
          (field instanceof HTMLButtonElement || field instanceof HTMLInputElement) &&
          (field.type === "submit" || field.type === "image"),
      );
      return {
        name: form.className || form.getAttribute("aria-labelledby") || form.outerHTML.slice(0, 80),
        frame: form.closest(".studio") !== null && form.closest("main") === null,
        method: form.method,
        action: form.getAttribute("action"),
        // A search declares GET, or is next/form's (`role="search"`), which may not declare a method.
        declaredGet:
          form.getAttribute("method")?.toLowerCase() === "get" ||
          (form.method === "get" && form.getAttribute("role") === "search"),
        sendable: senders.length === 0 || senders.some((sender) => !sender.disabled),
      };
    }),
  );
}

/** The page's scripts refused since the test began: none ran, so nothing hydrated. */
let refused = 0;

/** A press the browser itself sent: a navigation, not a fetch by the page's scripts. */
const pressedTo = (pathname: string) => (r: Response) =>
  r.request().method() === "POST" && r.request().isNavigationRequest() && new URL(r.url()).pathname === pathname;

/** From now on the browser sends each press on the page twice, as a second press or a resent form would. */
const twice = (page: Page, pathname: string) =>
  page.route(
    (url) => url.pathname === pathname,
    async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      await route.fetch({ maxRedirects: 0 });
      return route.fulfill({ response: await route.fetch({ maxRedirects: 0 }) });
    },
  );

test.describe("before the page's scripts run", () => {
  test.beforeEach(async ({ page }) => {
    refused = 0;
    await page.route(/\/_next\/static\/.*\.js(?:\?.*)?$/u, (route) => {
      refused += 1;
      return route.abort();
    });
  });

  for (const shown of PAGES) {
    test(`${shown.path}: each form posts to Studio's server, searches on purpose, or waits for the scripts`, async ({
      page,
      context,
    }) => {
      if (shown.signedOut === true) await mock(context, shown.choices ?? {});
      else await signIn(context, shown.choices);
      await page.goto(shown.path);
      await expect(title(page)).toHaveText(shown.heading);
      expect(refused).toBeGreaterThan(0);
      const forms = await formsOf(page);
      expect(forms.filter((form) => !form.frame).map((form) => form.name)).toHaveLength(shown.forms);
      expect(forms.filter((form) => form.frame)).toHaveLength(shown.signedOut === true ? 0 : 2);
      for (const form of forms) {
        if (!form.sendable) continue;
        if (form.declaredGet) {
          // A search that goes in the address on purpose names where it goes.
          expect(form.action, form.name).toMatch(/^\/[a-z]/u);
          continue;
        }
        expect(form.method, form.name).toBe("post");
        expect(form.action ?? "", form.name).not.toMatch(/^javascript:/iu);
      }
    });
  }

  test("a category's creation goes to Studio's server with the page's own key, so the same press sent twice makes one category (T13, T54)", async ({
    page,
    context,
  }) => {
    await signIn(context, { listStudioCategories: "example=web-categories" });
    const here = "/catalogue/schemas/nouvelle";
    await page.goto(here);
    await expect(title(page)).toHaveText("Créer une catégorie");
    expect(refused).toBeGreaterThan(0);
    await page.getByRole("textbox", { name: "Nom", exact: true }).fill("Réfrigérateurs");
    await twice(page, here);
    const pressed = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Créer la catégorie" }).click();
    await pressed;
    await expect(page).toHaveURL(/\/catalogue\/schemas\/cat_[a-z_]+(?:\?.*)?$/u);
    const posts = (await seenByApi()).filter((r) => r.method === "POST" && r.path === "/v1/studio/categories");
    expect(posts).toHaveLength(2);
    expect(posts[0]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/u);
    expect(posts[1]?.idempotencyKey).toBe(posts[0]?.idempotencyKey);
    expect(posts[1]?.body).toEqual(posts[0]?.body);
    expect(posts[0]?.body).toMatchObject({ name: "Réfrigérateurs" });
  });

  test("a case's internal note goes to Studio's server with the case's version, never to the address (spec §19; T13, T54)", async ({
    page,
    context,
  }) => {
    await signIn(context, {
      getStudioSupportCase: "example=web-case-held",
      updateStudioSupportCase: "example=web-case-noted",
    });
    const here = "/assistance/dossiers/cas_debby_a";
    await page.goto(here);
    await expect(title(page)).toHaveText("Problème au retrait");
    expect(refused).toBeGreaterThan(0);
    const note = "Rappeler la boutique à 14 h pour la photo du rayon.";
    // The browser itself opens an action's line.
    const line = page.locator("summary").filter({ hasText: "Ajouter une note interne" });
    await line.click();
    const field = page.getByRole("textbox", { name: "Note interne · Jamais lue par l’acheteur" });
    await field.fill(note);
    const pressed = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Enregistrer la note interne" }).click();
    const answer = await pressed;
    expect(answer.request().postData() ?? "").toContain("Rappeler la boutique");
    await expect(page).toHaveURL(`${BASE}${here}`);
    await expect(page.getByRole("heading", { name: "Note interne enregistrée" })).toBeVisible();
    // The note sent starts empty again, so a second press never sends it twice.
    await line.click();
    await expect(field).toHaveValue("");
    const posts = (await seenByApi()).filter(
      (r) => r.method === "POST" && r.path === "/v1/studio/support-cases/cas_debby_a/actions",
    );
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ ifMatch: '"5"', body: { action: "note", text: note } });
    expect(posts[0]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/u);
  });

  test("a case's decision is checked by Studio's server first, then sent once confirmed (spec §14, §19; T13, T54)", async ({
    page,
    context,
  }) => {
    await signIn(context, {
      getStudioSupportCase: "example=in_review",
      resolveStudioSupportCase: "example=web-case-decided",
    });
    const here = "/assistance/dossiers/cas_debby_a";
    await page.goto(here);
    expect(refused).toBeGreaterThan(0);
    await page.locator("summary").filter({ hasText: "Résoudre le dossier" }).click();
    await page.getByRole("radio", { name: /^Annuler la réservation/u }).check();
    await page.getByRole("textbox", { name: "Ce que lira l’acheteur" }).fill("Ta réservation est annulée.");
    await page.getByRole("textbox", { name: "Motif interne" }).fill("Photo concordante.");
    const checked = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Vérifier la décision" }).click();
    await checked;
    // The decision's line is open on its check; nothing is decided yet, and "Modifier" gives the words back.
    await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeVisible();
    await page.getByRole("button", { name: "Modifier" }).click();
    await expect(page.getByRole("textbox", { name: "Motif interne" })).toHaveValue("Photo concordante.");
    await page.getByRole("button", { name: "Vérifier la décision" }).click();
    expect((await seenByApi()).filter((r) => r.method === "POST")).toEqual([]);
    await page.getByRole("button", { name: "Confirmer et annuler la réservation" }).click();
    await expect(page.getByRole("heading", { name: "Dossier résolu" })).toBeVisible();
    await expect(page).toHaveURL(`${BASE}${here}`);
    const posts = (await seenByApi()).filter((r) => r.method === "POST");
    expect(posts.map((r) => [r.path, r.body])).toEqual([
      [
        "/v1/studio/support-cases/cas_debby_a/resolution",
        {
          action: "resolve",
          outcome: "reservation_cancelled",
          message: "Ta réservation est annulée.",
          reason: "Photo concordante.",
        },
      ],
    ]);
  });

  test("a reported review's decision goes to Studio's server with its key, never to the address (spec §20; T13, T54)", async ({
    page,
    context,
  }) => {
    await signIn(context, {
      getStudioReviewReport: "example=open",
      decideStudioReviewReport: "example=kept",
    });
    const here = "/assistance/signalements/avis/rpt_rev_awa_b";
    await page.goto(here);
    await expect(title(page)).toHaveText("Examiner un avis signalé");
    expect(refused).toBeGreaterThan(0);
    const reason = "L’avis décrit une expérience d’achat sans contenu interdit.";
    await page.getByRole("radio", { name: /Conserver l’avis/u }).check();
    await page.getByRole("textbox", { name: "Motif" }).fill(reason);
    // Checked first, by the server too: nothing is decided until it's confirmed.
    const checked = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Vérifier la décision" }).click();
    await checked;
    await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeVisible();
    expect((await seenByApi()).filter((r) => r.method === "POST")).toEqual([]);
    // The page is read again with each press; once confirmed, it's decided.
    await mock(context, { getStudioReviewReport: "example=kept", decideStudioReviewReport: "example=kept" });
    const pressed = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Confirmer et conserver l’avis" }).click();
    const answer = await pressed;
    expect(answer.request().postData() ?? "").toContain("sans contenu interdit");
    await expect(page).toHaveURL(`${BASE}${here}`);
    await expect(page.getByRole("heading", { name: "Décision enregistrée" })).toBeVisible();
    // Read again: the decision in place of the form, so a second press can't send it twice.
    await expect(page.getByRole("button", { name: /Vérifier|Confirmer/u })).toHaveCount(0);
    const posts = (await seenByApi()).filter(
      (r) => r.method === "POST" && r.path === "/v1/studio/review-reports/rpt_rev_awa_b/decision",
    );
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ ifMatch: null, body: { outcome: "kept", reason } });
    expect(posts[0]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/u);
  });

  test("a reported message's decision goes to Studio's server with its key, never to the address (spec §19; T13, T54)", async ({
    page,
    context,
  }) => {
    await signIn(context, {
      getStudioMessageReport: "example=open",
      decideStudioMessageReport: "example=hidden",
    });
    const here = "/assistance/signalements/messages/rpt_msg_awa_r";
    await page.goto(here);
    await expect(title(page)).toHaveText("Examiner un message signalé");
    expect(refused).toBeGreaterThan(0);
    const reason = "Propos injurieux envers la boutique.";
    await page.getByRole("radio", { name: /Masquer le message/u }).check();
    await page.getByRole("textbox", { name: "Motif" }).fill(reason);
    // Checked first, by the server too: nothing is decided until it's confirmed.
    const checked = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Vérifier la décision" }).click();
    await checked;
    await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeVisible();
    expect((await seenByApi()).filter((r) => r.method === "POST")).toEqual([]);
    // The page is read again with each press; once confirmed, it's decided.
    await mock(context, { getStudioMessageReport: "example=hidden", decideStudioMessageReport: "example=hidden" });
    const pressed = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Confirmer et masquer le message" }).click();
    const answer = await pressed;
    expect(answer.request().postData() ?? "").toContain("Propos injurieux");
    await expect(page).toHaveURL(`${BASE}${here}`);
    await expect(page.getByRole("heading", { name: "Décision enregistrée" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Vérifier|Confirmer/u })).toHaveCount(0);
    const posts = (await seenByApi()).filter(
      (r) => r.method === "POST" && r.path === "/v1/studio/message-reports/rpt_msg_awa_r/decision",
    );
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ ifMatch: null, body: { outcome: "hidden", reason } });
    expect(posts[0]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/u);
  });

  test("the decision on a shop's reported details goes to Studio's server with its key, never to the address (ADR-092; T13, T54)", async ({
    page,
    context,
  }) => {
    await signIn(context, {
      getStudioDetailsReport: "example=open",
      decideStudioDetailsReport: "example=hidden",
    });
    const here = "/assistance/signalements/details/rpt_details_wend_riz";
    await page.goto(here);
    await expect(title(page)).toHaveText("Examiner des détails signalés");
    expect(refused).toBeGreaterThan(0);
    // The recording's address is asked for by the page's scripts alone.
    await expect(page.getByRole("button", { name: /^Écouter l’enregistrement/u })).toBeDisabled();
    const reason = "Numéro de téléphone donné dans l’enregistrement.";
    await page.getByRole("radio", { name: /Masquer ces détails/u }).check();
    await page.getByRole("textbox", { name: "Motif" }).fill(reason);
    const checked = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Vérifier la décision" }).click();
    await checked;
    await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeVisible();
    expect((await seenByApi()).filter((r) => r.method === "POST")).toEqual([]);
    await mock(context, { getStudioDetailsReport: "example=hidden", decideStudioDetailsReport: "example=hidden" });
    const pressed = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Confirmer et masquer ces détails" }).click();
    await pressed;
    await expect(page).toHaveURL(`${BASE}${here}`);
    await expect(page.getByRole("heading", { name: "Décision enregistrée" })).toBeVisible();
    const posts = (await seenByApi()).filter(
      (r) => r.method === "POST" && r.path === "/v1/studio/details-reports/rpt_details_wend_riz/decision",
    );
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ ifMatch: null, body: { outcome: "hidden", reason } });
    expect(posts[0]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/u);
  });

  test("the decision on a reported Plan d'achat goes to Studio's server with its key and what its page read, never to the address (ADR-116; T13, T54)", async ({
    page,
    context,
  }) => {
    await signIn(context, {
      getStudioBuyingPlan: "example=reported",
      decideStudioBuyingPlan: "example=removed",
    });
    const here = "/assistance/signalements/plans-achat/pa_2Kd9Hs6Vx3";
    await page.goto(here);
    await expect(title(page)).toHaveText("Examiner un plan signalé");
    expect(refused).toBeGreaterThan(0);
    const reason = "Le plan demande un produit qui n’est pas celui de la fiche.";
    await page.getByRole("radio", { name: /^Retirer le plan/u }).check();
    await page.getByRole("textbox", { name: "Motif" }).fill(reason);
    const checked = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Vérifier la décision" }).click();
    await checked;
    await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeVisible();
    expect((await seenByApi()).filter((r) => r.method === "POST")).toEqual([]);
    // A report came since: the decision names what the page read, its version and its report, and isn't taken.
    await mock(context, {
      getStudioBuyingPlan: "example=reported",
      decideStudioBuyingPlan: "example=web-wanted-moved",
    });
    const pressed = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Confirmer et retirer le plan" }).click();
    await pressed;
    await expect(page).toHaveURL(`${BASE}${here}`);
    await expect(page.getByRole("heading", { name: "Le plan a changé" })).toBeVisible();
    const posts = (await seenByApi()).filter(
      (r) => r.method === "POST" && r.path === "/v1/studio/buying-plans/pa_2Kd9Hs6Vx3/decisions",
    );
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({
      ifMatch: '"2"',
      body: { outcome: "removed", report_ids: ["bpx_mock_1"], reason },
    });
    expect(posts[0]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/u);
  });

  test("a price's check goes to Studio's server with the key its page holds, never to the address (spec §35; T13, T54)", async ({
    page,
    context,
  }) => {
    await signIn(context, {
      getStudioPriceCheck: "example=web-check",
      recordStudioPriceCheck: "example=web-check-recorded",
    });
    const here = "/assistance/marche/prix-du-jour/chk_wend_riz_25kg";
    await page.goto(here);
    await expect(title(page)).toHaveText("Riz parfumé Marque du Marché · sac de 25 kg");
    expect(refused).toBeGreaterThan(0);
    await page.getByRole("radio", { name: /^Prix différent/u }).check();
    await page.getByRole("textbox", { name: "Note (optionnelle)" }).fill("14 800 F demandés à la caisse.");
    // Checked first, by the server too: nothing is recorded until it's confirmed.
    const checked = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Vérifier avant d’enregistrer" }).click();
    await checked;
    await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeVisible();
    await expect(page.getByText("Elles gardent leur prix.")).toBeVisible();
    // The page's own key, there before its button is pressed: pressed twice, it sends one result.
    const held = await page.content();
    expect((await seenByApi()).filter((r) => r.method === "POST")).toEqual([]);
    // The page is read again with each press; once confirmed, its result is there.
    await mock(context, {
      getStudioPriceCheck: "example=web-check-withdrawn",
      recordStudioPriceCheck: "example=web-check-recorded",
    });
    const pressed = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Confirmer et retirer le prix" }).click();
    expect((await pressed).request().postData() ?? "").toContain("14 800 F");
    await expect(page).toHaveURL(`${BASE}${here}`);
    await expect(page.getByRole("heading", { name: "Résultat enregistré" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Vérifier|Confirmer/u })).toHaveCount(0);
    const posts = (await seenByApi()).filter((r) => r.method === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({
      path: "/v1/studio/price-checks/chk_wend_riz_25kg/result",
      ifMatch: null,
      body: { outcome: "different_amount", note: "14 800 F demandés à la caisse." },
    });
    expect(posts[0]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/u);
    expect(held).toContain(posts[0]?.idempotencyKey);
  });

  test("a price's check with no answer, found recorded when the page is read again, isn't asked for again (spec §35; T54)", async ({
    page,
    context,
  }) => {
    await signIn(context, { getStudioPriceCheck: "example=web-check", recordStudioPriceCheck: "code=502" });
    const here = "/assistance/marche/prix-du-jour/chk_wend_riz_25kg";
    await page.goto(here);
    await page.getByRole("radio", { name: /^Prix différent/u }).check();
    await page.getByRole("textbox", { name: "Note (optionnelle)" }).fill("Rayon vide.");
    const checked = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Vérifier avant d’enregistrer" }).click();
    await checked;
    await mock(context, { getStudioPriceCheck: "example=web-check-withdrawn", recordStudioPriceCheck: "code=502" });
    const pressed = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Confirmer et retirer le prix" }).click();
    await pressed;
    await expect(page.getByRole("heading", { name: "Résultat peut-être enregistré" })).toBeVisible();
    await expect(page.getByText(/ce contrôle a maintenant son résultat/u)).toBeVisible();
    await expect(page.getByText(/sans rien modifier/u)).toHaveCount(0);
    await expect(page.getByRole("alert").filter({ hasText: "Votre note, non enregistrée" })).toContainText(
      "Rayon vide.",
    );
    await expect(page.getByRole("button", { name: /Vérifier|Confirmer/u })).toHaveCount(0);
  });

  test("a new category's name goes to Studio's server, never to the address (cat §3.1; T13)", async ({
    page,
    context,
  }) => {
    await signIn(context, {
      listStudioCategories: "example=web-categories",
      createStudioCategory: "example=web-category-created",
    });
    const here = "/catalogue/schemas/nouvelle";
    await page.goto(here);
    await expect(title(page)).toHaveText("Créer une catégorie");
    expect(refused).toBeGreaterThan(0);
    await page.getByRole("textbox", { name: "Nom", exact: true }).fill("Réfrigérateurs");
    const pressed = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Créer la catégorie" }).click();
    const answer = await pressed;
    expect(answer.request().postData() ?? "").toContain("Réfrigérateurs");
    // Studio's server sends the operator on to the category created; the name stays out of the address.
    await expect(page).toHaveURL(`${BASE}/catalogue/schemas/cat_refrigerateurs?cree=1`);
    const created = (await seenByApi()).filter((r) => r.method === "POST" && r.path === "/v1/studio/categories");
    expect(created).toHaveLength(1);
    expect(created[0]?.body).toMatchObject({ name: "Réfrigérateurs" });
  });

  test("a shop type's change goes to Studio's server, and the page it answers with keeps what was typed (cat §3.1)", async ({
    page,
    context,
  }) => {
    await signIn(context, {
      listStudioShopTypes: "example=web-shop-types",
      listStudioCategories: "example=web-categories",
      updateShopType: "example=web-shop-type-name-taken",
    });
    const here = "/catalogue/types/sht_electronique_tv/modifier";
    await page.goto(here);
    await expect(title(page)).toHaveText("Modifier Électronique et télévision");
    expect(refused).toBeGreaterThan(0);
    const name = page.getByRole("textbox", { name: "Nom du type" });
    await name.fill("Alimentation générale");
    await page.getByRole("checkbox", { name: "Smart TV 43 pouces", exact: true }).uncheck();
    await page.getByRole("textbox", { name: "Motif" }).fill("Renommer le type.");
    const pressed = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
    await pressed;
    await expect(page.getByText("Un autre type porte déjà ce nom.")).toBeVisible();
    await expect(name).toHaveValue("Alimentation générale");
    await expect(page.getByRole("checkbox", { name: "Smart TV 43 pouces", exact: true })).not.toBeChecked();
    await expect(page.getByRole("textbox", { name: "Motif" })).toHaveValue("Renommer le type.");
    const patches = (await seenByApi()).filter((r) => r.method === "PATCH");
    expect(patches.map((r) => [r.path, r.ifMatch, r.body])).toEqual([
      [
        "/v1/studio/shop-types/sht_electronique_tv",
        '"2"',
        { name: "Alimentation générale", family_ids: [], reason: "Renommer le type." },
      ],
    ]);
  });

  test("a shop type changed meanwhile, pressed before the scripts run, is said, with what was typed laid over it (T54)", async ({
    page,
    context,
  }) => {
    const choices = {
      listStudioShopTypes: "example=web-shop-types",
      listStudioCategories: "example=web-categories",
      listStudioCatalog: "example=web-family-search",
    };
    await signIn(context, choices);
    const here = "/catalogue/types/sht_electronique_tv/modifier";
    await page.goto(`${here}?famille=smart+tv`);
    await expect(title(page)).toHaveText("Modifier Électronique et télévision");
    expect(refused).toBeGreaterThan(0);
    await page.getByRole("checkbox", { name: "Smart TV 32 pouces", exact: true }).check();
    await page.getByRole("textbox", { name: "Motif" }).fill("Ajouter les 32 pouces.");
    // Another operator renames the type meanwhile: the page answering the press reads it at version 3.
    await mock(context, { ...choices, listStudioShopTypes: "example=web-shop-types-renamed" });
    const pressed = page.waitForResponse(pressedTo(here));
    await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
    await pressed;
    await expect(page.getByRole("heading", { name: "Type modifié entre-temps" })).toBeVisible();
    await expect(title(page)).toHaveText("Modifier Télévision");
    await expect(page.getByRole("textbox", { name: "Nom du type" })).toHaveValue("Télévision");
    await expect(page.getByRole("checkbox", { name: "Smart TV 32 pouces", exact: true })).toBeChecked();
    await expect(page.getByRole("textbox", { name: "Motif" })).toHaveValue("Ajouter les 32 pouces.");
    expect((await seenByApi()).filter((r) => r.method === "PATCH")).toEqual([]);
  });

  test("a category whose name is taken, renamed and pressed twice before the scripts run, is one category (T54)", async ({
    page,
    context,
  }) => {
    const choices = { listStudioCategories: "example=web-categories" };
    await signIn(context, { ...choices, createStudioCategory: "example=web-category-name-taken" });
    const here = "/catalogue/schemas/nouvelle";
    await page.goto(here);
    expect(refused).toBeGreaterThan(0);
    const name = page.getByRole("textbox", { name: "Nom", exact: true });
    const create = page.locator("main").getByRole("button", { name: "Créer la catégorie" });
    await name.fill("Téléviseurs");
    const taken = page.waitForResponse(pressedTo(here));
    await create.click();
    await taken;
    await expect(page.getByText("Une catégorie porte déjà ce nom à cet endroit.")).toBeVisible();
    await expect(name).toHaveValue("Téléviseurs");
    await twice(page, here);
    await name.fill("Projecteurs");
    const pressed = page.waitForResponse(pressedTo(here));
    await create.click();
    await pressed;
    const posts = (await seenByApi()).filter((r) => r.method === "POST" && r.path === "/v1/studio/categories");
    expect(posts).toHaveLength(3);
    expect(posts[1]?.idempotencyKey).not.toBe(posts[0]?.idempotencyKey);
    expect(posts[2]?.idempotencyKey).toBe(posts[1]?.idempotencyKey);
    expect(posts[2]?.body).toEqual(posts[1]?.body);
  });

  // A form whose page has made no key yet holds one (app/(studio)/press-key.tsx): the decisions checked
  // before they're sent, then the others sent at once.
  const open = async (page: Page, line: string | RegExp) => {
    await page.locator("summary").filter({ hasText: line }).click();
    return page.locator("details[open]");
  };
  for (const sending of [
    {
      path: "/boutiques/mer_maison_awa",
      fill: async (page: Page) => {
        const form = await open(page, /^Refuser$/u);
        await form.getByRole("textbox", { name: "Motif lu par la boutique" }).fill("Pièce illisible.");
      },
      confirm: "Confirmer et refuser",
      to: "/decisions",
    },
    {
      path: "/boutiques/adresses/br_awa_dassasgho",
      fill: async (page: Page) => {
        const form = await open(page, /^Refuser$/u);
        await form.getByRole("textbox", { name: "Motif lu par la boutique" }).fill("Bail illisible.");
      },
      confirm: "Confirmer et refuser",
      to: "/decisions",
    },
    {
      path: "/catalogue/cpr_telesahel_43ts",
      fill: async (page: Page) => {
        const form = await open(page, "Refuser la proposition");
        await form.getByRole("textbox", { name: "Motif lu par la boutique" }).fill("Pièce illisible.");
      },
      confirm: "Confirmer et refuser",
      to: "/reviews",
    },
    {
      path: "/assistance/dossiers/cas_debby_a",
      fill: async (page: Page) => {
        const form = await open(page, "Résoudre le dossier");
        await form.getByRole("radio", { name: /^Annuler la réservation/u }).check();
        await form.getByRole("textbox", { name: "Ce que lira l’acheteur" }).fill("Ta réservation est annulée.");
        await form.getByRole("textbox", { name: "Motif interne" }).fill("Autre modèle en rayon.");
      },
      confirm: "Confirmer et annuler la réservation",
      to: "/resolution",
    },
    {
      path: "/assistance/dossiers/cas_ben_ventilateur/decider",
      fill: async (page: Page) => {
        await page.getByRole("radio", { name: /^Remis comme convenu/u }).check();
        await page.getByRole("textbox", { name: "Ce que lira l’acheteur" }).fill("L’article était conforme.");
        await page.getByRole("textbox", { name: "Ce que lira la boutique" }).fill("La vente est maintenue.");
        await page.getByRole("textbox", { name: "Motif interne" }).fill("Essayé au comptoir.");
      },
      confirm: "Confirmer\u00a0: remis comme convenu",
      to: "/decision",
    },
    {
      path: "/assistance/signalements/avis/rpt_rev_awa_b",
      fill: async (page: Page) => {
        await page.getByRole("radio", { name: /^Masquer l’avis/u }).check();
        await page.getByRole("textbox", { name: "Motif" }).fill("L’avis contient un numéro.");
      },
      confirm: "Confirmer et masquer l’avis",
      to: "/decision",
    },
    {
      path: "/boutiques/mer_maison_awa",
      fill: async (page: Page) => {
        const form = await open(page, "Demander des informations");
        await form.getByRole("checkbox", { name: "Photo de la façade" }).check();
        await form.getByRole("textbox", { name: /^Message/u }).fill("Envoyez une photo plus nette.");
      },
      send: "Envoyer la demande",
      to: "/decisions",
    },
    {
      path: "/boutiques/mer_maison_awa",
      heading: "Maison Awa",
      choices: { getStudioShop: "example=web-shop-awa-restricted", getStudioVerification: "example=web-awa-named" },
      fill: async (page: Page) => {
        const form = await open(page, "Corriger le nom du propriétaire");
        await form.getByRole("textbox", { name: "Nom du propriétaire" }).fill("Awa Exemple");
        await form.getByRole("textbox", { name: "Note interne" }).fill("Une lettre manquait.");
      },
      check: "Vérifier le nom",
      confirm: "Confirmer et enregistrer",
      to: "/owner-name",
    },
    {
      path: "/catalogue/cpr_telesahel_43ts",
      fill: async (page: Page) => {
        const form = await open(page, "Demander des informations");
        await form.getByRole("textbox", { name: /^Message/u }).fill("Précisez la référence.");
      },
      send: "Envoyer la demande",
      to: "/reviews",
    },
    {
      path: "/assistance/dossiers/cas_debby_a",
      fill: async (page: Page) => {
        const form = await open(page, "Ajouter une note interne");
        await form.getByRole("textbox", { name: /^Note interne/u }).fill("Rappeler la boutique.");
      },
      send: "Enregistrer la note interne",
      to: "/actions",
    },
    {
      path: "/assistance/dossiers/cas_ben_ventilateur",
      fill: async (page: Page) => {
        const form = await open(page, "Écrire à la boutique");
        await form.getByRole("textbox", { name: /^Message/u }).fill("Avez-vous vérifié l’article ?");
      },
      send: "Envoyer à la boutique",
      to: "/shop-messages",
    },
    {
      path: "/assistance/dossiers/cas_ben_ventilateur",
      fill: async (page: Page) => {
        const form = await open(page, "Donner une date à l’acheteur");
        await form.getByRole("radio", { name: /^Demain/u }).check();
      },
      send: "Donner cette date",
      to: "/next-news",
    },
    { path: "/assistance/dossiers/cas_ben_recovery", fill: null, send: "Prendre en charge", to: "/actions" },
    {
      path: "/finances/differences/dif_ventilateur/corriger",
      fill: async (page: Page) => {
        await page.getByRole("radio", { name: /^Frais gardés par le partenaire/u }).check();
        await page.getByRole("textbox", { name: "Motif" }).fill("Frais écrits par le partenaire.");
      },
      send: "Proposer la correction",
      to: "/corrections",
    },
    {
      path: "/finances/differences/dif_ventilateur/corriger",
      heading: "Correction à approuver",
      choices: { getStudioDifference: "example=to_decide" },
      fill: async (page: Page) => {
        await page.getByRole("textbox", { name: "Votre motif" }).fill("Vu avec le relevé.");
      },
      send: "Approuver la correction",
      to: "/decision",
    },
    {
      path: "/finances/differences/dif_sans_demande/rendre",
      fill: async (page: Page) => {
        await page.getByRole("textbox", { name: "Motif" }).fill("Reçu sans demande.");
      },
      send: "Rendre 4\u202f000\u00a0F\u00a0CFA",
      to: "/returns",
    },
    {
      path: "/assistance/dossiers/cas_recovery_polo/corriger",
      fill: async (page: Page) => {
        await page.getByRole("radio", { name: /^À la charge de la boutique/u }).check();
        await page.getByRole("textbox", { name: "Ce que lira la boutique" }).fill("Cette somme est à votre charge.");
        await page.getByRole("textbox", { name: "Motif" }).fill("Polo remis.");
      },
      send: "Proposer la correction",
      to: "/corrections",
    },
    {
      path: "/assistance/comptes/acs_ben_1/recuperation",
      fill: async (page: Page) => {
        const form = await open(page, "Révoquer les anciennes sessions");
        await form.getByRole("textbox", { name: "Motif" }).fill("Numéro perdu.");
      },
      send: "Révoquer les sessions",
      to: "/session-revocations",
    },
    {
      path: "/catalogue/produits/var_telesahel_43ts/photo/retirer?photo=img_telesahel_43ts",
      fill: async (page: Page) => {
        await page.getByRole("textbox", { name: "Motif" }).fill("Droits retirés.");
        await page.getByRole("checkbox", { name: "Je confirme le retrait de cette photo." }).check();
      },
      send: "Retirer la photo",
      to: "/revocations",
    },
    {
      path: "/catalogue/vocabulaire/voc_ventilo",
      fill: async (page: Page) => {
        const form = await open(page, "Retirer ce mot");
        await form.getByRole("textbox", { name: "Motif" }).fill("Trop vague.");
      },
      send: "Retirer ce mot",
      to: "/retirement",
    },
    {
      path: "/reglages/ia/indexation/idx_telesahel_43ts_2",
      fill: async (page: Page) => {
        const form = await open(page, "Relancer");
        await form.getByRole("textbox", { name: "Motif" }).fill("Service revenu.");
      },
      send: "Relancer",
      to: "/retry",
    },
  ]) {
    const send = "send" in sending ? sending.send : sending.confirm;
    test(`${sending.path}: « ${send} » pressed twice before the scripts run goes under one key (T54)`, async ({
      page,
      context,
    }) => {
      const shown = "heading" in sending ? sending : PAGES.find((one) => one.path === sending.path);
      await signIn(context, shown?.choices);
      await page.goto(sending.path);
      await expect(title(page)).toHaveText(shown?.heading ?? "");
      expect(refused).toBeGreaterThan(0);
      const here = new URL(page.url()).pathname;
      await sending.fill?.(page);
      if ("confirm" in sending) {
        const checked = page.waitForResponse(pressedTo(here));
        const check = "check" in sending ? sending.check : "Vérifier la décision";
        await page.locator("form:visible").getByRole("button", { name: check }).click();
        await checked;
        await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeVisible();
      }
      await twice(page, here);
      const pressed = page.waitForResponse(pressedTo(here));
      await page.getByRole("button", { name: send, exact: true }).click();
      await pressed;
      const posts = (await seenByApi()).filter((r) => r.method === "POST" && r.path.endsWith(sending.to));
      expect(posts).toHaveLength(2);
      expect(posts[0]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/u);
      expect(posts[1]?.idempotencyKey).toBe(posts[0]?.idempotencyKey);
      expect(posts[1]?.body).toEqual(posts[0]?.body);
    });
  }
});
