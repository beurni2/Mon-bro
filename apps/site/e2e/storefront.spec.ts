// W03 · the public storefront against a test double of the API (e2e/fake-api.ts; spec §21; ux §21,
// W03; FQ42, FQ44; T7, T9, T16): handoff 4's F44 (Fiche), F45 to F47 (Photos), F48 (Avis
// indisponibles) and F49 (Service indisponible), handoff 3's F13 (Restreinte ou fermée), F14
// (Introuvable) and F15 (Sections vides), and the restricted branch built from their components. Only the model's fields reach the HTML; an
// unknown, an unpublished and a malformed id answer the site's one missing page; the page reads
// the same without JavaScript.
import { ApiError, messageOf, OPERATIONS, standardErrors, statusOf, type ErrorCodeName } from "@monbro/contracts";
import { expect, test, type APIResponse, type Page } from "@playwright/test";
import Schema from "typebox/schema";

import { FIXTURES, SENTINEL, STORAGE, UNPUBLISHED, type Answer } from "./fixtures.ts";
import { accessible, shoot } from "./helpers.ts";

const API = "http://127.0.0.1:4120"; // playwright.config.ts API_PORT

interface Seen {
  readonly method: string;
  readonly path: string;
  readonly headers: readonly string[];
  readonly values: string;
}

async function seenByApi(): Promise<Seen[]> {
  return (await (await fetch(`${API}/__test/seen`)).json()) as Seen[];
}

async function resetSeen(): Promise<void> {
  await fetch(`${API}/__test/reset`, { method: "POST" });
}

const heading = (page: Page, level: number, name: string | RegExp) => page.getByRole("heading", { level, name });

test("every fixture is an answer its operation's contract allows", () => {
  const check = (operationId: string, answer: Answer, name: string) => {
    const operation = OPERATIONS.find((op) => op.id === operationId);
    expect(operation, operationId).toBeDefined();
    if (operation === undefined || !("json" in operation.ok)) throw new Error(`${operationId} answers no JSON`);
    if (answer.status === operation.ok.status) {
      const schema = Schema.Compile(operation.ok.json);
      expect(schema.Check(answer.body), `${name}: ${JSON.stringify(schema.Errors(answer.body))}`).toBe(true);
      return;
    }
    const error = Schema.Compile(ApiError);
    expect(error.Check(answer.body), `${name}: ${JSON.stringify(error.Errors(answer.body))}`).toBe(true);
    const code = (answer.body as { code: ErrorCodeName }).code;
    expect([...standardErrors(operation), ...(operation.errors ?? [])], name).toContain(code);
    expect(answer.status, name).toBe(statusOf(code));
    expect((answer.body as { message: string }).message, name).toBe(messageOf(code));
  };
  for (const [id, fixture] of Object.entries(FIXTURES)) {
    if (id === "sf_cassee") continue; // breaks the contract on purpose: the page must refuse it
    check("getPublicStorefront", fixture.storefront, `${id} storefront`);
    if (fixture.reviews !== undefined) check("listStorefrontReviews", fixture.reviews, `${id} reviews`);
  }
  expect(OPERATIONS.find((op) => op.id === "getPublicStorefront")?.path).toBe("/v1/storefronts/{public_id}");
  expect(OPERATIONS.find((op) => op.id === "listStorefrontReviews")?.path).toBe("/v1/storefronts/{public_id}/reviews");
});

/** What a visitor sends that the API must never hear (T16). */
const PLANTED = "PLANTED-by-the-visitor";

