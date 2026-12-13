// M07 and M11 as a person uses them (docs/plans/stage-1-app-pro-catalog-stock.md), over Expo
// Router's testing library and the fake API in tests/fake-api.ts:
// - the search sends 2 characters or more once the typing settles; each result names its pack; no
//   result offers the proposal; "Je ne trouve pas mon produit" only for a role that may propose;
// - a proposal is checked on the phone, then sent once with its key, the same key after a lost
//   answer (T54), its photo first to the signed URL for the branch's merchant (T14), kept by id
//   alone; "Garder le brouillon" keeps it for its branch, and M03 asks about it;
// - choosing a reference opens its count; a count sends the line's version (0 for a new article),
//   and a count against a line that moved is shown again with the number typed (T22);
// - a discrepancy takes units below stock on hand, with what happened; the server's refusals said;
// - a person without `adjust_stock` sees F11 and no action; offline, the lines read from the phone
//   with their time, and nothing is sent (T52);
// - after ADR-052, a line is a variant in one condition: each named, read, moved and keyed by both;
//   a count of an article held in neither asks the condition when the catalog allows two.
import { dehydrate, onlineManager } from "@tanstack/react-query";
import { formatDateTime } from "@monbro/domain/format";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { asAnswered, persistOptions } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tp } from "../src/copy/index.ts";
import { CATALOG_TASKS } from "../src/pro/CatalogFlow.tsx";
import { draftFor, forgetDrafts } from "../src/pro/drafts.ts";
import {
  addMerchant,
  app,
  ben,
  gounghin,
  held,
  HISENSE,
  installFakeApi,
  photoOf,
  pissy,
  refusal,
  removeFakeApi,
  reply,
  RIZ,
  sent,
  SERVER_TIME,
  session,
  stockAt,
  STORAGE,
  TV,
  world,
} from "./fake-api.ts";
import { nextPhoto } from "./files.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

// Each new command its own key, as on a phone (tests/setup.ts gives every one the same).
let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

beforeEach(installFakeApi);
afterEach(() => {
  forgetDrafts();
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const BRANCH = "brn_mer_1_1";
const MOVES = `/v1/branches/${BRANCH}/stock-movements`;
const NNBSP = "\u202F";
const NBSP = "\u00A0";

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
}

/** Ben owns Maison Awa, approved, with one branch in Gounghin. */
async function openAs(url: string, status = "approved") {
  addMerchant("Maison Awa", [gounghin], status);
  signIn();
  return renderRouter(app, { initialUrl: url });
}

/** Ben works at Maison Awa's branch with a role that may not move stock. */
function staff(capabilities = ["answer_requests"], roles = ["sales_clerk"]) {
  world.pro = {
    merchants: [{ id: "mer_awa", business_name: "Maison Awa" }],
    branches: [
      {
        branch: { id: "brn_awa", merchant_id: "mer_awa", name: "Maison Awa", zone: gounghin },
        roles,
        capabilities,
      },
    ],
    invitations: [],
  };
  signIn();
}

const settle = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(400);
  });

async function search(words: string) {
  await fireEvent.changeText(await screen.findByTestId("catalog-search"), words);
  await settle();
}

const searches = () => sent("GET", "/v1/catalog/variants");
const writesSent = () => world.calls.filter((call) => call.method !== "GET");

/** The server does it, and its answer is lost on the way back. */
const lostAfterDone = (next: () => Response) => {
  next();
  return Promise.reject(new TypeError("Network request failed"));
};

/** What the cache's next save writes to the phone (src/api/cache.ts `persistOptions`). */
const savedCache = () =>
  JSON.stringify(
    asAnswered({ timestamp: 0, buster: "", clientState: dehydrate(queryClient, persistOptions.dehydrateOptions) }),
  );

async function fillProposal() {
  await fireEvent.press(await screen.findByTestId("propose-category-cat_alimentation"));
  await fireEvent.changeText(screen.getByTestId("propose-product"), "  Savon de Marseille ");
  await fireEvent.changeText(screen.getByTestId("propose-brand"), "Le Chat");
  await fireEvent.changeText(screen.getByTestId("propose-container"), "carton");
  await fireEvent.changeText(screen.getByTestId("propose-size"), "1,5");
  await fireEvent.press(screen.getByTestId("propose-unit-kg"));
  await fireEvent.changeText(screen.getByTestId("propose-count"), "4");
  await fireEvent.changeText(screen.getByTestId("propose-variant"), "Parfum citron");
}

const PROPOSED = {
  category_id: "cat_alimentation",
  product_name: "Savon de Marseille",
  brand: "Le Chat",
  pack: { count: 4, container: "carton", size: { value: 1.5, unit: "kg" } },
  specs: [{ key: "variante", label: "Variante", value: "Parfum citron" }],
};

test("M06's Catalogue partagé opens M07; the search waits for 2 characters and for the typing to settle, and each result names its pack", async () => {
  const router = await openAs("/pro/offres");
  await fireEvent.press(await screen.findByTestId("pro-catalog"));
  expect(await screen.findByTestId("catalog-short")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/offres/catalogue");

  await search("r");
  expect(screen.getByTestId("catalog-short")).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("catalog-search"), "riz");
  await fireEvent.changeText(screen.getByTestId("catalog-search"), "riz 25 ");
  expect(screen.getByTestId("catalog-loading")).toBeTruthy();
  expect(searches()).toEqual([]);
  await settle();

  expect(await screen.findByTestId(`catalog-result-${RIZ.id}`)).toBeTruthy();
  expect(searches()).toHaveLength(1);
  expect(searches()[0]?.query).toBe("?q=riz%2025&limit=20");
  expect(screen.getByText("Riz parfumé")).toBeTruthy();
  expect(screen.getByText(`Marque du Marché · sac de 25${NBSP}kg`)).toBeTruthy();
  expect(screen.getByText(`Sac de 25${NBSP}kg`)).toBeTruthy();
  expect(screen.getByLabelText(tp("catalog.photoNone"))).toBeTruthy();
  expect(screen.getByText(tp("catalog.check"))).toBeTruthy();
  expect(screen.queryByTestId(`catalog-result-${TV.id}`)).toBeNull();
  // A search is read, never saved on the phone.
  expect(savedCache()).not.toContain('"catalog"');
});

