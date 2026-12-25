// Every page of Studio (./pages.ts), whole (docs/mon-bro-studio-redesign-spec-v1.md §16, §18: scenarios
// 3 and 23): at each size no words are cut and nothing scrolls sideways, and each control is 48 points
// high and wide, the page as it opens and with each of its folded parts open; one title, its parts under
// it in order; and from the keyboard alone, at a computer's width and a small phone's, every control
// reached once, in the order the page holds them, in view, uncovered, with its focus drawn. And what a
// first visit downloads stays under a budget, for a slow connection.
import { readdirSync } from "node:fs";
import { gzipSync } from "node:zlib";

import { expect, test, type Locator, type Page } from "@playwright/test";

import { mock, plant, studioSession } from "./helpers.ts";
import { PAGES } from "./pages.ts";

const SIZES = [
  { name: "1280", width: 1280, text: 1 },
  { name: "390", width: 390, text: 1 },
  { name: "320", width: 320, text: 1 },
  { name: "390, text at 200 %", width: 390, text: 2 },
] as const;

/** What a first visit may download, compressed as the server does it, in kilobytes: what the heaviest
 * page weighs today and some more. At 400 kbit/s such a page reads in 1.5 s and answers within 6.7
 * (docs/plans/studio-redesign.md section 8). */
const BUDGET = { document: 12, stylesheet: 8, font: 50, script: 220 };

const CONTROLS = "a[href], button, input:not([type=hidden]), select, textarea, summary";

/** What the page has wrong as it stands: its headings, its width, its words, its controls' size. */
async function faultsOf(page: Page): Promise<string[]> {
  return page.evaluate((controls) => {
    const shown = (e: Element) => e.checkVisibility({ visibilityProperty: true }) && e.getClientRects().length > 0;
    const named = (e: Element) =>
      `${e.tagName.toLowerCase()} "${(e.getAttribute("aria-label") ?? e.textContent).trim().slice(0, 40)}"`;
    const faults: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) faults.push(`scrolls sideways: ${String(root.scrollWidth)}`);
    if (document.querySelectorAll("main").length !== 1) faults.push("not one main");
    const headings = [...document.querySelectorAll("main :is(h1, h2, h3, h4, h5, h6)")].filter(shown);
    if (headings.filter((h) => h.tagName === "H1").length !== 1) faults.push("not one title");
    let above = 0;
    for (const heading of headings) {
      const level = Number(heading.tagName.slice(1));
      if (level > above + 1) faults.push(`${named(heading)} skips a level`);
      above = level;
    }
    for (const control of [...document.querySelectorAll(controls)].filter(shown)) {
      // A box is pressed by its words; the number is typed in a box with its prefix; and a link in a
      // sentence is as high as the sentence (WCAG 2.2, 2.5.8).
      const sentence = control.matches("a:not([class])") ? control.closest("p") : null;
      if (sentence !== null && sentence.textContent.trim() !== control.textContent.trim()) continue;
      const target =
        control.closest(".phone-field") ??
        (control.matches("[type=checkbox], [type=radio], [type=file]")
          ? control.closest("label, .file-control")
          : null);
      const { height, width } = (target ?? control).getBoundingClientRect();
      if (height < 47.5) faults.push(`${named(control)} is ${String(Math.round(height))} high`);
      if (width < 47.5) faults.push(`${named(control)} is ${String(Math.round(width))} wide`);
    }
    // Words past their own box, where it hides them.
    for (const e of [...document.querySelectorAll("body *")].filter(shown)) {
      // A field's own words scroll in it, and some words are for a screen reader alone.
      if (e.matches("input, select, textarea") || e.clientWidth <= 1) continue;
      const { overflowX, overflowY } = getComputedStyle(e);
      const cut =
        (overflowX !== "visible" && overflowX !== "auto" && e.scrollWidth > e.clientWidth + 1) ||
        (overflowY !== "visible" && overflowY !== "auto" && e.scrollHeight > e.clientHeight + 1);
      if (cut && e.textContent.trim() !== "") faults.push(`${named(e)} is cut`);
    }
    return faults;
  }, CONTROLS);
}

/** Weighs what the page downloads from now on, by kind, in kilobytes. */
function weighed(page: Page): () => Promise<Record<keyof typeof BUDGET, number>> {
  const parts: Promise<readonly [string, number]>[] = [];
  page.on("response", (response) => {
    const kind = response.request().resourceType();
    if (!Object.hasOwn(BUDGET, kind)) return;
    // A font is compressed already.
    parts.push(response.body().then((body) => [kind, kind === "font" ? body.length : gzipSync(body).length]));
  });
  return async () => {
    const weight = { document: 0, stylesheet: 0, font: 0, script: 0 };
    for (const [kind, bytes] of await Promise.all(parts)) weight[kind as keyof typeof BUDGET] += bytes / 1024;
    return weight;
  };
}

/** Marks each control the keyboard stops at, in the order the page holds them (a group of radios is one
 * stop), and starts again from the top. How many there are. */
async function markStops(page: Page): Promise<number> {
  return page.evaluate((controls) => {
    const groups = new Set<string>();
    let stops = 0;
    for (const e of document.querySelectorAll<HTMLElement>(controls)) {
      if (e.matches(":disabled") || e.tabIndex < 0 || e.getClientRects().length === 0) continue;
      if (!e.checkVisibility({ visibilityProperty: true })) continue;
      if (e instanceof HTMLInputElement && e.type === "radio") {
        if (groups.has(e.name)) continue;
        groups.add(e.name);
      }
      e.dataset["stop"] = String(stops);
      stops += 1;
    }
    const top = document.createElement("span");
    top.tabIndex = -1;
    document.body.prepend(top);
    top.focus();
    return stops;
  }, CONTROLS);
}