test("W03 / Fiche: the verified branch, its hours, empty sections and reviews from completed purchases", async ({
  page,
}) => {
  const origins = new Set<string>();
  page.on("request", (request) => origins.add(new URL(request.url()).origin));
  await page.context().addCookies([{ name: "session", value: PLANTED, url: "http://localhost:3100" }]);
  await page.setExtraHTTPHeaders({
    authorization: `Bearer ${PLANTED}`,
    "x-forwarded-for": "203.0.113.7",
    "x-real-ip": "203.0.113.7",
    forwarded: "for=203.0.113.7",
    // Only the site's proxy says whether its read went unanswered: a visitor's word is dropped.
    "x-monbro-storefront": "unavailable",
  });
  await resetSeen();
  const response = await page.goto("/boutique/sf_boutique_a", { referer: `https://wa.me/${PLANTED}` });
  expect(response?.status()).toBe(200);
  const headers = response?.headers() ?? {};
  expect(headers["content-security-policy"]).toContain(`img-src 'self' ${STORAGE};`);
  expect(headers["cache-control"]).toContain("no-store");
  await expect(page).toHaveTitle("Boutique A · Gounghin · Mon Bro");
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", "Boutique A · Gounghin");
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute(
    "content",
    "Boutique vérifiée · Gounghin · Ouagadougou",
  );
  await expect(page.locator('meta[property="og:image"]')).toHaveCount(0);

  await expect(page.getByText("La boutique", { exact: true })).toBeVisible();
  await expect(heading(page, 1, "Boutique A")).toBeVisible();
  await expect(heading(page, 2, "Boutique vérifiée")).toBeVisible();
  await expect(page.getByText("Adresse et façade examinées.")).toBeVisible();
  // The labelled missing photo (F44): its box says to the eye what the caption says, so only the
  // caption is read.
  await expect(page.locator(".photo.missing")).toHaveAttribute("aria-hidden", "true");
  await expect(page.getByRole("figure")).toHaveCount(1);
  await expect(page.getByText("Visuel non disponible", { exact: true })).toBeVisible();
  await expect(page.getByText("Photo de la boutique · visuel non disponible")).toBeVisible();
  await expect(heading(page, 2, "Adresse et repère")).toBeVisible();
  await expect(page.getByText("Avenue de la Liberté, secteur 4")).toBeVisible();
  await expect(page.getByText("Face à la station-service")).toBeVisible();
  await expect(page.getByText(/^Lundi–samedi · 8\sh–18\sh$/u)).toBeVisible();
  await expect(page.getByText("Dimanche · fermé")).toBeVisible();
  await expect(heading(page, 3, "Aucun Plan d’offre actif")).toBeVisible();
  await expect(heading(page, 3, "Aucun prix récent")).toBeVisible();

  const reviews = page.getByRole("list").filter({ hasText: "Achat vérifié" });
  await expect(reviews.getByRole("listitem")).toHaveCount(2);
  const first = reviews.getByRole("listitem").first();
  await expect(first.getByRole("heading", { level: 3, name: "Novembre 2026" })).toBeVisible();
  await expect(first.getByRole("definition")).toHaveText([
    /^5\s\/\s5$/u,
    /^5\s\/\s5$/u,
    /^4\s\/\s5$/u,
    /^5\s\/\s5$/u,
    /^4\s\/\s5$/u,
  ]);
  await expect(first.getByRole("term")).toHaveText([
    "Respect du prix",
    "Conformité du produit",
    "Disponibilité",
    "Service",
    "Retrait",
  ]);
  await expect(first.getByText("Produit conforme, retrait bien organisé.")).toBeVisible();
  await expect(first.getByRole("heading", { level: 4, name: "Réponse de la boutique" })).toBeVisible();
  await expect(first.getByText("Merci pour votre retour.")).toBeVisible();
  const second = reviews.getByRole("listitem").nth(1);
  await expect(second.getByText("Octobre 2026")).toBeVisible();
  await expect(second.getByText("Réponse de la boutique")).toHaveCount(0);
  await expect(heading(page, 3, "24 avis")).toBeVisible();
  // Each rating's average over all 24, above the newest reviews, without a decimal that is zero (F44).
  await expect(heading(page, 4, "Moyenne de chaque note")).toBeVisible();
  await expect(page.locator(".section > .card").getByRole("definition")).toHaveText([
    /^4,6\s\/\s5$/u,
    /^5\s\/\s5$/u,
    /^4\s\/\s5$/u,
    /^4,5\s\/\s5$/u,
    /^4\s\/\s5$/u,
  ]);
  await expect(page.getByText("Les 2 avis les plus récents sont affichés.")).toBeVisible();
  await expect(page.getByText(/^Informations actualisées le 2\sdécembre à 10\sh$/u)).toBeVisible();

  // Only the model's fields: no planted sentinel, no other branch, no id, no response time (T9; FQ44).
  const html = (await response?.text()) ?? "";
  for (const absent of [
    SENTINEL,
    "sf_boutique_a_pissy",
    "zone_gounghin",
    "loc_ouagadougou",
    "req_w03",
    "2026-11-20",
    "cursor_page_2",
  ]) {
    expect(html, absent).not.toContain(absent);
  }
  // The API heard nothing of the visitor's cookie, token, referrer or address.
  const sent = await seenByApi();
  expect(sent.map((r) => `${r.method} ${r.path}`)).toEqual([
    "GET /v1/storefronts/sf_boutique_a",
    "GET /v1/storefronts/sf_boutique_a",
    "GET /v1/storefronts/sf_boutique_a/reviews",
  ]);
  for (const request of sent) {
    for (const name of [
      "cookie",
      "authorization",
      "referer",
      "x-forwarded-for",
      "x-real-ip",
      "forwarded",
      "x-monbro-storefront",
    ]) {
      expect(request.headers, name).not.toContain(name);
    }
    expect(request.values).not.toContain(PLANTED);
    expect(request.values).not.toContain("203.0.113.7");
  }
  await page.waitForLoadState("networkidle");
  expect([...origins]).toEqual(["http://localhost:3100"]);
  await accessible(page);
  await shoot(page, "W03-fiche");
});