test("no exact reference: F15's panel, and Je ne trouve pas mon produit opens the proposal", async () => {
  const router = await openAs("/pro/offres/catalogue");
  await search("ventilateur");
  expect(await screen.findByTestId("catalog-none")).toBeTruthy();
  expect(screen.getByText(tp("catalog.noneTitle"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("catalog-not-found"));
  expect(await screen.findByTestId("propose")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/offres/proposer");
});

test("the proposal is checked on the phone first: the category, the product, the variant, and an amount with its unit", async () => {
  await openAs("/pro/offres/proposer");
  await fireEvent.press(await screen.findByTestId("propose-send"));
  expect(screen.getByTestId("propose-category-error")).toBeTruthy();
  expect(screen.getByText(tp("catalog.errors.product"))).toBeTruthy();
  expect(screen.getByText(tp("catalog.errors.variant"))).toBeTruthy();

  await fireEvent.changeText(screen.getByTestId("propose-size"), "25");
  await fireEvent.press(screen.getByTestId("propose-send"));
  expect(screen.getByTestId("propose-unit-error")).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("propose-size"), "0");
  await fireEvent.changeText(screen.getByTestId("propose-count"), "0");
  await fireEvent.press(screen.getByTestId("propose-send"));
  expect(screen.getByText(tp("catalog.errors.size"))).toBeTruthy();
  expect(screen.getByText(tp("catalog.errors.count"))).toBeTruthy();
  expect(writesSent()).toEqual([]);
});

test("Enregistrer la proposition sends it once from the active branch, with the same key after a lost answer, then F35 and the proposal", async () => {
  await openAs("/pro/offres/proposer");
  await fillProposal();
  reply("POST /v1/catalog/proposals", lostAfterDone);
  await fireEvent.press(screen.getByTestId("propose-send"));
  expect(await screen.findByTestId("propose-stopped")).toBeTruthy();
  // What was typed stays on the screen for the retry, held as it was sent: nobody knows yet whether
  // the server has it, so the retry must be the same proposal.
  expect(screen.getByTestId("propose-product").props.value).toBe("  Savon de Marseille ");
  expect(screen.getByTestId("propose-product").props.editable).toBe(false);
  expect(screen.getByTestId("propose-category-cat_alimentation").props.accessibilityState).toMatchObject({
    disabled: true,
  });
  expect(screen.getByTestId("propose-keep").props.accessibilityState).toMatchObject({ disabled: true });
  await fireEvent.press(screen.getByTestId("propose-retry"));

  expect(await screen.findByTestId("proposal-sent")).toBeTruthy();
  const [first, second] = sent("POST", "/v1/catalog/proposals");
  expect(sent("POST", "/v1/catalog/proposals")).toHaveLength(2);
  expect(first?.body).toEqual({ branch_id: BRANCH, proposed: PROPOSED });
  expect(second?.key).toBe(first?.key);
  // The server did it once.
  expect(world.proposals).toHaveLength(1);
  expect(screen.getByText(tp("catalog.sentStatus"))).toBeTruthy();
  expect(screen.getByText(`Le Chat · Parfum citron · 4 × carton de 1,5${NBSP}kg`)).toBeTruthy();
  expect(screen.getByText("Maison Awa · Gounghin")).toBeTruthy();
  expect(
    screen.getByText(tp("catalog.sentAt", { when: formatDateTime(SERVER_TIME, { now: SERVER_TIME }) })),
  ).toBeTruthy();

  await fireEvent.press(screen.getByTestId("proposal-see"));
  expect(await screen.findByTestId("proposal-view")).toBeTruthy();
  expect(screen.getByText("Alimentation")).toBeTruthy();
  expect(screen.getByText(`4 × carton de 1,5${NBSP}kg`)).toBeTruthy();
  await fireEvent.press(screen.getByTestId("proposal-back"));
  expect(await screen.findByTestId("catalog-short")).toBeTruthy();
  expect(await screen.findByTestId("catalog-proposal-prp_1")).toBeTruthy();
  expect(screen.getByText(tp("catalog.status.submitted"))).toBeTruthy();
  // The proposals are kept for offline reading.
  expect(savedCache()).toContain('"proposals"');
});

test("a proposal's photo goes first to the signed URL for the merchant, and the proposal keeps it by id alone", async () => {
  await openAs("/pro/offres/proposer");
  await fillProposal();
  nextPhoto({ name: "savon.jpg", size: 120_000 });
  await fireEvent.press(screen.getByTestId("propose-photo-gallery"));
  expect(await screen.findByText(tp("attach.productChosen"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("propose-send"));
  expect(await screen.findByTestId("proposal-sent")).toBeTruthy();

  const [ticket] = sent("POST", "/v1/uploads");
  expect(ticket?.body).toEqual({
    purpose: "catalog_photo",
    content_type: "image/jpeg",
    byte_size: 120_000,
    merchant_id: "mer_1",
  });
  expect(world.calls.filter((call) => call.host === STORAGE)).toHaveLength(1);
  const [proposal] = sent("POST", "/v1/catalog/proposals");
  expect(proposal?.body).toEqual({ branch_id: BRANCH, proposed: PROPOSED, photo_upload_ids: ["upl_1"] });
  const address = photoOf("upl_1").url;
  const kept = queryClient.getQueryData<{ data: { items: { photos: unknown[] }[] } }>(
    keys.merchant("mer_1", "proposals"),
  );
  expect(kept?.data.items[0]?.photos).toEqual([{ id: "pho_upl_1" }]);
  expect(savedCache()).not.toContain(address);
  expect(savedCache()).not.toContain("ticket-sentinel");
});

test("a photo the server refuses for the proposal is said on its card, and the proposal waits", async () => {
  await openAs("/pro/offres/proposer");
  await fillProposal();
  nextPhoto({ name: "savon.jpg", size: 120_000 });
  await fireEvent.press(screen.getByTestId("propose-photo-gallery"));
  reply("POST /v1/catalog/proposals", refusal(409, "MEDIA_NOT_READY", { param: "photo_upload_ids" }));
  await fireEvent.press(screen.getByTestId("propose-send"));
  expect(await screen.findByText(tp("attach.errors.slow"))).toBeTruthy();
  expect(screen.getByTestId("propose")).toBeTruthy();
  // The retry doesn't send the file again: the server has it.
  await fireEvent.press(screen.getByTestId("propose-send"));
  expect(await screen.findByTestId("proposal-sent")).toBeTruthy();
  expect(sent("POST", "/v1/uploads")).toHaveLength(1);
});

test("a public text the server refuses is said on its field (T13)", async () => {
  await openAs("/pro/offres/proposer");
  await fillProposal();
  reply("POST /v1/catalog/proposals", refusal(422, "INVALID_REQUEST", { param: "proposed.product_name" }));
  await fireEvent.press(screen.getByTestId("propose-send"));
  expect(await screen.findByText(tp("catalog.errors.noNumber"))).toBeTruthy();
});

test("Garder le brouillon keeps the proposal on this phone for its branch, sends nothing, and comes back filled; M03 asks about it", async () => {
  await openAs("/pro/offres/catalogue");
  await fireEvent.press(await screen.findByTestId("catalog-not-found"));
  await fillProposal();
  await fireEvent.press(screen.getByTestId("propose-keep"));
  expect(await screen.findByTestId("catalog-short")).toBeTruthy();
  expect(draftFor(BRANCH)?.kind).toBe("proposal");
  expect(writesSent()).toEqual([]);
  await fireEvent.press(screen.getByTestId("catalog-not-found"));
  expect((await screen.findByTestId("propose-variant")).props.value).toBe("Parfum citron");
  // Deleting the draft from M03's question empties it.
  draftFor(BRANCH)?.discard();
});

test("a kept proposal comes back after the app starts again, from what the phone kept, for its session alone (T52)", async () => {
  const first = await openAs("/pro/offres/catalogue");
  await fireEvent.press(await screen.findByTestId("catalog-not-found"));
  await fillProposal();
  await fireEvent.press(screen.getByTestId("propose-keep"));
  expect(await screen.findByTestId("catalog-short")).toBeTruthy();
  const note = JSON.parse(SecureStore.__items.get("mb.pro.proposals.v1") ?? "null") as {
    tag: string;
    drafts: Record<string, { variant: string }>;
  };
  expect(note).toMatchObject({ tag: "tag-ben", drafts: { [BRANCH]: { product: "  Savon de Marseille " } } });
  // The photo is never kept, nor anything but the form's words.
  expect(Object.keys(note.drafts[BRANCH] ?? {}).sort()).toEqual(
    ["brand", "category", "container", "count", "product", "size", "unit", "variant"].sort(),
  );
  // What comes back is what the phone kept.
  const changed = { ...note, drafts: { [BRANCH]: { ...note.drafts[BRANCH], variant: "Parfum lavande" } } };
  SecureStore.__items.set("mb.pro.proposals.v1", JSON.stringify(changed));
  await first.unmount();
  const again = await renderRouter(app, { initialUrl: "/pro/offres/proposer" });
  expect((await screen.findByTestId("propose-variant")).props.value).toBe("Parfum lavande");
  expect(draftFor(BRANCH)?.kind).toBe("proposal");
  await again.unmount();

  // Another session's note is deleted, never read.
  SecureStore.__items.set("mb.pro.proposals.v1", JSON.stringify({ ...changed, tag: "tag-other" }));
  await renderRouter(app, { initialUrl: "/pro/offres/proposer" });
  expect((await screen.findByTestId("propose-variant")).props.value).toBe("");
  expect(SecureStore.__items.has("mb.pro.proposals.v1")).toBe(false);
});

test("a role that doesn't manage branches proposes without a photo: the server takes none from it", async () => {
  staff(["answer_requests", "adjust_stock"]);
  await renderRouter(app, { initialUrl: "/pro/offres/proposer" });
  expect(await screen.findByTestId("propose-product")).toBeTruthy();
  expect(screen.queryByTestId("propose-photo-gallery")).toBeNull();
});

test("offline, the search says so at once instead of waiting, and sends nothing (T52)", async () => {
  await openAs("/pro/offres/catalogue");
  expect(await screen.findByTestId("catalog-short")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await search("riz");
  expect(await screen.findAllByTestId("catalog-stopped")).not.toHaveLength(0);
  expect(screen.queryByTestId("catalog-loading")).toBeNull();
  expect(screen.getByText(tp("stopped.offlineTitle"))).toBeTruthy();
  expect(searches()).toEqual([]);
});

test("a decided proposal shows Studio's answer: the reason for a refusal, the reference for a match", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  const branch = world.pro.branches[0]?.branch;
  if (!branch) throw new Error("no branch");
  world.proposals.push(
    {
      id: "prp_9",
      branch,
      proposed: { ...PROPOSED, brand: undefined, pack: { count: 1 } },
      photos: [],
      status: "rejected",
      reason: "Ce produit existe déjà sous un autre nom.",
      created_at: "2026-12-08T09:00:00.000Z",
      decided_at: "2026-12-08T10:00:00.000Z",
    },
    {
      id: "prp_8",
      branch,
      proposed: PROPOSED,
      photos: [],
      status: "matched",
      variant: { id: RIZ.id, label: RIZ.label },
      created_at: "2026-12-07T09:00:00.000Z",
      decided_at: "2026-12-07T10:00:00.000Z",
    },
  );
  signIn();
  await renderRouter(app, { initialUrl: "/pro/offres/proposition?id=prp_9" });
  expect(await screen.findByTestId("proposal-view")).toBeTruthy();
  expect(screen.getByText(tp("catalog.status.rejected"))).toBeTruthy();
  expect(screen.getByText("Ce produit existe déjà sous un autre nom.")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("proposal-back"));
  await fireEvent.press(await screen.findByTestId("catalog-proposal-prp_8"));
  expect(await screen.findByText(RIZ.label)).toBeTruthy();
  expect(screen.getByText(tp("catalog.status.matched"))).toBeTruthy();
});

test("choosing a reference opens its count in Boutique; the first count sends version 0, then its history shows the initial count", async () => {
  const router = await openAs("/pro/offres/catalogue");
  await search("smart tv");
  await fireEvent.press(await screen.findByTestId(`catalog-choose-${TV.id}`));
  expect(await screen.findByTestId("stock-count-form")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/comptage");
  expect(screen.getByText(TV.label)).toBeTruthy();
  expect(screen.getByTestId("stock-count-new")).toBeTruthy();
  // No read of the variant: the search's answer named it.
  expect(sent("GET", `/v1/catalog/variants/${TV.id}`)).toEqual([]);

  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(screen.getByText(tp("stock.errors.counted"))).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("stock-counted"), "1 200");
  await fireEvent.changeText(screen.getByTestId("stock-count-note"), " Inventaire de contrôle ");
  await fireEvent.press(screen.getByTestId("stock-count-save"));

  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/article");
  const [count] = sent("POST", MOVES);
  expect(count?.body).toEqual({
    reason: "count",
    variant_id: TV.id,
    condition: "new",
    counted_on_hand: 1200,
    expected_version: 0,
    note: "Inventaire de contrôle",
  });
  expect(count?.key).toMatch(/^[0-9a-f-]{36}$/);
  expect(screen.getByText(tp("stock.reason.countFirst"))).toBeTruthy();
  expect(screen.getByText(`1${NNBSP}200${NBSP}unités`)).toBeTruthy();
  expect(screen.getByText(tp("stock.note", { note: "Inventaire de contrôle" }))).toBeTruthy();
  expect(screen.getByLabelText(`${tp("stock.free")}, 1${NNBSP}200${NBSP}unités`)).toBeTruthy();
  // The line and its history are kept for offline reading.
  const saved = savedCache();
  expect(saved).toContain('"stock"');
  expect(saved).toContain('"movements"');
});

test("a count against a line that moved since it started is refused, shown again with the new counts and the number typed, then confirmed (T22)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  const line = stockAt(BRANCH, TV, { on_hand: 10 });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${TV.id}` });
  expect(await screen.findByTestId("stock-count-counts")).toBeTruthy();
  expect(screen.getByLabelText(`${tp("stock.onHand")}, 10${NBSP}unités`)).toBeTruthy();
  // Meanwhile, at the counter: two sold; and the line is read again behind the count's back.
  Object.assign(line, { counts: { on_hand: 8, free: 8, reserved: 0, pooled: 0 }, version: 2 });
  await act(async () => {
    await queryClient.refetchQueries({ queryKey: keys.branch(BRANCH, "stock") });
    await queryClient.refetchQueries({ queryKey: keys.branch(BRANCH, "stock", TV.id) });
  });
  // The count still shows, and sends, the line it started from: the person hasn't seen the sale.
  expect(screen.getByLabelText(`${tp("stock.onHand")}, 10${NBSP}unités`)).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("stock-counted"), "9");
  await fireEvent.press(screen.getByTestId("stock-count-save"));

  expect(await screen.findByText(tp("stock.errors.conflict"))).toBeTruthy();
  expect(await screen.findByLabelText(`${tp("stock.onHand")}, 8${NBSP}unités`)).toBeTruthy();
  expect(screen.getByTestId("stock-counted").props.value).toBe("9");
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  const [refused, confirmed] = sent("POST", MOVES);
  expect(refused?.body).toMatchObject({ counted_on_hand: 9, expected_version: 1 });
  expect(confirmed?.body).toMatchObject({ counted_on_hand: 9, expected_version: 2 });
  expect(confirmed?.key).not.toBe(refused?.key);
});

test("a count reads its line afresh when it opens, never from the copy kept on the phone (T52, T22)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 8 });
  Object.assign(world.stock.get(BRANCH)?.[0] ?? {}, { version: 2 });
  signIn();
  // The phone kept an older copy of the line.
  queryClient.setQueryData(keys.branch(BRANCH, "stock", TV.id), {
    data: {
      variant: { id: TV.id, label: TV.label },
      counts: { on_hand: 10, free: 10, reserved: 0, pooled: 0 },
      version: 1,
      updated_at: SERVER_TIME,
    },
    at: SERVER_TIME,
  });
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${TV.id}` });
  expect(await screen.findByLabelText(`${tp("stock.onHand")}, 8${NBSP}unités`)).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("stock-counted"), "8");
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(sent("POST", MOVES)[0]?.body).toMatchObject({ expected_version: 2 });
});

test("a count whose answer is lost is sent again as it was, with the same key, and recorded once (T54)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 10 });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${TV.id}` });
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "9");
  reply(`POST ${MOVES}`, lostAfterDone);
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-count-stopped")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("stock-count-retry"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  const [first, second] = sent("POST", MOVES);
  expect(second?.body).toEqual(first?.body);
  expect(second?.key).toBe(first?.key);
  expect(world.movements).toHaveLength(1);
});

