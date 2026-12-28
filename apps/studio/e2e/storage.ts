// The project's storage, as the browser meets it: a test host (playwright.config.ts's SUPABASE_URL) that the specs
// answer themselves, with no picture of anything.
import type { BrowserContext, Page } from "@playwright/test";

import { BASE } from "./helpers.ts";
import { STORAGE } from "./photo-fixtures.ts";

/** What reached the storage host: each request, its method, headers and body. */
interface StorageSeen {
  readonly method: string;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly bytes: number;
}

/** Answers the storage host: a `PUT` with the next of `putStatuses` (200 once there's none), and a derivative with
 * `shown`, a plain ground (plainPhoto), or 404 without one: the page's `img` then shows its description. */
export async function storage(
  context: BrowserContext,
  putStatuses: number[] = [],
  { shown }: { readonly shown?: Buffer } = {},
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
    if (request.method() === "GET" && shown !== undefined) {
      await route.fulfill({ status: 200, headers: { "content-type": "image/jpeg" }, body: shown });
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

/** A file an operator could send, drawn here: a plain ground that says « PHOTO », and no picture of anything (FQ56). */
export async function plainPhoto(
  page: Page,
  { width = 1200, height = 900, name = "telesahel-43ts.jpg" } = {},
): Promise<{ readonly name: string; readonly mimeType: string; readonly buffer: Buffer }> {
  const drawn = await page.evaluate(
    ([w, h]) => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const pen = canvas.getContext("2d");
      if (pen === null) return "";
      pen.fillStyle = "#e9e4d8";
      pen.fillRect(0, 0, w, h);
      pen.fillStyle = "#6b6b6b";
      pen.font = `${String(Math.round(h / 9))}px sans-serif`;
      pen.textAlign = "center";
      pen.fillText("PHOTO", w / 2, h / 2);
      return canvas.toDataURL("image/jpeg");
    },
    [width, height] as const,
  );
  return { name, mimeType: "image/jpeg", buffer: Buffer.from(drawn.split(",")[1] ?? "", "base64") };
}

/** The storage host, each derivative a plain ground: the pages as an operator sees them. */
export async function pictures(page: Page, putStatuses: number[] = []): Promise<StorageSeen[]> {
  const { buffer } = await plainPhoto(page, { width: 320, height: 320 });
  return storage(page.context(), putStatuses, { shown: buffer });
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