test("W03 / Sections vides: no address, no review yet, and the two sections to come", async ({ page }) => {
  await page.goto("/boutique/sf_vide");
  await expect(page.getByText("Adresse détaillée et repère non renseignés.")).toBeVisible();
  await expect(heading(page, 2, "Plans d’offre actifs")).toBeVisible();
  await expect(page.getByText("Les prochains plans de cette boutique apparaîtront ici.")).toBeVisible();
  await expect(heading(page, 2, "Le Prix du Jour")).toBeVisible();
  await expect(page.getByText("Aucun prix confirmé dans les dernières 24 heures.")).toBeVisible();
  await expect(heading(page, 3, "Aucun avis pour le moment")).toBeVisible();
  await expect(page.getByText("Les avis issus d’achats vérifiés apparaîtront ici.")).toBeVisible();
  await expect(page.getByText(/avis les plus récents/u)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "W03-sections-vides");
});

test("W03 / Restreinte ou fermée: a restricted branch stays verified, with FQ42's line", async ({ page }) => {
  await page.goto("/boutique/sf_restreinte");
  await expect(heading(page, 2, "Boutique vérifiée")).toBeVisible();
  await expect(
    page.getByText("Certaines activités de la boutique sont restreintes par l’équipe Mon Bro."),
  ).toBeVisible();
  await expect(page.getByText("Adresse et façade examinées.")).toHaveCount(0);
  await expect(heading(page, 2, "Plans d’offre actifs")).toBeVisible();
  await accessible(page);
  await shoot(page, "W03-restreinte");
});

test("W03 / Restreinte ou fermée: a closed branch explains itself and offers nothing", async ({ page }) => {
  await resetSeen();
  const response = await page.goto("/boutique/sf_fermee");
  expect(response?.status()).toBe(200);
  await expect(heading(page, 2, "Boutique indisponible")).toBeVisible();
  await expect(page.getByText("La boutique n’accueille pas d’acheteurs sur Mon Bro pour le moment.")).toBeVisible();
  await expect(heading(page, 2, "Adresse et repère")).toBeVisible();
  await expect(page.getByText(/^Informations actualisées le/u)).toBeVisible();
  for (const absent of [
    "Photo de la boutique · visuel non disponible",
    "Plans d’offre actifs",
    "Le Prix du Jour",
    "Avis issus d’achats terminés",
  ]) {
    await expect(page.getByText(absent), absent).toHaveCount(0);
  }
  // Its reviews aren't even read.
  expect((await seenByApi()).map((r) => r.path)).toEqual(["/v1/storefronts/sf_fermee", "/v1/storefronts/sf_fermee"]);
  await accessible(page);
  await shoot(page, "W03-fermee");
});

/** A missing page as served, with what differs on every response set aside: the nonce, the date,
 * and the address itself where the router's state repeats it. */
async function served(response: APIResponse) {
  const csp = response.headers()["content-security-policy"] ?? "";
  const nonce = /'nonce-([^']+)'/u.exec(csp)?.[1] ?? "(none)";
  const headers = Object.fromEntries(
    Object.entries(response.headers()).filter(
      ([name]) => !["date", "content-security-policy", "x-middleware-rewrite"].includes(name),
    ),
  );
  const body = (await response.text()).replaceAll(nonce, "NONCE").replace(/\\"c\\":\[[^\]]*\]/u, "ADDRESS");
  return { status: response.status(), headers, body, csp: csp.replaceAll(nonce, "NONCE") };
}