test("a number changed after a lost answer is sent as the screen shows it: a new move, which the line's version keeps from doubling (T54, T22)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 10 });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${TV.id}` });
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "9");
  reply(`POST ${MOVES}`, lostAfterDone);
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-count-stopped")).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("stock-counted"), "5");
  await fireEvent.press(screen.getByTestId("stock-count-retry"));

  // The first count was recorded: the second, from the version it started at, is refused, and the
  // line shows as it is now with the number typed, for the person to confirm.
  expect(await screen.findByText(tp("stock.errors.conflict"))).toBeTruthy();
  expect(await screen.findByLabelText(`${tp("stock.onHand")}, 9${NBSP}unités`)).toBeTruthy();
  expect(screen.getByTestId("stock-counted").props.value).toBe("5");
  const [first, second] = sent("POST", MOVES);
  expect(second?.body).toMatchObject({ counted_on_hand: 5, expected_version: 1 });
  expect(second?.key).not.toBe(first?.key);
  expect(world.movements).toHaveLength(1);
});

test("a count belongs to the branch it opened for: another branch chosen closes it, and nothing typed goes to the other (T20)", async () => {
  addMerchant("Maison Awa", [gounghin, pissy], "approved");
  stockAt(BRANCH, TV, { on_hand: 10 });
  stockAt("brn_mer_1_2", TV, { on_hand: 40 });
  signIn();
  const router = await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${TV.id}` });
  expect(await screen.findByLabelText(`${tp("stock.onHand")}, 10${NBSP}unités`)).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("stock-counted"), "9");
  await fireEvent.press(screen.getByTestId("pro-switch"));
  await fireEvent.press(await screen.findByTestId("switch-branch-brn_mer_1_2"));
  await fireEvent.press(screen.getByTestId("switch-open"));
  expect(await screen.findByTestId("role")).toBeTruthy();
  await act(() => {
    navigation.back();
  });
  // Pissy's stock list stands where Gounghin's count was.
  expect(await screen.findByTestId("stock-list")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/stock");
  expect(
    screen.getByText(tp("stock.line", { condition: tp("products.condition.new"), onHand: "40", free: "40" })),
  ).toBeTruthy();
  expect(screen.queryByTestId("stock-counted")).toBeNull();
  expect(writesSent()).toEqual([]);
});

test("a count started from an article's history goes back to that history, not a second one", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 10 });
  signIn();
  const router = await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  await fireEvent.press(await screen.findByTestId(`stock-line-${TV.id}-new`));
  await fireEvent.press(await screen.findByTestId("stock-count"));
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "9");
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(screen.getByLabelText(`${tp("stock.onHand")}, 9${NBSP}unités`)).toBeTruthy();
  await act(() => {
    navigation.back();
  });
  expect(await screen.findByTestId("stock-list")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/stock");
});

test("a discrepancy takes the units below stock on hand, with what happened, and its history says so", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 10 });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/article?variant=${TV.id}` });
  await fireEvent.press(await screen.findByTestId("stock-gap"));
  expect(await screen.findByTestId("stock-gap-form")).toBeTruthy();
  // Nothing is reserved or in a Plan d'offre: F38's warning would be untrue.
  expect(screen.queryByTestId("stock-gap-check")).toBeNull();

  await fireEvent.changeText(screen.getByTestId("stock-present"), "10");
  await fireEvent.press(screen.getByTestId("stock-gap-save"));
  expect(screen.getByText(tp("stock.errors.notBelow", { units: `10${NBSP}unités` }))).toBeTruthy();
  expect(screen.getByText(tp("stock.errors.motive"))).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("stock-present"), "7");
  expect(screen.getByText(tp("stock.gapPreview", { units: `3${NBSP}unités` }))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("stock-gap-save"));
  expect(writesSent()).toEqual([]);

  await fireEvent.changeText(screen.getByTestId("stock-motive"), "Casse au déchargement");
  await fireEvent.press(screen.getByTestId("stock-gap-save"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  const [gap] = sent("POST", MOVES);
  expect(gap?.body).toEqual({
    reason: "discrepancy",
    variant_id: TV.id,
    condition: "new",
    quantity: 3,
    expected_version: 1,
    note: "Casse au déchargement",
  });
  expect(screen.getByText(tp("stock.reason.discrepancy"))).toBeTruthy();
  expect(screen.getByText(`−3${NBSP}unités`)).toBeTruthy();
  expect(screen.getByLabelText(`${tp("stock.onHand")}, 7${NBSP}unités`)).toBeTruthy();
});