/** Where the keyboard stands: its stop, and what's wrong with it. */
async function stopAt(page: Page): Promise<{ readonly stop: string | null; readonly faults: string[] }> {
  return page.evaluate(() => {
    const e = document.activeElement;
    if (e === null || e === document.body) return { stop: null, faults: [] };
    const marked =
      e instanceof HTMLInputElement && e.type === "radio"
        ? document.querySelector(`input[type=radio][name="${CSS.escape(e.name)}"][data-stop]`)
        : e;
    const drawn = (of: Element | null) => {
      if (of === null) return false;
      const { outlineStyle, outlineWidth, outlineColor } = getComputedStyle(of);
      const seen = !/^transparent$|, 0\)$|\/ 0\)$/u.test(outlineColor);
      return outlineStyle !== "none" && parseFloat(outlineWidth) >= 2 && seen;
    };
    const box = e.getBoundingClientRect();
    const within = (value: number, size: number) => Math.min(Math.max(value, 0), size - 1);
    const over = document.elementFromPoint(
      within(box.left + box.width / 2, innerWidth),
      within(box.top + Math.min(box.height / 2, 20), innerHeight),
    );
    const faults: string[] = [];
    // Drawn on it, or round the box it's in (the number's, a photo's).
    if (!drawn(e) && !drawn(e.parentElement)) faults.push("its focus isn't drawn");
    if (box.bottom <= 0 || box.top >= innerHeight) faults.push("out of view");
    if (over !== null && !e.contains(over) && !over.contains(e) && e.closest("label")?.contains(over) !== true) {
      faults.push(`covered by ${over.tagName.toLowerCase()}.${over.className}`);
    }
    return { stop: marked?.getAttribute("data-stop") ?? "unmarked", faults };
  });
}

for (const shown of PAGES) {
  test(`${shown.path}, whole: its weight, each size, and the keyboard`, async ({ page, context }) => {
    if (shown.signedOut !== true) await plant(context, "__Host-mb_session", studioSession());
    await mock(context, shown.choices ?? {});
    const weight = weighed(page);
    await page.goto(shown.path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(shown.heading);
    // The menu's areas come with the roles, and some buttons with the scripts.
    await page.waitForLoadState("networkidle");
    const weighs = await weight();
    for (const kind of ["document", "stylesheet", "font", "script"] as const) {
      expect(weighs[kind], `${kind}, in kilobytes`).toBeLessThan(BUDGET[kind]);
    }
    for (const { name, width, text } of SIZES) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate((scale) => {
        document.documentElement.style.fontSize = `${String(scale * 100)}%`;
      }, text);
      expect(await faultsOf(page), name).toEqual([]);
      // Its folded parts, one at a time, each with those inside it, as the page lets them open.
      const opened = async (folds: Locator, at: string): Promise<void> => {
        for (let fold = 0; fold < (await folds.count()); fold += 1) {
          const part = folds.nth(fold);
          if (!(await part.isVisible()) || (await part.getAttribute("open")) !== null) continue;
          const line = part.locator("> summary");
          const where = `${at}${String(fold + 1)}`;
          await line.click();
          await expect(part).toHaveAttribute("open");
          expect(await faultsOf(page), `${where} open`).toEqual([]);
          await opened(part.locator("details"), `${where}.`);
          await line.click();
          await expect(part).not.toHaveAttribute("open");
        }
      };
      await opened(page.locator("main details:not(details details)"), `${name}, part `);
      if (name !== "1280" && name !== "320") continue;
      const stops = await markStops(page);
      const reached: string[] = [];
      for (let press = 0; press < stops; press += 1) {
        await page.keyboard.press("Tab");
        const { stop, faults } = await stopAt(page);
        expect(faults, `${name}, stop ${String(stop)}`).toEqual([]);
        reached.push(String(stop));
      }
      expect(reached, name).toEqual(Array.from({ length: stops }, (_, i) => String(i)));
      await page.evaluate(() => {
        for (const e of document.querySelectorAll("[data-stop]")) e.removeAttribute("data-stop");
      });
    }
  });
}

/** Addresses that only lead to the first of their pages (src/areas.ts). */
const LEAD_ON = ["/assistance", "/assistance/marche", "/assistance/signalements", "/finances", "/reglages"];

test("every page of Studio is one of these", () => {
  const app = new URL("../app/", import.meta.url);
  const routes = readdirSync(app, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith("/page.tsx"))
    .map(
      (file) =>
        `/${file
          .split("/")
          .slice(0, -1)
          .filter((part) => !part.startsWith("("))
          .join("/")}`,
    );
  // A route's `[id]` stands for any one part, but a page with that very name comes first, as in Next.
  const shape = (route: string) => new RegExp(`^${route.replaceAll(/\[[^\]]+\]/gu, "[^/]+")}$`, "u");
  const byName = routes.toSorted((a, b) => a.split("[").length - b.split("[").length);
  const opened = new Set(
    PAGES.map(({ path }) => {
      const [address = ""] = path.split("?");
      return byName.find((route) => shape(route).test(address)) ?? `none: ${address}`;
    }),
  );
  expect([...opened].toSorted()).toEqual(routes.filter((route) => !LEAD_ON.includes(route)).toSorted());
});
