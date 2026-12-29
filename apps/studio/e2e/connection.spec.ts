// A connection cut between the browser and Studio while a form is sent (docs/mon-bro-studio-redesign-spec-v1.md
// §15, "Unknown result"; T54): the page stays as it was, with everything typed; one panel says what
// happened and "Renvoyer" sends the very same thing. What had arrived the first time isn't done twice:
// a command goes again under its key, and a change without one reads its record first. A Studio deployed
// again meanwhile says so, since the page's send means nothing to it any more. And a page that can't be
// shown says it in French, with a way on.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  BASE,
  cut,
  dropAnswers,
  mock,
  opened,
  plant,
  resetSeen,
  scripted,
  seenByApi,
  shoot,
  studioSession,
} from "./helpers.ts";

const NBSP = "\u00A0";
const WORDS = "/catalogue/vocabulaire";
const CATEGORIES = { listStudioCategories: "example=web-vocabulary-categories" } as const;

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const text = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const category = (page: Page) => page.getByRole("combobox", { name: "Catégorie", exact: true });
const writes = async () => (await seenByApi()).filter((seen) => seen.method === "POST" || seen.method === "PUT");

async function open(
  page: Page,
  context: BrowserContext,
  path: string,
  choices: Readonly<Record<string, string>>,
): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await page.goto(path);
  await scripted(page, "main form");
  await resetSeen();
}

test("a new word whose answer was lost: what's typed stays, and it's sent again under its key, once", async ({
  page,
  context,
}) => {
  await open(page, context, `${WORDS}/nouveau`, {
    ...CATEGORIES,
    createStudioVocabularyTerm: "example=web-vocabulary-brasseur-created",
    getStudioVocabularyTerm: "example=web-vocabulary-term-brasseur",
  });
  await text(page, "Mot ou expression").fill("brasseur");
  await category(page).selectOption({ label: "Électroménager · Ventilateur" });
  await text(page, "Motif").fill("Mot courant au marché.");
  await dropAnswers(page, { times: 2, arrived: true });
  await button(page, "Ajouter ce mot").click();

  await expect(cut(page)).toContainText(
    `Studio n’a pas reçu de réponse. Quand la connexion revient, «${NBSP}Renvoyer${NBSP}» refait le même envoi, tel quel.`,
  );
  await expect(cut(page)).toContainText(
    /Si c’était un changement, il a peut-être été enregistré\s: il ne le sera pas deux fois\./u,
  );
  await expect(cut(page).getByRole("heading")).toBeFocused();
  await expect(cut(page)).toBeInViewport({ ratio: 1 });
  // It covers nothing of the form, whose button no longer says it's sending.
  await expect(button(page, "Ajouter ce mot")).toBeDisabled();
  await expect(title(page)).toHaveText("Ajouter un mot");
  await expect(text(page, "Mot ou expression")).toHaveValue("brasseur");
  await expect(text(page, "Motif")).toHaveValue("Mot courant au marché.");
  await accessible(page);
  await shoot(page, "S01-connexion-interrompue");

  // Cut again: it still waits, from the keyboard too.
  await cut(page).getByRole("heading").focus();
  await page.keyboard.press("Tab");
  await expect(button(page, "Renvoyer")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await writes()).length).toBe(2);
  await expect(button(page, "Renvoyer")).toBeVisible();
  await button(page, "Renvoyer").click();
  await expect(page).toHaveURL(new RegExp(`${WORDS}/voc_`, "u"));
  await expect(cut(page)).toHaveCount(0);
  const sent = await writes();
  expect(sent).toHaveLength(3);
  expect(new Set(sent.map((seen) => seen.idempotencyKey)).size).toBe(1);
  expect(new Set(sent.map((seen) => JSON.stringify(seen.body))).size).toBe(1);
});

