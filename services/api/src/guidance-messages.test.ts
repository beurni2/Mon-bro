import { describe, expect, it } from "vitest";
import { nothingFound } from "./guidance-messages.ts";

const FANS = { category: { id: "cat_fans" } };
const settled = (id: string) => ({ category: { id, confirmation_required: false } });
const waiting = (id: string) => ({ category: { id, confirmation_required: true } });
const step = (component: string) => ({ component, question: component, skippable: false });
const after = (terms: object, candidates: readonly unknown[] = [], component = "no_match") => ({
  terms,
  step: step(component),
  candidates,
});
const FOUND = { unmet: { categoryId: "cat_fans" } };

describe("nothingFound (ai §17; FQ94)", () => {
  it("counts words that brought a category nothing published answers in", () => {
    expect(nothingFound({}, FANS, after(settled("cat_fans")))).toEqual(FOUND);
    expect(nothingFound(settled("cat_tv"), FANS, after(settled("cat_fans")))).toEqual(FOUND);
    // A budget waits for its tap first; `no_match` follows, and a tap isn't a search.
    expect(nothingFound({}, FANS, after(settled("cat_fans"), [], "confirm_values"))).toEqual(FOUND);
  });
  it("counts nothing when a product is held or offered", () => {
    const held = { ...settled("cat_fans"), product: { entry_id: "cen_fan" } };
    expect(nothingFound({}, FANS, after(held))).toEqual({});
    expect(nothingFound({}, FANS, after(settled("cat_fans"), [{ entry_id: "cen_fan" }]))).toEqual({});
  });
  it("counts nothing while the category waits for a tap, or when the words couldn't change it", () => {
    expect(nothingFound({}, FANS, after(waiting("cat_fans")))).toEqual({});
    expect(nothingFound(settled("cat_tv"), FANS, after(settled("cat_tv")))).toEqual({});
  });
  it("counts nothing of words that bring no category, nor of the same one said again", () => {
    expect(nothingFound({}, {}, after({}))).toEqual({});
    expect(nothingFound(settled("cat_fans"), {}, after(settled("cat_fans")))).toEqual({});
    expect(nothingFound(settled("cat_fans"), FANS, after(settled("cat_fans")))).toEqual({});
  });
  it("leaves a step that offers the manual form to the catalog's own search, which the app makes by the same words", () => {
    for (const component of ["manual", "choose_values", "describe", "choose_category"])
      expect(nothingFound({}, FANS, after(settled("cat_fans"), [], component)), component).toEqual({});
  });
});
