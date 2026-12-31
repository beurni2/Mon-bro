// What a shop says of itself on its public page (W03; ADR-101; docs/plans/stage-6-web-boutiques.md; T7, T9, T14, T52):
// its words and its recording, from the built site. The sound is a silent file written here, since the browser of the
// tests plays no AAC, which the shops' recordings are, and it stands in for the site's own way to it: Playwright can't
// answer a redirect's second half. That way is read by itself below.
import { expect, test, type Page } from "@playwright/test";

import { SENTINEL, SOUND } from "./fixtures.ts";
import { accessible, shoot } from "./helpers.ts";

const API = "http://127.0.0.1:4120"; // playwright.config.ts API_PORT
const PLANTED = "PLANTED-by-the-visitor";
const UNHEARD = "L’enregistrement n’a pas pu être lu. Réessaie plus tard.";

/** Silence as a WAV file: 8,000 samples a second, a byte each. */
function silence(seconds: number): Buffer {
  const head = Buffer.alloc(44);
  const samples = Buffer.alloc(8000 * seconds, 0x80);
  head.write("RIFF", 0, "ascii");
  head.writeUInt32LE(36 + samples.length, 4);
  head.write("WAVEfmt ", 8, "ascii");
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(8000, 24);
  head.writeUInt32LE(8000, 28);
  head.writeUInt16LE(1, 32);
  head.writeUInt16LE(8, 34);
  head.write("data", 36, "ascii");
  head.writeUInt32LE(samples.length, 40);
  return Buffer.concat([head, samples]);
}

const says = (page: Page) => page.getByRole("region", { name: "La boutique se présente" });
const listen = (page: Page) =>
  says(page).getByRole("button", { name: "Écouter la boutique, 14 secondes", exact: true });
const player = (page: Page) => says(page).locator("audio");
const reset = () => fetch(`${API}/__test/reset`, { method: "POST" });
const seenByApi = async () =>
  (await (await fetch(`${API}/__test/seen`)).json()) as { path: string; headers: string[]; values: string }[];

test("W03 / Présentation: the shop's own words, then its recording, asked for at the press and played in place", async ({
  page,
}) => {
  const asked: string[] = [];
  await page.route("**/boutique/*/voix", async (route) => {
    asked.push(new URL(route.request().url()).pathname);
    await route.fulfill({ headers: { "content-type": "audio/wav" }, body: silence(14) });
  });
  await page.goto("/boutique/sf_presentee");
  await expect(says(page).locator("blockquote")).toHaveText(
    /^«\sOuverts depuis 2015\.\s+Parking gratuit devant la boutique\.\s»$/u,
  );
  // Under the card with the address and the hours.
  const [card, words] = [
    await page.getByRole("region", { name: "Adresse et horaires" }).boundingBox(),
    await says(page).boundingBox(),
  ];
  expect(words?.y).toBeGreaterThan((card?.y ?? 0) + (card?.height ?? 0));
  await expect(listen(page)).toContainText(/Écouter la boutique · 14\ss/u);
  const { height } = (await listen(page).boundingBox()) ?? { height: 0 };
  expect(height).toBeGreaterThanOrEqual(48);
  // Nothing of the sound before the press, and nothing of how it's asked for in the page (T9, T14).
  await expect(player(page)).toHaveCount(0);
  expect(asked).toEqual([]);
  const html = await page.content();
  for (const hidden of ["sdt_boutique_a", "voice-token", SENTINEL]) expect(html).not.toContain(hidden);
  await accessible(page);
  await shoot(page, "W03-presentation");

  await listen(page).click();
  await expect(player(page)).toBeFocused();
  await expect(player(page)).toHaveAccessibleName("Enregistrement de la boutique");
  await expect(player(page)).toHaveAttribute("controlslist", "nodownload");
  await expect(listen(page)).toHaveCount(0);
  await expect.poll(() => player(page).evaluate((audio: HTMLAudioElement) => audio.currentTime)).toBeGreaterThan(0);
  expect(new Set(asked)).toEqual(new Set(["/boutique/sf_presentee/voix"]));
  await accessible(page);
  await shoot(page, "W03-presentation-ecoute");
});