test("a change whose answer was lost: the record is read first and found changed, so nothing is sent again", async ({
  page,
  context,
}) => {
  await open(page, context, `${WORDS}/voc_ventilo/modifier`, {
    ...CATEGORIES,
    getStudioVocabularyTerm: "example=web-vocabulary-term-ventilo-then-saved",
    updateStudioVocabularyTerm: "example=web-vocabulary-ventilo-saved",
  });
  await category(page).selectOption({ label: "Électroménager · Réfrigérateur" });
  await text(page, "Motif").fill("Rattacher aux réfrigérateurs.");
  await dropAnswers(page, { arrived: true });
  await button(page, "Enregistrer").click();
  await expect(cut(page)).toBeVisible();
  await button(page, "Renvoyer").click();
  await expect(page.getByRole("status").getByRole("heading", { name: "Mot enregistré" })).toBeFocused();
  await expect(page).toHaveURL(`${BASE}${WORDS}/voc_ventilo`);
  expect(await writes()).toHaveLength(1);
});

test("a note cut on its way: sent when the connection is back, and left behind with the page", async ({
  page,
  context,
}) => {
  const answers = {
    getStudioSupportCase: "example=web-case-held",
    updateStudioSupportCase: "example=web-case-noted",
  } as const;
  await open(page, context, "/assistance/dossiers/cas_debby_a", answers);
  const note = text(page, "Note interne · Jamais lue par l’acheteur");
  const write = async () => {
    await page.locator("summary").filter({ hasText: "Ajouter une note interne" }).click();
    await note.fill("Rappeler demain.");
    await context.setOffline(true);
    await button(page, "Enregistrer la note interne").click();
    await expect(cut(page)).toBeVisible();
    await expect(note).toHaveValue("Rappeler demain.");
    await context.setOffline(false);
  };
  await write();
  expect(await writes()).toHaveLength(0);
  await button(page, "Renvoyer").click();
  await expect(page.locator("#result-title")).toHaveText("Note interne enregistrée");
  await expect(cut(page)).toHaveCount(0);
  expect(await writes()).toHaveLength(1);

  // Leaving gives the send up: the next page doesn't offer it.
  await page.reload();
  await scripted(page, "main form");
  await write();
  await page.getByRole("link", { name: "Boutiques", exact: true }).first().click();
  await expect(title(page)).toHaveText("Boutiques");
  await expect(cut(page)).toHaveCount(0);

  // So does the browser's own way back.
  await page.goto("/assistance/dossiers");
  await page
    .getByRole("link", { name: /^Ouvrir le dossier/u })
    .first()
    .click();
  await scripted(page, "main form");
  await write();
  await page.goBack();
  await expect(title(page)).toHaveText("Dossiers d’assistance");
  await expect(cut(page)).toHaveCount(0);
  expect(await writes()).toHaveLength(1);
});

test("a Studio deployed again while the form was open: nothing done, said, and the page loaded again", async ({
  page,
  context,
}) => {
  await open(page, context, "/catalogue/schemas/nouvelle", { listStudioCategories: "example=web-categories" });
  await text(page, "Nom").fill("Réfrigérateurs");
  // What Next's server answers to a step it doesn't know.
  await page.route(`${BASE}/catalogue/schemas/nouvelle`, (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 404,
          headers: { "x-nextjs-action-not-found": "1", "content-type": "text/plain" },
          body: "Server action not found.",
        })
      : route.fallback(),
  );
  await button(page, "Créer la catégorie").click();
  const updated = page.getByRole("alert", { name: "Studio a été mis à jour" });
  await expect(updated).toContainText("Votre envoi n’a pas été traité.");
  await expect(updated).toContainText("Notez ce que vous avez saisi, puis rechargez la page.");
  await expect(updated.getByRole("heading")).toBeFocused();
  await expect(text(page, "Nom")).toHaveValue("Réfrigérateurs");
  expect(await writes()).toHaveLength(0);
  await accessible(page);
  await shoot(page, "S01-studio-mis-a-jour", ["1280", "390"]);
  await updated.getByRole("button", { name: "Recharger la page" }).click();
  await expect(updated).toHaveCount(0);
  await expect(title(page)).toHaveText("Créer une catégorie");
  await expect(text(page, "Nom")).toHaveValue("");
});

