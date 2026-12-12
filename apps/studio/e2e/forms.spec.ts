// Every Studio form before the page's scripts run (T13, T14): a slow connection or a script that
// failed leaves the page as Studio's server streamed it, and a form pressed then is sent by the
// browser itself. A form with no step of its own would go as a GET to the page, with its fields (a
// reason, a name, digits) in the address, the history and the logs. Each page here is opened with its
// scripts refused (the streamed content still shows, as React's inline instructions need none of
// them), and each of its forms must post to Studio's server, or be one of the few searches that go in
// the address on purpose (`method="get"`, with nothing private), or have every button that sends it
// disabled until the scripts run. Two presses then show a form's fields going to Studio's server, never
// to the address.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { BASE, mock, plant, resetSeen, seenByApi, studioSession } from "./helpers.ts";

const title = (page: Page) => page.getByRole("heading", { level: 1 });

async function signIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

interface Shown {
  /** A page as one of Studio's operators may open it, with the mock's fixtures it needs. */
  readonly path: string;
  readonly heading: string;
  readonly choices?: Readonly<Record<string, string>>;
  readonly signedOut?: true;
}

const TELESAHEL = { getStudioCatalogEntry: "example=web-entry-telesahel" } as const;

const PAGES: readonly Shown[] = [
  { path: "/connexion", heading: "Connexion à Founder Studio", signedOut: true },
  { path: "/", heading: "Vue d’ensemble" },
  { path: "/geographie", heading: "Localités et zones" },
  {
    path: "/geographie?apercu=deactivate_locality:loc_ouagadougou",
    heading: "Désactiver Ouagadougou",
    choices: { previewGeographyChange: "example=web-close-ouagadougou" },
  },
  { path: "/catalogue", heading: "Propositions de catalogue" },
  { path: "/catalogue/cpr_riz_5kg", heading: "Proposition de produit" },
  { path: "/catalogue/fusion", heading: "Choisir le doublon" },
  {
    path: "/catalogue/fusion?doublon=var_smart_tv_43_doublon&cible=var_smart_tv_43",
    heading: "Choisir la référence à conserver",
    choices: { getVariant: "example=web-tv-pair" },
  },
  { path: "/catalogue/produits", heading: "Catalogue Mon Bro" },
  { path: "/catalogue/produits/var_telesahel_43ts", heading: "Éditer la variante exacte", choices: TELESAHEL },
  { path: "/catalogue/produits/nouvelle-famille", heading: "Créer une famille" },
  {
    path: "/catalogue/produits/nouvelle-variante?famille=prd_smart_tv_43",
    heading: "Ajouter une variante",
    choices: { getStudioCatalogEntry: "example=web-entries-by-id" },
  },
  {
    path: "/catalogue/produits/var_telesahel_43ts/archiver",
    heading: "Archiver une entrée",
    choices: { ...TELESAHEL, previewCatalogArchive: "example=web-archive-telesahel" },
  },
  {
    path: "/catalogue/schemas",
    heading: "Schémas de catégorie",
    choices: { listStudioCategories: "example=web-categories" },
  },
  {
    path: "/catalogue/schemas/nouvelle",
    heading: "Créer une catégorie",
    choices: { listStudioCategories: "example=web-categories" },
  },
  {
    path: "/catalogue/schemas/cat_televiseurs/brouillon",
    heading: "Brouillon du schéma Téléviseurs",
    choices: { getStudioCategory: "example=web-category-televiseurs-draft" },
  },
  { path: "/boutiques", heading: "Vérification des boutiques" },
  {
    path: "/boutiques/ver_maison_awa",
    heading: "Dossier Maison Awa",
    choices: { getStudioVerification: "example=web-awa" },
  },
  {
    path: "/parametres/interrupteurs?commerce=awa",
    heading: "Interrupteurs de fonctionnalités",
    choices: { listFeatureSwitches: "example=web-switches", listStudioMerchants: "example=awa" },
  },
  { path: "/parametres/droits", heading: "Accès de l’équipe" },
  { path: "/litiges", heading: "Assistance acheteurs" },
  {
    path: "/litiges/comptes/acs_ben_1/recuperation",
    heading: "Récupération ou suppression",
    choices: { getStudioAccount: "example=web-account-ben" },
  },
  {
    path: "/litiges/comptes/acs_w2hn_1/suppression",
    heading: "Récupération ou suppression",
    choices: { getStudioAccount: "example=web-account-deletion" },
  },
];

interface Form {
  readonly name: string;
  readonly method: string;
  readonly action: string | null;
  readonly declaredGet: boolean;
  readonly sendable: boolean;
}

/** Each form on the page: where and how the browser would send it, and whether any of its buttons
 * would send it now. */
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
        method: form.method,
        action: form.getAttribute("action"),
        declaredGet: form.getAttribute("method")?.toLowerCase() === "get",
        sendable: senders.some((sender) => !sender.disabled),
      };
    }),
  );
}

test.describe("before the page's scripts run", () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/\/_next\/static\/.*\.js$/u, (route) => route.abort());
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
      const forms = await formsOf(page);
      expect(forms.length).toBeGreaterThan(0);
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

  test("an entry's fields go to Studio's server with the press, never to the address (F18; T13)", async ({
    page,
    context,
  }) => {
    await signIn(context, TELESAHEL);
    const entry = "/catalogue/produits/var_telesahel_43ts";
    await page.goto(entry);
    await expect(title(page)).toHaveText("Éditer la variante exacte");
    await page
      .getByRole("region", { name: /^Champs de/u })
      .getByRole("textbox", { name: "Alias" })
      .fill("télé télésahel 43, tv télésahel 43");
    const pressed = page.waitForResponse((r) => r.request().method() === "POST" && r.url() === `${BASE}${entry}`);
    // Telling a changed form from a clean one takes the scripts: before them, the editor offers the
    // checks of the draft as saved.
    await page.getByRole("button", { name: "Vérifier avant publication" }).click();
    await pressed;
    await page.waitForLoadState();
    expect(page.url()).toBe(`${BASE}${entry}`);
    await expect(title(page)).toHaveText("Aperçu mobile avant publication");
  });

  test("a new category's name goes to Studio's server, never to the address (cat §3.1; T13)", async ({
    page,
    context,
  }) => {
    await signIn(context, {
      listStudioCategories: "example=web-categories",
      createStudioCategory: "example=web-category-created",
    });
    await page.goto("/catalogue/schemas/nouvelle");
    await expect(title(page)).toHaveText("Créer une catégorie");
    await page.getByRole("textbox", { name: "Nom" }).fill("Réfrigérateurs");
    const pressed = page.waitForResponse((r) => r.request().method() === "POST");
    await page.getByRole("button", { name: "Créer la catégorie" }).click();
    await pressed;
    await page.waitForLoadState();
    // Studio's server sends the operator on to the category created; the name stays out of the address.
    expect(page.url()).toBe(`${BASE}/catalogue/schemas/cat_refrigerateurs?cree=1`);
    const created = (await seenByApi()).filter((r) => r.method === "POST" && r.path === "/v1/studio/categories");
    expect(created).toHaveLength(1);
    expect(created[0]?.body).toMatchObject({ name: "Réfrigérateurs" });
  });
});
