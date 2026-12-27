import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vitest";

import { ownPage } from "./asked.ts";

test("one of Studio's own pages is kept whole, with what it was asked to show", () => {
  for (const address of [
    "/a-traiter",
    "/finances/paiements/pay_1",
    "/catalogue/produits?etat=published&q=riz%20local",
    "/reglages/fonctions?apercu=requests%3Azone%3Azone_pissy%3Aoff",
  ]) {
    expect(ownPage(address), address).toBe(address);
  }
});

test("Next's own mark on an address isn't kept", () => {
  expect(ownPage("/finances?_rsc=1abc")).toBe("/finances");
  expect(ownPage("/finances?page=2&_rsc=1abc")).toBe("/finances?page=2");
});

test("an address a browser would read as another site's is no page of Studio's", () => {
  for (const address of [
    "//ailleurs.example/a",
    "/\\ailleurs.example",
    "\\\\ailleurs.example",
    "/.//ailleurs.example",
    "/a/..//ailleurs.example",
    "/%2e//ailleurs.example",
    "https://ailleurs.example/a-traiter",
    "javascript:alert(1)",
    "a-traiter",
    "",
    "/\t/ailleurs.example",
    "/a\n",
  ]) {
    expect(ownPage(address), JSON.stringify(address)).toBeNull();
  }
});

test("the sign-in, the way out, a file and an address longer than any page's aren't pages to come back to", () => {
  for (const address of [
    "/",
    "/?a=1",
    "/connexion",
    "/connexion?motif=fin",
    "/deconnexion",
    "/%64econnexion",
    "/a%zz",
    "/apple-touch-icon.png",
  ]) {
    expect(ownPage(address), address).toBeNull();
  }
  expect(ownPage(`/catalogue/produits?q=${"a".repeat(1500)}`)).toBeNull();
});

// A link from another site opens a page for someone signed in (proxy.ts `reopen`), so an address that acts as
// it's opened must be left out there, as the way out is. A page's own reading decides nothing.
test("the way out is the only address of Studio's that acts as it's opened, and it's never opened again", () => {
  const app = join(import.meta.dirname, "../app");
  const acting = readdirSync(app, { recursive: true, encoding: "utf8" })
    .filter((file) => /(^|\/)route\.tsx?$/u.test(file))
    .filter((file) => /export (async )?(function|const) GET\b/u.test(readFileSync(join(app, file), "utf8")));
  expect(acting).toEqual(["deconnexion/route.ts"]);
  expect(ownPage("/deconnexion?motif=session")).toBeNull();
});