test("the sign-in, cut: the number stays, and no promise is made about a code sent twice", async ({
  page,
  context,
}) => {
  await mock(context, {});
  await page.goto("/connexion");
  await scripted(page, "main form");
  await page.getByRole("textbox").first().fill("70000001");
  await dropAnswers(page, { arrived: false });
  await page.locator("main form button[type=submit]").first().click();
  await expect(cut(page)).toContainText("Studio n’a pas reçu de réponse.");
  await expect(cut(page)).not.toContainText("qu’une fois");
  await accessible(page);
  await shoot(page, "S01-connexion-coupee", ["1280", "390"]);
  await button(page, "Renvoyer").click();
  await expect(page.getByLabel("Code à six chiffres")).toBeVisible();
  await expect(cut(page)).toHaveCount(0);
});

test("a page that can't be shown says so in French, its frame kept, and offers it again", async ({ page, context }) => {
  await open(page, context, "/catalogue/schemas/nouvelle", { listStudioCategories: "example=web-categories" });
  // The page's own scripts at fault: what a step's end looks for on the page can't be read.
  await page.evaluate(() => {
    const find = document.getElementById.bind(document);
    document.getElementById = (id: string) => {
      if (id === "problem-title") throw new Error("a fault in the page");
      return find(id);
    };
  });
  await mock(context, { listStudioCategories: "example=web-categories", createStudioCategory: "code=502" });
  await text(page, "Nom").fill("Réfrigérateurs");
  await button(page, "Créer la catégorie").click();
  await expect(title(page)).toHaveText("Cette page n’a pas pu s’afficher");
  await expect(title(page)).toBeFocused();
  await expect(page.getByRole("navigation", { name: "Navigation de Founder Studio" }).first()).toBeAttached();
  await expect(page.getByRole("link", { name: "Revenir à la page À traiter" })).toHaveAttribute("href", "/a-traiter");
  await accessible(page);
  await shoot(page, "S01-page-en-panne");
  await button(page, "Réessayer").click();
  await expect(title(page)).toHaveText("Créer une catégorie");
});

test("the frame itself at fault says it over the whole page", async ({ page, context }) => {
  // Its drawer asks the screen's width as the page starts: that fails once.
  await page.addInitScript(() => {
    const ask = window.matchMedia.bind(window);
    window.matchMedia = () => {
      window.matchMedia = ask;
      throw new Error("a fault in the frame");
    };
  });
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { listStudioCategories: "example=web-categories" });
  await page.goto("/catalogue/schemas/nouvelle");
  await expect(title(page)).toHaveText("Cette page n’a pas pu s’afficher");
  await expect(title(page)).toBeFocused();
  await accessible(page);
  await shoot(page, "S01-studio-en-panne", ["1280", "390"]);
  await button(page, "Réessayer").click();
  await expect(title(page)).toHaveText("Créer une catégorie");
});

/** A word being added, its answer lost: the send waits. */
async function addWord(page: Page, context: BrowserContext, dropped = true) {
  await open(page, context, `${WORDS}/nouveau`, {
    ...CATEGORIES,
    createStudioVocabularyTerm: "example=web-vocabulary-brasseur-created",
    getStudioVocabularyTerm: "example=web-vocabulary-term-brasseur",
  });
  await text(page, "Mot ou expression").fill("brasseur");
  await category(page).selectOption({ label: "Électroménager · Ventilateur" });
  await text(page, "Motif").fill("Mot courant au marché.");
  if (!dropped) return;
  await dropAnswers(page, { arrived: true });
  await button(page, "Ajouter ce mot").click();
  await expect(cut(page)).toBeVisible();
}

test("a Studio deployed again after a send was lost: it may have been recorded, and the page says so", async ({
  page,
  context,
}) => {
  await addWord(page, context);
  await page.route(`${BASE}${WORDS}/nouveau`, (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 404,
          headers: { "x-nextjs-action-not-found": "1", "content-type": "text/plain" },
          body: "Server action not found.",
        })
      : route.fallback(),
  );
  await button(page, "Renvoyer").click();
  const updated = page.getByRole("alert", { name: "Studio a été mis à jour" });
  await expect(updated).toContainText(/Un envoi précédent est resté sans réponse\s: il a peut-être été enregistré\./u);
  await expect(updated).toContainText("Notez ce que vous avez saisi, puis rechargez la page.");
  await expect(updated).not.toContainText("n’a pas été traité");
});