test("W03 / Introuvable: an unknown, an unpublished and a malformed id answer the site's one missing page", async ({
  page,
  request,
}) => {
  await resetSeen();
  const addresses = [
    "/boutique/inconnu",
    `/boutique/${UNPUBLISHED}`,
    "/boutique/a.b",
    "/boutique/a%2Fb",
    "/boutique/%E9",
  ];
  const answers = await Promise.all(addresses.map(async (path) => served(await request.get(path))));
  const reference = await served(await request.get("/plan-d-offre/inconnu"));
  expect(reference.status).toBe(404);
  for (const [index, answer] of answers.entries()) {
    // The same status, headers and body as any missing address, the address itself set aside (T7).
    expect(answer, addresses[index]).toEqual(reference);
  }
  // Only well-formed ids reach the API, in any order: the five requests went together.
  expect((await seenByApi()).map((r) => r.path).sort()).toEqual(
    [`/v1/storefronts/inconnu`, `/v1/storefronts/${UNPUBLISHED}`].sort(),
  );

  const response = await page.goto(`/boutique/${UNPUBLISHED}`);
  expect(response?.status()).toBe(404);
  await expect(heading(page, 1, "Page introuvable")).toBeVisible();
  await expect(page.getByText("Cette page n’existe pas ou n’est plus disponible.")).toBeVisible();
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/u);
  await expect(page.getByRole("link", { name: "Mon Bro" })).toHaveAttribute("href", "/");
  await accessible(page);
  await shoot(page, "W03-introuvable");
});

test("W03 / Introuvable: NOT_FOUND from a slow API still answers the missing page rendered on the server", async ({
  request,
}) => {
  // The proxy waits as long as the page would, so the page never meets NOT_FOUND itself, whose
  // notFound() Next 16 renders without a body (docs/LIMITATIONS.md).
  const answer = await served(await request.get("/boutique/sf_lente"));
  expect(answer).toEqual(await served(await request.get("/plan-d-offre/inconnu")));
  expect(answer.body).toContain("Page introuvable");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the storefront and the missing page read the same", async ({ page }) => {
    await page.goto("/boutique/sf_boutique_a");
    await expect(heading(page, 1, "Boutique A")).toBeVisible();
    await expect(heading(page, 2, "Boutique vérifiée")).toBeVisible();
    await expect(page.getByText(/^Lundi–samedi · 8\sh–18\sh$/u)).toBeVisible();
    await expect(page.getByText("Merci pour votre retour.")).toBeVisible();
    await servePhotos(page);
    await page.goto("/boutique/sf_photos");
    const photos = page.getByRole("img", { name: /^Photo \d sur 3 de Maison Awa$/u });
    await expect(photos).toHaveCount(3);
    for (const index of [0, 1, 2]) {
      await photos.nth(index).scrollIntoViewIfNeeded();
      await expect.poll(() => photos.nth(index).evaluate((img) => (img as HTMLImageElement).naturalWidth)).not.toBe(0);
    }
    await page.goto("/boutique/inconnu");
    await expect(heading(page, 1, "Page introuvable")).toBeVisible();
    await expect(page.getByText("Cette page n’existe pas ou n’est plus disponible.")).toBeVisible();
  });
});

/** A blank of a photo's own size, a test's answer for its address: no imagery (T50). */
const blank = (width: number, height: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}"/>`;

/** The photos sf_photos serves, by file, with their sizes (e2e/fixtures.ts). */
const SIZES = { "front.webp": [1200, 800], "inside.webp": [900, 1200], "shelves.webp": [1200, 900] } as const;

/** Answers the Storage prefix's photos with blanks of their sizes; gives the addresses asked for. */
async function servePhotos(page: Page): Promise<string[]> {
  const asked: string[] = [];
  await page.route(`${STORAGE}**`, async (route) => {
    const url = route.request().url();
    asked.push(url);
    const [width, height] = SIZES[new URL(url).pathname.split("/").at(-1) as keyof typeof SIZES];
    await route.fulfill({ status: 200, contentType: "image/svg+xml", body: blank(width, height) });
  });
  return asked;
}