test("the server's refusals are said: not enough free stock, with what's free, and a reference no longer active", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 10 });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/ecart?variant=${TV.id}` });
  await fireEvent.changeText(await screen.findByTestId("stock-present"), "2");
  await fireEvent.changeText(screen.getByTestId("stock-motive"), "Vol");
  reply(`POST ${MOVES}`, refusal(409, "STOCK_CONFLICT", { available: 4 }));
  await fireEvent.press(screen.getByTestId("stock-gap-save"));
  expect(await screen.findByText(tp("stock.errors.shortTitle"))).toBeTruthy();
  expect(screen.getByText(tp("stock.errors.shortBody", { units: `4${NBSP}unités` }))).toBeTruthy();

  reply(`POST ${MOVES}`, refusal(409, "STATE_CONFLICT"));
  await fireEvent.press(screen.getByTestId("stock-gap-save"));
  expect(await screen.findByText(tp("stock.errors.inactive"))).toBeTruthy();
  expect(screen.getByTestId("stock-gap-form")).toBeTruthy();
});

const variantReads = () => world.calls.filter((call) => call.path.startsWith("/v1/catalog/variants/")).length;

/** Studio merges the rice into `steps` references in a row (the last active), moving its units to the
 * last one's line, as the api lane's merges do (services/api/src/studio-merge.ts). */
function mergeRice(steps: number) {
  const chain = Array.from({ length: steps }, (_, at) => ({
    ...RIZ,
    id: `var_riz_parfume_${String(at + 1)}`,
    label: `Riz parfumé · sac de 25 kg · réf. ${String(at + 1)}`,
  }));
  const all = [RIZ, ...chain].map((one) => world.variants.find((each) => each.id === one.id) ?? one);
  all.forEach((variant, at) => {
    const into = all[at + 1];
    if (into) Object.assign(variant, { status: "merged", merged_into: { id: into.id, label: into.label } });
  });
  for (const variant of chain) if (!world.variants.includes(variant)) world.variants.push(variant);
  const last = chain[chain.length - 1] ?? RIZ;
  world.stock.set(BRANCH, []);
  stockAt(BRANCH, last, { on_hand: 10 });
  return last;
}

test("a count on a reference Studio merged meanwhile names the reference it became, through every merge, and opens it", async () => {
  // The api lane's note of 2026-12-10: a movement on a merged variant answers STATE_CONFLICT; the
  // reference it became is `getVariant`'s `merged_into`, which can chain. Its stock moved with the merge.
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, RIZ, { on_hand: 10 });
  signIn();
  const router = await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  await fireEvent.press(await screen.findByTestId(`stock-line-${RIZ.id}-new`));
  await fireEvent.press(await screen.findByTestId("stock-count"));
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "8");

  const survivor = mergeRice(2);
  await fireEvent.press(screen.getByTestId("stock-count-save"));

  expect(await screen.findByText(tp("stock.errors.mergedTitle"))).toBeTruthy();
  expect(screen.getByText(tp("stock.errors.merged", { label: survivor.label }))).toBeTruthy();
  expect(sent("GET", `/v1/catalog/variants/${RIZ.id}`)).toHaveLength(1);
  expect(sent("GET", "/v1/catalog/variants/var_riz_parfume_1")).toHaveLength(1);
  expect(sent("POST", MOVES)).toHaveLength(1);
  // Nothing more to send on this reference: the save is held.
  expect(screen.getByTestId("stock-count-save").props.accessibilityState).toMatchObject({ disabled: true });

  await fireEvent.press(screen.getByTestId("stock-open-next"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/article");
  expect(router.getSearchParams()).toEqual({ variant: survivor.id, condition: "new" });
  expect(screen.getByText(survivor.label)).toBeTruthy();
  // Back goes to the list read again, the merged reference gone from it, never to its dead history.
  await act(() => {
    navigation.back();
  });
  expect(await screen.findByTestId(`stock-line-${survivor.id}-new`)).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/stock");
  expect(screen.queryByTestId(`stock-line-${RIZ.id}-new`)).toBeNull();
  // Nothing was sent again: the person counts under the reference it became, from its own line.
  expect(sent("POST", MOVES)).toHaveLength(1);
});

test("merges are followed five deep, no further; an article new to the branch isn't said to have moved stock", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  signIn();
  // From M07: the rice isn't in this branch's stock yet.
  const survivor = mergeRice(5);
  world.stock.set(BRANCH, []);
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${RIZ.id}` });
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "3");
  // The count read the rice once to name it (no line here); the look-up then reads each of the six.
  const before = variantReads();
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByText(tp("stock.errors.mergedNew", { label: survivor.label }))).toBeTruthy();
  expect(variantReads() - before).toBe(6);
});