test("a fault of Studio's own while it's sent: said as such, what's typed stays, and it's sent again", async ({
  page,
  context,
}) => {
  await addWord(page, context, false);
  // Next's answer to a step that threw: a digest, never the error itself.
  let faults = 1;
  await page.route(`${BASE}${WORDS}/nouveau`, async (route) => {
    if (route.request().method() !== "POST" || faults === 0) return route.fallback();
    faults -= 1;
    const { headers } = await route.fetch({ maxRedirects: 0 }).then((answer) => ({ headers: answer.headers() }));
    return route.fulfill({
      status: 500,
      headers: { "content-type": headers["content-type"] ?? "text/x-component" },
      body: '0:{"a":"$@1","f":"","b":""}\n1:E{"digest":"2814709531"}\n',
    });
  });
  await button(page, "Ajouter ce mot").click();
  const fault = page.getByRole("alert", { name: "Studio a rencontré un problème" });
  await expect(fault.getByRole("heading")).toBeFocused();
  await expect(fault).toContainText(
    /Si c’était un changement, il a peut-être été enregistré\s: il ne le sera pas deux fois\./u,
  );
  await expect(cut(page)).toHaveCount(0);
  await expect(text(page, "Motif")).toHaveValue("Mot courant au marché.");
  await accessible(page);
  await button(page, "Renvoyer").click();
  await expect(fault).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`^${BASE}${WORDS}/voc_`, "u"));
  const sent = await writes();
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
});

test("a session that ended after a send was lost: the sign-in says the send may have been recorded", async ({
  page,
  context,
}) => {
  await addWord(page, context);
  await context.clearCookies({ name: "__Host-mb_session" });
  await button(page, "Renvoyer").click();
  await expect(page).toHaveURL(`${BASE}/connexion?motif=envoi`);
  await expect(page.getByRole("status")).toContainText(
    /La session a expiré\. Si votre dernier envoi était un changement, il a peut-être été enregistré\s: vérifiez-le après la connexion\./u,
  );
  expect(await writes()).toHaveLength(1);
});

test("a search beside a form that waits doesn't give it up, nor does a link to the page itself", async ({
  page,
  context,
}) => {
  await open(page, context, "/catalogue/types/sht_electronique_tv/modifier", {
    listStudioCategories: "example=web-categories",
    listStudioShopTypes: "example=web-shop-types",
    previewShopType: "example=web-shop-type-preview",
  });
  await text(page, "Nom du type").fill("Télévision et son");
  await text(page, "Motif").fill("Renommer le type.");
  await dropAnswers(page, { arrived: true });
  await button(page, "Enregistrer").click();
  await expect(cut(page)).toBeVisible();
  await page.getByRole("searchbox").fill("smart tv");
  await page.getByRole("searchbox").press("Enter");
  // Well past the moment its words rest before they leave.
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    const link = document.createElement("a");
    link.href = location.pathname;
    document.body.append(link);
    link.addEventListener("click", (event) => {
      event.preventDefault();
    });
    link.click();
  });
  await expect(cut(page)).toBeVisible();
  await expect(text(page, "Motif")).toHaveValue("Renommer le type.");
});

test("a session that ended while the form was open goes to the sign-in, which says why, never to a cut connection", async ({
  page,
  context,
}) => {
  // Its cookie gone, then past the second factor's twelve hours: the API refuses to refresh it.
  for (const end of [
    () => context.clearCookies({ name: "__Host-mb_session" }),
    async () => {
      await plant(context, "__Host-mb_session", studioSession(5));
      await mock(context, { ...CATEGORIES, refreshSession: "code=401" });
    },
  ]) {
    await addWord(page, context, false);
    const { pathname, search } = new URL(page.url());
    await end();
    await button(page, "Ajouter ce mot").click();
    await expect(page).toHaveURL(`${BASE}/connexion?motif=session`);
    await expect(title(page)).toHaveText("Connexion à Founder Studio");
    await expect(page.getByRole("status")).toContainText("session");
    expect((await writes()).filter((seen) => seen.path.endsWith("/vocabulary"))).toEqual([]);
    expect(await opened(context, "__Host-mb_session")).toBeNull();
    // Signed in again, the page they were on opens.
    expect(await opened(context, "__Host-mb_asked")).toBe(pathname + search);
  }
});

