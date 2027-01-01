// Shared checks for the site's smoke tests.
import AxeBuilder from "@axe-core/playwright";
import { expect, type APIResponse, type Locator, type Page } from "@playwright/test";

import { SHAPES, STORAGE } from "./fixtures.ts";

/** A missing page as served, with what differs on every response set aside: the nonce, the date,
 * and the address itself where the router's state repeats it. */
export async function served(response: APIResponse) {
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

/** No WCAG 2.2 A or AA violation axe can find (docs/TECH-DESIGN.md section 9). */
export async function accessible(page: Page): Promise<void> {
  await expect(page).toHaveTitle(/Mon Bro/u);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

/** Answers the products' photographs with a plain block of each one's shape on its white square, as the server lays
 * them (ADR-046): no imagery (T50). Gives the addresses asked for. */
export async function serveSquares(page: Page): Promise<string[]> {
  const asked: string[] = [];
  const shapes = new Map(Object.entries(SHAPES));
  await page.route(`${STORAGE}public/catalog/**`, (route) => {
    const url = route.request().url();
    asked.push(url);
    const { width, height } = shapes.get(url.split("/").at(-2) ?? "") ?? { width: 1, height: 1 };
    const [w, h] = [90 * Math.min(1, width / height), 90 * Math.min(1, height / width)];
    const block = `x="${String(50 - w / 2)}" y="${String(50 - h / 2)}" width="${String(w)}" height="${String(h)}"`;
    return route.fulfill({
      status: 200,
      contentType: "image/svg+xml",
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 100 100"><rect width="100" height="100" fill="#fff"/><rect ${block} fill="#8A9A8E"/></svg>`,
    });
  });
  return asked;
}

/** The block's colour, and how far a drawn pixel may be from it and still be the block's. */
const BLOCK = [0x8a, 0x9a, 0x8e] as const;

/** Where a photograph's product stands in its place, as drawn: the block found in a picture of the place, its shares
 * of the place's width, wide and high, and of the air on each side. */
export async function standing(photo: Locator) {
  const place = photo.locator("xpath=ancestor::*[contains(concat(' ', @class, ' '), ' product-picture ')]");
  await expect.poll(() => photo.evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  const drawn = (await place.screenshot()).toString("base64");
  // A page of its own reads the pixels: the site's CSP lets no page of its own open such a picture.
  const reader = await photo.page().context().newPage();
  const found = await reader.evaluate(
    async ([base64, [red, green, blue]]) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
      if (canvas === null) throw new Error("no canvas");
      canvas.drawImage(bitmap, 0, 0);
      const { data, width, height } = canvas.getImageData(0, 0, bitmap.width, bitmap.height);
      let [left, top, right, bottom] = [width, height, 0, 0];
      for (let y = 0; y < height; y += 1)
        for (let x = 0; x < width; x += 1) {
          const at = 4 * (y * width + x);
          const near = [red, green, blue].every((colour, index) => Math.abs((data[at + index] ?? 0) - colour) < 12);
          if (!near) continue;
          [left, top, right, bottom] = [
            Math.min(left, x),
            Math.min(top, y),
            Math.max(right, x + 1),
            Math.max(bottom, y + 1),
          ];
        }
      return { width, height, left, top, right, bottom };
    },
    [drawn, BLOCK] as const,
  );
  await reader.close();
  const share = (value: number) => Math.round((value / found.width) * 1000) / 1000;
  return {
    wide: share(found.right - found.left),
    high: share(found.bottom - found.top),
    above: share(found.top),
    below: share(found.height - found.bottom),
    left: share(found.left),
    right: share(found.width - found.right),
    placeHeight: found.height,
  };
}

/** How wide the page is at 320 points with text at 200 % (T51): 320, unless something widens it. */
export async function narrowest(page: Page): Promise<number> {
  await page.setViewportSize({ width: 320, height: 720 });
  return page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
    const wide = document.documentElement.scrollWidth;
    document.documentElement.style.fontSize = "";
    return wide;
  });
}

const WIDTHS = [
  { suffix: "390", width: 390, height: 844, text: 1 },
  { suffix: "320", width: 320, height: 720, text: 1 },
  { suffix: "390-200", width: 390, height: 844, text: 2 },
  { suffix: "1280", width: 1280, height: 800, text: 1 },
] as const;

/** Screenshots a page at 390 and 320 points, at 200 % text, and at 1280 (CLAUDE.md, "Snapshot
 * every state"), into screens/ for the evidence branch, checking nothing overflows sideways. */
export async function shoot(page: Page, state: string): Promise<void> {
  for (const { suffix, width, height, text } of WIDTHS) {
    await page.setViewportSize({ width, height });
    await page.evaluate((scale) => {
      document.documentElement.style.fontSize = `${String(scale * 100)}%`;
    }, text);
    const wide = await page.evaluate(() => {
      const limit = document.documentElement.clientWidth;
      if (document.documentElement.scrollWidth <= limit) return [];
      return [...document.querySelectorAll("body *")]
        .filter((e) => e.getBoundingClientRect().right > limit + 0.5)
        .map(
          (e) => `${e.tagName.toLowerCase()}.${e.className} (${String(Math.round(e.getBoundingClientRect().right))})`,
        )
        .slice(0, 6);
    });
    expect(wide, `${state} at ${suffix} scrolls sideways`).toEqual([]);
    await page.screenshot({ path: `screens/${state}-${suffix}.png`, fullPage: true });
  }
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "";
  });
}