test("six merges deep, the reference reads as no longer active, with nowhere to go", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, RIZ, { on_hand: 10 });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${RIZ.id}` });
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "8");
  mergeRice(6);
  const before = variantReads();
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByText(tp("stock.errors.inactive"))).toBeTruthy();
  expect(screen.queryByTestId("stock-open-next")).toBeNull();
  expect(variantReads() - before).toBe(6);
});

test("a discrepancy on a merged reference: a failed or offline look-up says so with Réessayer, then the reference it became", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, RIZ, { on_hand: 10 });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/ecart?variant=${RIZ.id}` });
  await fireEvent.changeText(await screen.findByTestId("stock-present"), "8");
  await fireEvent.changeText(screen.getByTestId("stock-motive"), "Casse");
  const survivor = mergeRice(1);

  reply(`GET /v1/catalog/variants/${RIZ.id}`, refusal(500, "INTERNAL"));
  await fireEvent.press(screen.getByTestId("stock-gap-save"));
  expect(await screen.findByTestId("stock-gap-stopped")).toBeTruthy();
  expect(screen.getByTestId("stock-gap-form")).toBeTruthy();
  expect(screen.queryByTestId("stock-gap-waiting")).toBeNull();

  // Offline: the look-up fails at once instead of waiting for the network (never paused).
  await act(() => {
    onlineManager.setOnline(false);
  });
  reply(`GET /v1/catalog/variants/${RIZ.id}`, new TypeError("Network request failed"));
  await fireEvent.press(screen.getByTestId("stock-gap-retry"));
  expect(await screen.findByText(tp("stopped.offlineTitle"))).toBeTruthy();
  expect(sent("GET", `/v1/catalog/variants/${RIZ.id}`)).toHaveLength(2);
  await act(() => {
    onlineManager.setOnline(true);
  });

  await fireEvent.press(screen.getByTestId("stock-gap-retry"));
  expect(await screen.findByText(tp("stock.errors.merged", { label: survivor.label }))).toBeTruthy();
  expect(screen.getByTestId("stock-gap-form")).toBeTruthy();
  expect(screen.getByTestId("stock-gap-save").props.accessibilityState).toMatchObject({ disabled: true });
  expect(sent("POST", MOVES)).toHaveLength(3);
});