test("signing out while a send waits signs out, once", async ({ page, context }) => {
  await addWord(page, context);
  await button(page, "Se déconnecter").first().click();
  await expect(page).toHaveURL(`${BASE}/connexion?motif=fin`);
  await expect(cut(page)).toHaveCount(0);
  expect((await writes()).map((seen) => seen.path)).toEqual(["/v1/studio/ai/vocabulary", "/v1/auth/sign-out"]);
});

test("the sign-in, a second send while the first waits: the page answers the second, and none is left waiting", async ({
  page,
  context,
}) => {
  await mock(context, {});
  await page.goto("/connexion");
  await scripted(page, "main form");
  await page.getByRole("textbox").first().fill("70000001");
  await page.locator("main form button[type=submit]").first().click();
  const code = page.getByLabel("Code à six chiffres");
  await code.fill("123456");
  await dropAnswers(page, { arrived: false });
  await button(page, "Vérifier le code").click();
  await expect(cut(page)).toBeVisible();
  await button(page, "Modifier le numéro").click();
  await expect(page.getByLabel("Numéro de téléphone")).toBeVisible();
  await expect(cut(page)).toHaveCount(0);
});

/** Expects `press` to open `address` in a tab of its own, `page` staying where it is, then closes that tab.
 * The browser is asked for its tabs itself: Playwright 1.63.0's own `page` event sometimes never comes for a
 * tab a click opened, when its address loads before Playwright reads the tab. */
async function opensTab(page: Page, address: string, press: () => Promise<void>): Promise<void> {
  const here = page.url();
  const browser = page.context().browser();
  if (browser === null) throw new Error("no browser to ask for its tabs");
  const session = await browser.newBrowserCDPSession();
  const opened = async () =>
    (await session.send("Target.getTargets")).targetInfos.find(({ type, url }) => type === "page" && url === address);
  expect(await opened()).toBeUndefined();
  await press();
  await expect.poll(async () => (await opened())?.url).toBe(address);
  expect(page.url()).toBe(here);
  const tab = await opened();
  if (tab !== undefined) await session.send("Target.closeTarget", { targetId: tab.targetId });
  await expect.poll(opened).toBeUndefined();
  await session.detach();
}

test("a send that waits stays when a link opens elsewhere, and is given up when the page is left while it hangs", async ({
  page,
  context,
}) => {
  await addWord(page, context);
  // In another tab: this page isn't left.
  await opensTab(page, `${BASE}/boutiques`, () =>
    page
      .getByRole("link", { name: "Boutiques", exact: true })
      .first()
      .click({ modifiers: ["Control"] }),
  );
  await expect(cut(page)).toBeVisible();
  await expect(text(page, "Motif")).toHaveValue("Mot courant au marché.");

  // On its way, no answer yet: a link pressed then opens its page as soon as the connection is cut.
  const held = Promise.withResolvers<undefined>();
  await page.route(`${BASE}${WORDS}/nouveau`, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await held.promise;
    return route.abort("connectionreset");
  });
  await button(page, "Renvoyer").click();
  await expect(cut(page).getByRole("button")).toHaveText("Envoi…");
  await page.getByRole("link", { name: "Boutiques", exact: true }).first().click();
  held.resolve(undefined);
  await expect(title(page)).toHaveText("Boutiques");
  await expect(cut(page)).toHaveCount(0);
});

test("a form sent with a field to correct, lost, then sent again says what to correct and that it may have gone, once", async ({
  page,
  context,
}) => {
  await open(page, context, "/catalogue/produits/var_telesahel_43ts/modifier", {
    getStudioCatalogEntry: "example=web-entry-telesahel",
  });
  await text(page, "Titre").fill("");
  await dropAnswers(page, { arrived: true });
  await button(page, "Enregistrer le brouillon").click();
  await button(page, "Renvoyer").click();
  await expect(cut(page)).toHaveCount(0);
  const said = page.getByRole("alert", { name: "Cet envoi n’a pas abouti" });
  await expect(said).toContainText(
    /Corrigez les champs signalés\.\s*Un envoi précédent est resté sans réponse\s: il a peut-être été enregistré\./u,
  );
  await expect(page.getByText("Réponse non reçue")).toHaveCount(0);
});