test("W03 / Présentation: words alone have no button, and a closed shop says nothing", async ({ page }) => {
  await page.goto("/boutique/sf_ecrite");
  await expect(says(page).locator("blockquote")).toBeVisible();
  await expect(says(page).getByRole("button")).toHaveCount(0);
  for (const silent of ["sf_fermee", "sf_boutique_a"]) {
    await page.goto(`/boutique/${silent}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(says(page), silent).toHaveCount(0);
  }
});

test("W03 / Présentation: a recording that can't be heard says so, and the button comes back", async ({ page }) => {
  await page.goto("/boutique/sf_voix_retiree");
  await listen(page).click();
  await expect(says(page).getByRole("alert")).toHaveText(UNHEARD);
  await expect(listen(page)).toBeFocused();
  await expect(player(page)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "W03-presentation-non-lue");
  // Pressed again, it's asked for again.
  await page.route("**/boutique/*/voix", (route) =>
    route.fulfill({ headers: { "content-type": "audio/wav" }, body: silence(14) }),
  );
  await listen(page).click();
  await expect(player(page)).toBeFocused();
  await expect(says(page).getByRole("alert")).toHaveCount(0);
});

test("W03 / Présentation: a sound that's slow to come says it's loading, and one that never does gives the button back", async ({
  page,
}) => {
  let answer = (): void => undefined;
  const until = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route("**/boutique/*/voix", async (route) => {
    await until;
    await route.fulfill({ headers: { "content-type": "audio/wav" }, body: silence(14) }).catch(() => undefined);
  });
  await page.clock.install();
  await page.goto("/boutique/sf_presentee");
  await listen(page).click();
  await expect(says(page).getByRole("status")).toHaveText("Chargement…");
  await page.clock.runFor(24_000);
  await expect(player(page)).toBeFocused();
  await page.clock.runFor(2_000);
  await expect(says(page).getByRole("alert")).toHaveText(UNHEARD);
  await expect(listen(page)).toBeFocused();
  // Asked for again, and come this time: it's no longer loading, and the first wait takes nothing away.
  await listen(page).click();
  answer();
  await expect(says(page).getByRole("status")).toHaveCount(0);
  await page.clock.runFor(30_000);
  await expect(player(page)).toBeVisible();
});

test("W03 / Présentation: without a script, the words stand alone", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("http://localhost:3100/boutique/sf_presentee");
  await expect(says(page).locator("blockquote")).toBeVisible();
  await expect(page.locator(".presented button")).toBeHidden();
  await context.close();
});

test("W03: at 200% text the shop's name goes under its letter, whole (T51)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/boutique/sf_presentee");
  const [letter, name] = [page.locator(".letter"), page.getByRole("heading", { level: 1 })];
  const under = async () => {
    const [above, below] = [await letter.boundingBox(), await name.boundingBox()];
    return (below?.y ?? 0) >= (above?.y ?? 0) + (above?.height ?? 0);
  };
  expect(await under()).toBe(false);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  expect(await under()).toBe(true);
});

test("the way to the sound: signed for this press, kept by nobody, the API told nothing of who listens", async ({
  request,
  page,
}) => {
  await reset();
  const response = await request.get("/boutique/sf_presentee/voix", {
    maxRedirects: 0,
    headers: { cookie: `session=${PLANTED}`, referer: `https://x/${PLANTED}` },
  });
  expect(response.status()).toBe(302);
  expect(response.headers()).toMatchObject({
    location: SOUND,
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
  });
  const seen = await seenByApi();
  expect(seen.map(({ path }) => path)).toEqual([
    "/v1/storefronts/sf_presentee",
    "/v1/product-details/sdt_boutique_a/recording",
  ]);
  for (const { values } of seen) expect(values).not.toContain(PLANTED);

  // The browser follows it to Storage, under the page's own policy.
  const refused: string[] = [];
  const asked: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy/u.test(message.text())) refused.push(message.text());
  });
  page.on("request", (sent) => asked.push(sent.url()));
  await page.goto("/boutique/sf_presentee");
  await listen(page).click();
  // Asked for there; playwright.config.ts lets it go no further.
  await expect.poll(() => asked).toContain(SOUND);
  expect(refused).toEqual([]);
});

test("no way to a sound that isn't there, whichever the reason, nor while the service is down (T7)", async ({
  request,
}) => {
  const answer = async (id: string) => {
    const response = await request.get(`/boutique/${id}/voix`, { maxRedirects: 0 });
    return [response.status(), await response.text()];
  };
  for (const id of ["inconnu", "a%2Fb", "sf_boutique_a", "sf_ecrite", "sf_fermee", "sf_voix_retiree"]) {
    expect(await answer(id), id).toEqual([404, ""]);
  }
  for (const id of ["sf_voix_cassee", "sf_indisponible"]) expect(await answer(id), id).toEqual([503, ""]);
});