test("W03 / Photos: one under the other, each whole in its own proportions, from the Storage prefix alone", async ({
  page,
}) => {
  const refused: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy/u.test(message.text())) refused.push(message.text());
  });
  const asked = await servePhotos(page);
  await page.route("https://elsewhere.example/**", async (route) => {
    asked.push(route.request().url());
    await route.abort();
  });
  await page.goto("/boutique/sf_photos");
  await expect(heading(page, 1, "Maison Awa")).toBeVisible();
  await expect(page.getByText("Awa Commerce", { exact: true })).toBeVisible();
  await expect(page.getByText(/^Lundi–vendredi · 08:30–12\sh, 15\sh–19\sh$/u)).toBeVisible();
  await expect(page.getByText("Samedi–dimanche · fermé")).toBeVisible();
  const photos = page.getByRole("img", { name: /^Photo \d sur 3 de Maison Awa$/u });
  await expect(photos).toHaveCount(3);
  await expect(photos.first()).toHaveAttribute("src", `${STORAGE}public/branch-photos/front.webp`);
  await expect(photos.first()).toHaveAttribute("loading", "eager");
  await expect(photos.nth(1)).toHaveAttribute("loading", "lazy");
  for (const index of [1, 2]) await photos.nth(index).scrollIntoViewIfNeeded();
  await expect
    .poll(() => photos.evaluateAll((all) => all.map((img) => (img as HTMLImageElement).naturalWidth)))
    .toEqual([1200, 900, 1200]);
  // At every width, each as wide as the column, one under the other; whole in its own proportions
  // where it fits the screen (F45 to F47), fitted into the screen's height where it doesn't.
  const start = page.viewportSize() ?? { width: 1280, height: 720 };
  for (const [size, ratios] of [
    [{ width: 390, height: 844 }, [1.5, 0.75, 1.33]],
    [{ width: 320, height: 640 }, [1.5, 0.75, 1.33]],
    [{ width: 1280, height: 720 }, [1.5, 0.84, 1.33]],
  ] as const) {
    await page.setViewportSize(size);
    const boxes = await photos.evaluateAll((all) =>
      all.map((img) => {
        const { left, top, bottom, width, height } = img.getBoundingClientRect();
        const { objectFit } = getComputedStyle(img);
        // Inside its hairline, which would shift a small photo's proportions.
        const ratio = Math.round((img.clientWidth / img.clientHeight) * 100) / 100;
        return { left, top, bottom, width, height, objectFit, ratio };
      }),
    );
    expect(boxes.map(({ ratio }) => ratio)).toEqual(ratios);
    expect(new Set(boxes.map(({ left }) => left)).size).toBe(1);
    expect(new Set(boxes.map(({ width }) => width)).size).toBe(1);
    expect(boxes.every((box, index) => index === 0 || box.top > (boxes[index - 1]?.bottom ?? 0))).toBe(true);
    expect(boxes.every(({ height, objectFit }) => height <= size.height && objectFit === "contain")).toBe(true);
  }
  await page.setViewportSize(start);
  // Each caption says what its photo's `alt` says, so only the `alt` is read.
  for (const n of [1, 2, 3]) {
    const caption = page.locator("figcaption").nth(n - 1);
    await expect(caption).toHaveText(`Photo ${String(n)} sur 3 de Maison Awa`);
    await expect(caption).toHaveAttribute("aria-hidden", "true");
  }
  await expect(page.getByText("Photo de la boutique · visuel non disponible")).toHaveCount(0);
  expect(asked.every((url) => url.startsWith(STORAGE))).toBe(true);
  expect(refused).toEqual([]);
  await accessible(page);
  await shoot(page, "W03-photos");
});

test("W03 / Avis indisponibles: reviews that don't load say so, and the rest of the page stands", async ({ page }) => {
  await page.goto("/boutique/sf_avis_indisponibles");
  await expect(heading(page, 2, "Boutique vérifiée")).toBeVisible();
  await expect(heading(page, 2, "Avis issus d’achats terminés")).toBeVisible();
  await expect(heading(page, 3, "Avis indisponibles")).toBeVisible();
  await expect(page.getByText("Réessaie plus tard.")).toBeVisible();
  await accessible(page);
  await shoot(page, "W03-avis-indisponibles");
});

test("W03 / Service indisponible: an API that refuses or breaks the contract, a way to try again, not indexed", async ({
  page,
}) => {
  // After the proxy's read got no usable answer, the page doesn't ask again; an answer the proxy
  // could read but the page can't is read twice.
  for (const [id, reads] of [
    ["sf_indisponible", 1],
    ["sf_cassee", 2],
  ] as const) {
    await resetSeen();
    const response = await page.goto(`/boutique/${id}`);
    expect(
      (await seenByApi()).map((r) => r.path),
      id,
    ).toEqual(Array<string>(reads).fill(`/v1/storefronts/${id}`));
    expect(response?.status(), id).toBe(200);
    await expect(heading(page, 1, "Service indisponible")).toBeVisible();
    await expect(page.getByText("Réessaie plus tard.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", `/boutique/${id}`);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
    await expect(page.getByText("La boutique", { exact: true })).toBeVisible();
  }
  await accessible(page);
  await shoot(page, "W03-indisponible");
});