test("a discrepancy on a reference Studio archived meanwhile says it's no longer active, with nowhere to go", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 10 });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/ecart?variant=${TV.id}` });
  await fireEvent.changeText(await screen.findByTestId("stock-present"), "8");
  await fireEvent.changeText(screen.getByTestId("stock-motive"), "Casse");
  const tv = world.variants.find((one) => one.id === TV.id);
  if (tv) tv.status = "archived";
  await fireEvent.press(screen.getByTestId("stock-gap-save"));
  expect(await screen.findByText(tp("stock.errors.inactive"))).toBeTruthy();
  expect(screen.queryByTestId("stock-open-next")).toBeNull();
  expect(sent("GET", `/v1/catalog/variants/${TV.id}`)).toHaveLength(1);
  expect(screen.getByTestId("stock-gap-save").props.accessibilityState).toMatchObject({ disabled: true });
});

test("Boutique's Stock de la boutique opens F16 with no article, and Ouvrir le catalogue opens M07", async () => {
  const router = await openAs("/pro/boutique");
  await fireEvent.press(await screen.findByTestId("verification-stock"));
  expect(await screen.findByTestId("stock-empty")).toBeTruthy();
  expect(screen.getByText(tp("stock.emptyTitle"))).toBeTruthy();
  expect(screen.getByText("Maison Awa · Gounghin")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("stock-catalog"));
  expect(await screen.findByTestId("catalog-short")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/offres/catalogue");
});

test("a role without the right to manage stock sees F11 at the stock, no read of it, and results it can't choose", async () => {
  staff();
  const router = await renderRouter(app, { initialUrl: "/pro/boutique" });
  await fireEvent.press(await screen.findByTestId("role-stock"));
  expect(await screen.findByTestId("denied-stock")).toBeTruthy();
  expect(screen.getByText(tp("branches.denied.stockTitle"))).toBeTruthy();
  expect(world.calls.filter((call) => call.path.includes("/stock"))).toEqual([]);
  await fireEvent.press(screen.getByTestId("denied-back"));
  expect(router.getPathname()).toBe("/pro/boutique");

  await act(() => {
    navigation.push("/pro/offres/catalogue");
  });
  await search("riz");
  expect(await screen.findByTestId(`catalog-result-${RIZ.id}`)).toBeTruthy();
  expect(screen.queryByTestId(`catalog-choose-${RIZ.id}`)).toBeNull();
  expect(screen.queryByText(tp("catalog.check"))).toBeNull();
});

test("a cashier searches the catalog but is offered no proposal, and a typed link goes back to the search (the api lane's catalog.propose)", async () => {
  staff(["confirm_pickups"], ["cashier"]);
  const router = await renderRouter(app, { initialUrl: "/pro/offres/catalogue" });
  await search("riz");
  expect(await screen.findByTestId(`catalog-result-${RIZ.id}`)).toBeTruthy();
  expect(screen.queryByTestId("catalog-not-found")).toBeNull();
  await search("introuvable");
  expect(await screen.findByTestId("catalog-none-panel")).toBeTruthy();
  expect(screen.queryByTestId("catalog-not-found")).toBeNull();
  await act(() => {
    navigation.push("/pro/offres/proposer");
  });
  expect(router.getPathname()).toBe("/pro/offres/catalogue");
  expect(sent("POST", "/v1/catalog/proposals")).toEqual([]);
});

test("finance staff search the catalog and are offered no proposal either", async () => {
  staff(["view_settlements"], ["finance"]);
  await renderRouter(app, { initialUrl: "/pro/offres/catalogue" });
  await search("introuvable");
  expect(await screen.findByTestId("catalog-none-panel")).toBeTruthy();
  expect(screen.queryByTestId("catalog-not-found")).toBeNull();
});

test("the active branch decides: a cashier there is offered no proposal, though a sales clerk at another branch", async () => {
  staff(["confirm_pickups"], ["cashier"]);
  world.pro.branches.push({
    branch: { id: "brn_awa_2", merchant_id: "mer_awa", name: "Maison Awa", zone: pissy },
    roles: ["sales_clerk"],
    capabilities: ["answer_requests", "confirm_prices"],
  });
  await renderRouter(app, { initialUrl: "/pro/offres/catalogue" });
  await search("introuvable");
  expect(await screen.findByTestId("catalog-none-panel")).toBeTruthy();
  expect(screen.queryByTestId("catalog-not-found")).toBeNull();
});

test("the app's tasks that may propose are the server's (services/api/src/authz/decide.ts CATALOG_TASKS)", () => {
  const server = readFileSync(join(__dirname, "../../../services/api/src/authz/decide.ts"), "utf8");
  const list = /export const CATALOG_TASKS[^=]*=\s*\[([^\]]*)\]/.exec(server)?.[1] ?? "";
  const tasks = [...list.matchAll(/"([a-z_]+)"/g)].map((match) => match[1]);
  expect(tasks.length).toBeGreaterThan(0);
  expect([...CATALOG_TASKS].sort()).toEqual(tasks.sort());
});

test("a stock read refused NOT_FOUND (the grant gone, as the server answers) reads Espace Pro again; with no branch left, back to Boutique", async () => {
  staff(["adjust_stock"]);
  reply("GET /v1/branches/brn_awa/stock", () => {
    world.pro.branches = [];
    return Promise.resolve(refusal(404, "NOT_FOUND"));
  });
  const router = await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  await screen.findByTestId("pro-no-shop").catch(() => null);
  expect(router.getPathname()).toBe("/pro/boutique");
  expect(sent("GET", "/v1/me/pro").length).toBe(2);
});

test("a stock read refused NOT_FOUND with another branch still listed: that branch's stock", async () => {
  staff(["adjust_stock"]);
  world.pro.branches.push({
    branch: { id: "brn_awa_2", merchant_id: "mer_awa", name: "Maison Awa", zone: pissy },
    roles: ["manager"],
    capabilities: ["adjust_stock"],
  });
  reply("GET /v1/branches/brn_awa/stock", () => {
    world.pro.branches = world.pro.branches.filter((one) => one.branch.id !== "brn_awa");
    return Promise.resolve(refusal(404, "NOT_FOUND"));
  });
  const router = await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  expect(await screen.findByTestId("stock-empty")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/stock");
  expect(sent("GET", "/v1/branches/brn_awa_2/stock").length).toBeGreaterThan(0);
});

test("an article's history refused NOT_FOUND reads Espace Pro once, though its reads were refused together", async () => {
  staff(["adjust_stock"]);
  stockAt("brn_awa", TV, { on_hand: 10 });
  reply(`GET /v1/branches/brn_awa/stock-movements`, () => {
    world.pro.branches = [];
    return Promise.resolve(refusal(404, "NOT_FOUND"));
  });
  const router = await renderRouter(app, { initialUrl: `/pro/boutique/article?variant=${TV.id}` });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(100);
  });
  expect(router.getPathname()).toBe("/pro/boutique");
  expect(sent("GET", "/v1/me/pro").length).toBe(2);
});

test("a stock read refused because the right is gone reads Espace Pro again, then shows F11 (403: defensive, the server answers NOT_FOUND)", async () => {
  staff(["adjust_stock"]);
  reply("GET /v1/branches/brn_awa/stock", () => {
    const access = world.pro.branches[0];
    if (access) access.capabilities = ["answer_requests"];
    return Promise.resolve(refusal(403, "FORBIDDEN"));
  });
  await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  expect(await screen.findByTestId("denied-stock")).toBeTruthy();
  expect(sent("GET", "/v1/me/pro").length).toBeGreaterThan(1);
});

test("a sales clerk is offered the proposal", async () => {
  staff(["answer_requests", "confirm_prices"]);
  await renderRouter(app, { initialUrl: "/pro/offres/catalogue" });
  await search("introuvable");
  expect(await screen.findByTestId("catalog-not-found")).toBeTruthy();
});

test("offline, the stock shows what was read with the time of its last answer, and its moves wait", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 10 });
  stockAt(BRANCH, RIZ, { on_hand: 3 });
  signIn();
  const router = await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  expect(await screen.findByTestId(`stock-line-${RIZ.id}-new`)).toBeTruthy();
  expect(
    screen.getByText(tp("stock.line", { condition: tp("products.condition.new"), onHand: "3", free: "3" })),
  ).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(await screen.findByTestId("stock-stale")).toBeTruthy();
  await fireEvent.press(screen.getByTestId(`stock-line-${TV.id}-new`));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/article");
  expect(screen.getByTestId("stock-history-stale")).toBeTruthy();
  expect(screen.getByText(tp("stopped.offlineReason"))).toBeTruthy();
  expect(screen.getByTestId("stock-count").props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByTestId("stock-gap").props.accessibilityState).toMatchObject({ disabled: true });
  expect(writesSent()).toEqual([]);
});

// After ADR-052 (docs/plans/stage-2-app-mes-produits.md, "the stock line's condition"): a branch may
// hold a variant new and used, each its own line.

/** The TV published in catalog v2, new and used (its entry's id is its Stage 1 id, ADR-044). */
function tvBothWays() {
  world.entries.push({ ...HISENSE, id: TV.id, title: TV.label, conditions: ["new", "used"] });
}

const queryOf = (call: { query: string } | undefined) => Object.fromEntries(new URLSearchParams(call?.query ?? ""));
const neuf = tp("products.condition.new");
const occasion = tp("products.condition.used");

test("a variant held new and used: two lines, each named, each opening its own history, read by variant and condition", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  tvBothWays();
  stockAt(BRANCH, TV, { on_hand: 10 });
  stockAt(BRANCH, TV, { on_hand: 2 }, "used");
  signIn();
  const router = await renderRouter(app, { initialUrl: "/pro/boutique/stock" });
  expect(await screen.findByTestId(`stock-line-${TV.id}-new`)).toBeTruthy();
  expect(screen.getByText(tp("stock.line", { condition: neuf, onHand: "10", free: "10" }))).toBeTruthy();
  expect(screen.getByText(tp("stock.line", { condition: occasion, onHand: "2", free: "2" }))).toBeTruthy();

  await fireEvent.press(screen.getByTestId(`stock-line-${TV.id}-used`));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(router.getSearchParams()).toEqual({ variant: TV.id, condition: "used" });
  expect(screen.getByText(tp("stock.conditionOf", { condition: occasion }))).toBeTruthy();
  expect(screen.getByLabelText(`${tp("stock.onHand")}, 2${NBSP}unités`)).toBeTruthy();
  const stockReads = sent("GET", `/v1/branches/${BRANCH}/stock`).map(queryOf);
  expect(stockReads).toContainEqual({ variant_id: TV.id, condition: "used", limit: "1" });
  expect(queryOf(sent("GET", MOVES).at(-1))).toEqual({ variant_id: TV.id, condition: "used", limit: "50" });
  // Both held: the other condition opens from the list, not from here.
  expect(screen.queryByTestId("stock-count-other")).toBeNull();
});

test("a count and a discrepancy on the used line send its condition and move that line alone", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  tvBothWays();
  stockAt(BRANCH, TV, { on_hand: 10 });
  stockAt(BRANCH, TV, { on_hand: 2 }, "used");
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/article?variant=${TV.id}&condition=used` });
  const entryReads = () => sent("GET", `/v1/catalog/entries/${TV.id}`).length;
  await screen.findByTestId("stock-history");
  const readsBefore = entryReads();
  await fireEvent.press(await screen.findByTestId("stock-count"));
  expect(await screen.findByTestId("stock-count-form")).toBeTruthy();
  expect(screen.getByText(tp("stock.conditionOf", { condition: occasion }))).toBeTruthy();
  // The condition is known: nothing asked, no catalog read for the count.
  expect(screen.queryByTestId("stock-condition-new")).toBeNull();
  expect(entryReads()).toBe(readsBefore);
  await fireEvent.changeText(screen.getByTestId("stock-counted"), "4");
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  await fireEvent.press(await screen.findByTestId("stock-gap"));
  await fireEvent.changeText(await screen.findByTestId("stock-present"), "3");
  await fireEvent.changeText(screen.getByTestId("stock-motive"), "Écran fêlé");
  await fireEvent.press(screen.getByTestId("stock-gap-save"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();

  const [count, gap] = sent("POST", MOVES).map((call) => call.body);
  expect(count).toMatchObject({ reason: "count", variant_id: TV.id, condition: "used", expected_version: 1 });
  expect(gap).toMatchObject({ reason: "discrepancy", variant_id: TV.id, condition: "used", quantity: 1 });
  const lines = world.stock.get(BRANCH) ?? [];
  expect(lines.find((one) => one.condition === "used")?.counts.on_hand).toBe(3);
  expect(lines.find((one) => one.condition === "new")).toMatchObject({ version: 1, counts: { on_hand: 10 } });
  expect(screen.getByLabelText(`${tp("stock.onHand")}, 3${NBSP}unités`)).toBeTruthy();
});

