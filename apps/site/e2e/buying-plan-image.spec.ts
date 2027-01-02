// W04's share image (spec §21; T4, T7, T9, T12, T16, T29) from the built site, as a messenger asks for it: the link's own
// tags, the picture of each state, and nothing where there's no plan to show. What the picture says is checked in
// src/buying-plan-image.test.ts; here each is kept to be looked at.
import { mkdirSync, writeFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

const API = "http://127.0.0.1:4120"; // playwright.config.ts API_PORT
const PLANTED = "PLANTED-by-the-visitor";
const MESSENGER = {
  "user-agent": "WhatsApp/2.23.20.0",
  cookie: `session=${PLANTED}`,
  referer: `https://wa.me/${PLANTED}`,
};

test("a Plan d'achat's link says what stays true: the product and who started it, no amount, no count, no invitation", async ({
  page,
}) => {
  await page.goto("/plan-achat/open");
  const tag = (property: string) => page.locator(`meta[property="${property}"]`);
  await expect(tag("og:title")).toHaveAttribute("content", "Smart TV 43 pouces · Plan d’achat lancé par Ben");
  await expect(tag("og:description")).toHaveAttribute(
    "content",
    "Un Plan d’achat réunit des acheteurs qui veulent le même produit. Chacun décide seul.",
  );
  await expect(tag("og:image")).toHaveAttribute("content", "http://localhost:3100/plan-achat/open/image");
  await expect(tag("og:image:type")).toHaveAttribute("content", "image/png");
  await expect(tag("og:image:width")).toHaveAttribute("content", "1200");
  await expect(tag("og:image:height")).toHaveAttribute("content", "630");
  await expect(tag("og:image:alt")).toHaveAttribute("content", /^Plan d’achat\s: Smart TV 43 pouces$/u);
  for (const id of ["open", "takes_nobody", "closed"]) {
    await page.goto(`/plan-achat/${id}`);
    const words = await page
      .locator("head meta, head title")
      .evaluateAll((all) => all.map((one) => `${one.getAttribute("content") ?? ""} ${one.textContent}`).join("\n"));
    expect(words, id).not.toMatch(/\sF\b|intéressé|proposition|souhaité|\d\s?000|[Rr]ejoin/u);
  }
  // Where the service is down, there's no image to promise, nor for a product its font can't write.
  for (const id of ["refused", "unwritable"]) {
    await page.goto(`/plan-achat/${id}`);
    await expect(tag("og:image"), id).toHaveCount(0);
  }
});

test("the image of each state: 1 200 by 630, light, made for this request and kept by nobody", async ({ request }) => {
  await fetch(`${API}/__test/reset`, { method: "POST" });
  mkdirSync("screens", { recursive: true });
  const pictures = [
    ["open", "plan"],
    ["no_offer_yet", "sans-proposition"],
    ["takes_nobody", "impossible-a-rejoindre"],
    ["closed", "cloture"],
    ["ended_long_ago", "sans-nom"],
    ["long_names", "noms-longs"],
    ["unwritable_name", "prenom-illisible"],
  ] as const;
  for (const [id, state] of pictures) {
    const response = await request.get(`/plan-achat/${id}/image`, { headers: MESSENGER });
    expect(response.status(), id).toBe(200);
    expect(response.headers(), id).toMatchObject({
      "content-type": "image/png",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex",
    });
    const picture = await response.body();
    expect([picture.readUInt32BE(16), picture.readUInt32BE(20)], id).toEqual([1200, 630]);
    expect(picture.length, id).toBeLessThan(300_000);
    writeFileSync(`screens/W04-image-${state}-1280.png`, picture);
  }
  // The API hears each plan's id, and nothing of who asked.
  const seen = (await (await fetch(`${API}/__test/seen`)).json()) as {
    method: string;
    path: string;
    headers: string[];
    values: string;
  }[];
  expect(seen).toHaveLength(pictures.length);
  for (const { method, path, headers, values } of seen) {
    expect(method).toBe("GET");
    expect(path).toMatch(/^\/v1\/buying-plans\/[a-z_]+$/u);
    expect(values).not.toContain(PLANTED);
    for (const name of ["cookie", "referer"]) expect(headers).not.toContain(name);
  }
});

test("no image for a plan the public can't see, whichever way, nor while the service is down (T7)", async ({
  request,
}) => {
  for (const id of ["inconnu", "removed", "a%2Fb", "x".repeat(65), "unwritable"]) {
    const response = await request.get(`/plan-achat/${id}/image`);
    expect(response.status(), id).toBe(404);
    expect((await response.body()).length, id).toBe(0);
    expect(response.headers()["cache-control"], id).toBe("no-store");
  }
  for (const id of ["refused", "closed_open", "said_removed"]) {
    const response = await request.get(`/plan-achat/${id}/image`);
    expect(response.status(), id).toBe(503);
    expect((await response.body()).length, id).toBe(0);
  }
});
