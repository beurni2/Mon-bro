// The project's storage, as the browser meets it: a test host (playwright.config.ts's SUPABASE_URL) that the specs
// answer themselves, with no picture of anything.
import type { BrowserContext, Page } from "@playwright/test";

import { BASE } from "./helpers.ts";
import { PIXEL, STORAGE } from "./photo-fixtures.ts";

/** What reached the storage host: each request, its method, headers and body. */
interface StorageSeen {
  readonly method: string;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly bytes: number;
}

/** Answers the storage host: a `PUT` with `putStatus` (200 unless said); an original signed for
 * review, the pixel (or 404 with `originals: 404`); anything else 404, so no picture is ever served. */
export async function storage(
  context: BrowserContext,
  putStatuses: number[] = [],
  { originals = 200 }: { readonly originals?: 200 | 404 } = {},
): Promise<StorageSeen[]> {
  const seen: StorageSeen[] = [];
  await context.route(`${STORAGE}/**`, async (route) => {
    const request = route.request();
    seen.push({
      method: request.method(),
      url: request.url(),
      headers: await request.allHeaders(),
      bytes: request.postDataBuffer()?.length ?? 0,
    });
    const signed = new URL(request.url()).pathname.startsWith("/storage/v1/object/sign/");
    if (request.method() === "GET" && signed && originals === 200) {
      await route.fulfill({ status: 200, headers: { "content-type": "image/png" }, body: PIXEL });
      return;
    }
    const status = request.method() === "PUT" ? (putStatuses.shift() ?? 200) : 404;
    await route.fulfill({
      status,
      headers: { "access-control-allow-origin": BASE, "content-type": "application/json" },
      body: "{}",
    });
  });
  return seen;
}

/** The next file the page reads can't be, as one moved on the computer since it was chosen. */
export async function unreadableOnce(page: Page): Promise<void> {
  await page.evaluate(() => {
    Object.defineProperty(File.prototype, "arrayBuffer", {
      configurable: true,
      value: () => {
        Reflect.deleteProperty(File.prototype, "arrayBuffer");
        return Promise.reject(new DOMException("moved", "NotReadableError"));
      },
    });
  });
}