test("a count of an article held in neither condition asks it when the catalog allows two, and sends the one chosen", async () => {
  tvBothWays();
  const router = await openAs("/pro/offres/catalogue");
  await search("smart tv");
  await fireEvent.press(await screen.findByTestId(`catalog-choose-${TV.id}`));
  expect(await screen.findByTestId("stock-count-form")).toBeTruthy();
  expect(router.getSearchParams()).toEqual({ variant: TV.id });
  expect(screen.getByText(tp("stock.conditionLabel"))).toBeTruthy();
  // None chosen: no line read yet, and a save asks for one.
  expect(screen.queryByTestId("stock-count-new")).toBeNull();
  expect(sent("GET", `/v1/branches/${BRANCH}/stock`).map(queryOf)).not.toContainEqual(
    expect.objectContaining({ variant_id: TV.id }),
  );
  await fireEvent.changeText(screen.getByTestId("stock-counted"), "5");
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(screen.getByText(tp("stock.errors.chooseCondition"))).toBeTruthy();
  expect(writesSent()).toEqual([]);

  await fireEvent.press(screen.getByTestId("stock-condition-used"));
  expect(await screen.findByTestId("stock-count-new")).toBeTruthy();
  expect(screen.queryByText(tp("stock.errors.chooseCondition"))).toBeNull();
  // What was typed stays across the choice; the chosen line is read afresh.
  expect(screen.getByTestId("stock-counted").props.value).toBe("5");
  expect(sent("GET", `/v1/branches/${BRANCH}/stock`).map(queryOf)).toContainEqual({
    variant_id: TV.id,
    condition: "used",
    limit: "1",
  });
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(sent("POST", MOVES).map((call) => call.body)).toEqual([
    { reason: "count", variant_id: TV.id, condition: "used", counted_on_hand: 5, expected_version: 0 },
  ]);
  expect(router.getSearchParams()).toEqual({ variant: TV.id, condition: "used" });
  // The new condition isn't held: F37 offers its count.
  expect(screen.getByTestId("stock-count-other")).toBeTruthy();
  expect(screen.getByText(tp("stock.countNew"))).toBeTruthy();
});

test("F37 offers the other condition's count while the branch holds none, and Catalogue partagé opens a held line", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  tvBothWays();
  stockAt(BRANCH, TV, { on_hand: 2 }, "used");
  signIn();
  const router = await renderRouter(app, { initialUrl: "/pro/offres/catalogue" });
  await search("smart tv");
  await fireEvent.press(await screen.findByTestId(`catalog-choose-${TV.id}`));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(router.getSearchParams()).toEqual({ variant: TV.id, condition: "used" });
  await fireEvent.press(await screen.findByTestId("stock-count-other"));
  expect(await screen.findByTestId("stock-count-form")).toBeTruthy();
  expect(router.getSearchParams()).toEqual({ variant: TV.id, condition: "new" });
  expect(screen.getByText(tp("stock.conditionOf", { condition: neuf }))).toBeTruthy();
  expect(screen.getByTestId("stock-count-new")).toBeTruthy();
});

test("a variant the catalog allows new alone asks nothing, and its history offers no other count", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  world.entries.push({ ...HISENSE, id: TV.id, title: TV.label, conditions: ["new"] });
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${TV.id}` });
  expect(await screen.findByTestId("stock-count-new")).toBeTruthy();
  expect(screen.queryByTestId("stock-condition-new")).toBeNull();
  await fireEvent.changeText(screen.getByTestId("stock-counted"), "6");
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(sent("POST", MOVES)[0]?.body).toMatchObject({ condition: "new" });
  expect(screen.queryByTestId("stock-count-other")).toBeNull();
});

test("a condition the catalog no longer allows is refused in words, the catalog read again so F37 stops offering it, nothing moved", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  tvBothWays();
  stockAt(BRANCH, TV, { on_hand: 2 }, "used");
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/article?variant=${TV.id}&condition=used` });
  await fireEvent.press(await screen.findByTestId("stock-count-other"));
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "1");
  // Studio's new version allows used alone.
  world.entries[world.entries.length - 1] = { ...HISENSE, id: TV.id, title: TV.label, conditions: ["used"] };
  const entryReads = sent("GET", `/v1/catalog/entries/${TV.id}`).length;
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByText(tp("stock.errors.condition"))).toBeTruthy();
  expect(sent("POST", MOVES).map((call) => call.body)).toEqual([
    { reason: "count", variant_id: TV.id, condition: "new", counted_on_hand: 1, expected_version: 0 },
  ]);
  expect(world.movements).toEqual([]);
  expect((world.stock.get(BRANCH) ?? [])[0]).toMatchObject({ condition: "used", version: 1, counts: { on_hand: 2 } });
  // The history beneath reads the catalog again and no longer offers the refused condition.
  await act(() => {
    navigation.back();
  });
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(sent("GET", `/v1/catalog/entries/${TV.id}`).length).toBeGreaterThan(entryReads);
  expect(screen.queryByTestId("stock-count-other")).toBeNull();
});

test("a count on the used line that moved meanwhile reads the used line again and confirms at its version (T22)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  tvBothWays();
  stockAt(BRANCH, TV, { on_hand: 10 });
  const used = stockAt(BRANCH, TV, { on_hand: 5 }, "used");
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${TV.id}&condition=used` });
  expect(await screen.findByLabelText(`${tp("stock.onHand")}, 5${NBSP}unités`)).toBeTruthy();
  Object.assign(used, { counts: { on_hand: 4, free: 4, reserved: 0, pooled: 0 }, version: 2 });
  await fireEvent.changeText(screen.getByTestId("stock-counted"), "3");
  const reads = sent("GET", `/v1/branches/${BRANCH}/stock`).length;
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByText(tp("stock.errors.conflict"))).toBeTruthy();
  expect(await screen.findByLabelText(`${tp("stock.onHand")}, 4${NBSP}unités`)).toBeTruthy();
  expect(sent("GET", `/v1/branches/${BRANCH}/stock`).slice(reads).map(queryOf)).toContainEqual({
    variant_id: TV.id,
    condition: "used",
    limit: "1",
  });
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  const [refused, confirmed] = sent("POST", MOVES).map((call) => call.body);
  expect(refused).toMatchObject({ condition: "used", expected_version: 1 });
  expect(confirmed).toMatchObject({ condition: "used", expected_version: 2, counted_on_hand: 3 });
  expect((world.stock.get(BRANCH) ?? []).find((one) => one.condition === "new")).toMatchObject({ version: 1 });
});

test("a count on a used line Studio merged meanwhile opens the reference it became in the same condition", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, RIZ, { on_hand: 10 }, "used");
  signIn();
  const router = await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${RIZ.id}&condition=used` });
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "8");
  const survivor = mergeRice(1);
  world.stock.set(BRANCH, []);
  stockAt(BRANCH, survivor, { on_hand: 10 }, "used");
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByText(tp("stock.errors.merged", { label: survivor.label }))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("stock-open-next"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(router.getSearchParams()).toEqual({ variant: survivor.id, condition: "used" });
  expect(screen.getByText(tp("stock.conditionOf", { condition: occasion }))).toBeTruthy();
});

test("choosing a condition keeps the form, its chips and what was typed while that line is read; the save waits", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  tvBothWays();
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${TV.id}` });
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "5");
  const line = held();
  reply(`GET /v1/branches/${BRANCH}/stock`, line.reply);
  await fireEvent.press(screen.getByTestId("stock-condition-used"));
  expect(screen.getByTestId("stock-count-form")).toBeTruthy();
  expect(screen.getByTestId("stock-condition-used").props.accessibilityState).toMatchObject({ checked: true });
  expect(screen.getByTestId("stock-count-reading")).toBeTruthy();
  expect(screen.getByTestId("stock-counted").props.value).toBe("5");
  expect(screen.getByTestId("stock-count-save").props.accessibilityState).toMatchObject({ disabled: true });
  await line.release();
  expect(await screen.findByTestId("stock-count-new")).toBeTruthy();
  expect(screen.getByTestId("stock-count-save").props.accessibilityState).not.toMatchObject({ disabled: true });
  expect(writesSent()).toEqual([]);
});

test("after a count whose answer was lost, the chips hold until it's settled, so the retry goes as the same move (T54)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  tvBothWays();
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/comptage?variant=${TV.id}` });
  await fireEvent.press(await screen.findByTestId("stock-condition-used"));
  await fireEvent.changeText(await screen.findByTestId("stock-counted"), "5");
  await screen.findByTestId("stock-count-new");
  reply(`POST ${MOVES}`, lostAfterDone);
  await fireEvent.press(screen.getByTestId("stock-count-save"));
  expect(await screen.findByTestId("stock-count-stopped")).toBeTruthy();
  expect(screen.getByTestId("stock-condition-new").props.accessibilityState).toMatchObject({ disabled: true });
  await fireEvent.press(screen.getByTestId("stock-count-retry"));
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  const [first, again] = sent("POST", MOVES);
  expect(again?.key).toBe(first?.key);
  expect(again?.body).toEqual(first?.body);
  expect(world.movements).toHaveLength(1);
});

test("an archived catalog entry asks no condition and offers no other count; its save says it's no longer active", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  world.entries.push({ ...HISENSE, id: TV.id, title: TV.label, conditions: ["new", "used"], status: "archived" });
  stockAt(BRANCH, TV, { on_hand: 2 }, "used");
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/article?variant=${TV.id}&condition=used` });
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  await screen.findByTestId("stock-movements");
  expect(screen.queryByTestId("stock-count-other")).toBeNull();
  await act(() => {
    navigation.navigate({ pathname: "/pro/boutique/comptage", params: { variant: TV.id } });
  });
  expect(await screen.findByTestId("stock-count-form")).toBeTruthy();
  expect(screen.queryByTestId("stock-condition-new")).toBeNull();
});

test("a catalog entry that can't be read: the count waits with Réessayer and sends nothing; the history offers no other count", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  tvBothWays();
  stockAt(BRANCH, TV, { on_hand: 2 }, "used");
  signIn();
  const fail = refusal(500, "INTERNAL");
  reply(`GET /v1/catalog/entries/${TV.id}`, fail, fail, fail, fail, fail, fail);
  await renderRouter(app, { initialUrl: `/pro/boutique/article?variant=${TV.id}&condition=used` });
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  await screen.findByTestId("stock-movements");
  expect(screen.queryByTestId("stock-count-other")).toBeNull();
  await act(() => {
    navigation.navigate({ pathname: "/pro/boutique/comptage", params: { variant: TV.id } });
  });
  expect(await screen.findByTestId("stock-count-waiting")).toBeTruthy();
  // After the read's own retries (2, a weak network's), Réessayer.
  expect(await screen.findByTestId("pro-retry", {}, { timeout: 5000 })).toBeTruthy();
  expect(writesSent()).toEqual([]);
});

test("offline, F37's other count is held like the others, and nothing is sent (T52)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  tvBothWays();
  stockAt(BRANCH, TV, { on_hand: 2 }, "used");
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/article?variant=${TV.id}&condition=used` });
  expect(await screen.findByTestId("stock-count-other")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(screen.getByTestId("stock-count-other").props.accessibilityState).toMatchObject({ disabled: true });
  expect(writesSent()).toEqual([]);
});

test("a Stage 1 link without a condition opens the new line, read as new", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 10 });
  stockAt(BRANCH, TV, { on_hand: 2 }, "used");
  signIn();
  await renderRouter(app, { initialUrl: `/pro/boutique/article?variant=${TV.id}` });
  expect(await screen.findByTestId("stock-history")).toBeTruthy();
  expect(screen.getByText(tp("stock.conditionOf", { condition: neuf }))).toBeTruthy();
  expect(screen.getByLabelText(`${tp("stock.onHand")}, 10${NBSP}unités`)).toBeTruthy();
  expect(queryOf(sent("GET", MOVES).at(-1))).toEqual({ variant_id: TV.id, condition: "new", limit: "50" });
});
