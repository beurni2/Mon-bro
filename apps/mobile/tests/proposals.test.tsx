// M07 · a missing product proposed from Mes produits, and its review (cat §6.1, §6.2; slice 3b of
// docs/plans/stage-2-app-mes-produits.md), over Expo Router's testing library and the fake API in
// tests/fake-api.ts:
// - F11's "Mon produit n’est pas dans la liste" opens F12 with the search's words and subcategory;
//   the category's attributes come from its schema; the consent is sent only when ticked (cat §6.1);
// - one key for every retry of one proposal (T54); the server's refusals said on their field;
// - F12's close references open F06, then F07 to register one instead of proposing it;
// - the reference photo goes to the signed URL for the merchant alone, then by its id (T14, T15);
// - what's typed and not sent is there when F12 is opened again the same way, with a try left in doubt, in
//   memory only (T14, T52, T54); an answer to Studio too, for the request it answers;
// - "Garder le brouillon" keeps the form for its branch across a restart, a Stage 1 draft read in;
// - Mes produits lists this branch's proposals waiting, kept for offline reading (T52);
// - F14's answer and the withdrawal send the version read under their own keys; a proposal changed
//   meanwhile is said and read again (T54);
// - F15 shows the registration as Mes produits holds it; not registered, why, and the way to add it;
// - another branch's proposal reads without a command (T20).
import { dehydrate, onlineManager } from "@tanstack/react-query";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";

import { asAnswered, persistOptions } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { ownCard } from "../src/api/products.ts";
import { tp } from "../src/copy/index.ts";
import { discardDraft, draftKindsFor, forgetDrafts, registerDraft } from "../src/pro/drafts.ts";
import { cardOf, tooManyPro } from "../src/pro/ProductsFlow.tsx";
import { typedProposalKey } from "../src/pro/ProposalsFlow.tsx";
import { keepProposal, restoreProposals } from "../src/pro/proposalDrafts.ts";
import {
  addMerchant,
  app,
  ben,
  checked,
  gounghin,
  held,
  HISENSE,
  installFakeApi,
  photoOf,
  pissy,
  pressBack,
  refusal,
  registered,
  removeFakeApi,
  reply,
  sent,
  SERVER_TIME,
  session,
  STORAGE,
  TCL,
  world,
  type Branch,
  type Proposal,
  type Reply,
  fillCatalog,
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
const PROPOSALS = "/v1/catalog/proposals";
const NBSP = " ";
const DRAFTS = "mb.pro.proposals.v1";

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
}

/** Ben owns Maison Awa, approved, with one branch in Gounghin (or one per zone given). */
async function openAs(url: string, zones = [gounghin]) {
  addMerchant("Maison Awa", zones, "approved");
  signIn();
  return renderRouter(app, { initialUrl: url });
}

const settle = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(400);
  });

/** The writes that propose or register: M07's guided search opens a session of its own since
 * Stage 2A (refused here, where the fake's guidance is off), which proposes nothing, and
 * tests/pro-guide.test.tsx checks its writes. */
const writesSent = () =>
  world.calls.filter(
    (call) =>
      call.method !== "GET" &&
      !(call.method === "POST" && /^\/v1\/branches\/[^/]+\/product-guidance$/u.test(call.path)),
  );

/** The server does it, and its answer is lost on the way back. */
const lostAfterDone = (next: () => Response) => {
  next();
  return Promise.reject(new TypeError("Network request failed"));
};

const savedCache = () =>
  JSON.stringify(
    asAnswered({ timestamp: 0, buster: "", clientState: dehydrate(queryClient, persistOptions.dehydrateOptions) }),
  );

/** Chooses a picker's value (src/ui/Picker.tsx: the field, then its option). */
async function pick(id: string, value: string) {
  await fireEvent.press(await screen.findByTestId(id));
  await fireEvent.press(await screen.findByTestId(`${id}-${value}`));
}

/** F12 filled for a used 50-inch smart TV, in the televisions' category (tests/fake-api.ts TV_SCHEMA). */
async function fillTv({ consent = true } = {}) {
  await fireEvent.changeText(await screen.findByTestId("propose-product"), " Smart TV 50 pouces ");
  await fireEvent.changeText(screen.getByTestId("propose-model"), "50EX2");
  await fireEvent.changeText(screen.getByTestId("propose-brand"), "Écranor");
  await pick("propose-category", "cat_tv");
  await fireEvent.changeText(await screen.findByTestId("propose-attribute-ecran_pouces"), "50");
  await pick("propose-attribute-smart_tv", "true");
  await pick("propose-attribute-resolution", "uhd_4k");
  await fireEvent.press(screen.getByTestId("propose-condition-used"));
  if (consent) await fireEvent.press(screen.getByTestId("propose-consent"));
}

const TV_BODY = {
  branch_id: BRANCH,
  proposed: {
    category_id: "cat_tv",
    product_name: "Smart TV 50 pouces",
    brand: "Écranor",
    model: "50EX2",
    pack: { count: 1 },
    specs: [],
    attributes: [
      { type: "number", key: "ecran_pouces", value: 50 },
      { type: "boolean", key: "smart_tv", value: true },
      { type: "choice", key: "resolution", value: "uhd_4k" },
    ],
  },
  condition: "used",
  register_if_approved: true,
};

const ASKED = "Quelle est la référence exacte écrite au dos ?";

/** A proposal the branch made, as the server keeps it after slice 2d (api PR #133). */
function proposalAt(branch: Branch["ref"], more: Partial<Proposal> = {}): Proposal {
  const proposal: Proposal = {
    id: "cpr_tv",
    branch,
    proposed: {
      category_id: "cat_tv",
      product_name: "Smart TV 50 pouces",
      brand: "Écranor",
      pack: { count: 1 },
      specs: [],
      attributes: [
        { type: "number", key: "ecran_pouces", label: "Écran", display: `50${NBSP}pouces`, on_card: true, value: 50 },
      ],
    },
    photos: [],
    status: "needs_information",
    created_at: "2026-12-09T07:00:00.000Z",
    version: 2,
    condition: "new",
    consented_at: "2026-12-09T07:00:00.000Z",
    exchanges: [{ kind: "request", message: ASKED, at: "2026-12-09T07:30:00.000Z" }],
    ...more,
  };
  world.proposals.unshift(proposal);
  return proposal;
}

/** Studio's answer, so many days before the server's time. */
const daysAgo = (days: number) => new Date(Date.parse(SERVER_TIME) - days * 86_400_000).toISOString();

/** Ben's Maison Awa, with its proposal; the branches as addMerchant made them. */
function withProposal(more: Partial<Proposal> = {}, zones = [gounghin]) {
  const merchant = addMerchant("Maison Awa", zones, "approved");
  const [first] = merchant.branches;
  if (!first) throw new Error("no branch");
  const proposal = proposalAt(first, more);
  signIn();
  return { merchant, proposal };
}

const openProposal = (id = "cpr_tv") =>
  renderRouter(app, { initialUrl: `/pro/boutique/produits/proposition?id=${id}` });

test("F11's “not in the list” opens F12 with the search's words and subcategory; the category's attributes come from its schema", async () => {
  // More than a page of products: the search shows its filters.
  fillCatalog();
  const router = await openAs("/pro/boutique/produits/recherche");
  await fireEvent.changeText(await screen.findByTestId("products-search-field"), "Smart TV 50");
  await pick("products-subcategory", "cat_tv");
  await settle();
  await fireEvent.press(await screen.findByTestId("products-not-listed"));
  expect(await screen.findByTestId("propose")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/produits/proposer");
  expect(screen.getByTestId("propose-product").props.value).toBe("Smart TV 50");
  expect(screen.getByLabelText(`${tp("proposals.category")}, Électronique · Téléviseurs`)).toBeTruthy();
  expect(await screen.findByTestId("propose-attribute-ecran_pouces")).toBeTruthy();
  expect(screen.getByLabelText(`Résolution, ${tp("proposals.unknown")}`)).toBeTruthy();
  expect(screen.getByLabelText(`Smart TV, ${tp("proposals.unknown")}`)).toBeTruthy();
  expect(sent("GET", "/v1/categories/cat_tv/schema")).toHaveLength(1);
  // Nothing is ticked for the shop: the condition is "Neuf" until changed, the consent unticked.
  expect(checked("propose-condition-new")).toBe(true);
  expect(checked("propose-consent")).toBe(false);
  expect(writesSent()).toEqual([]);
});

test("a proposal is sent with its attributes, condition and consent; a lost answer is sent again with the same key and recorded once; F13 says it's in review", async () => {
  const router = await openAs("/pro/boutique/produits/proposer");
  await fillTv();
  reply(`POST ${PROPOSALS}`, lostAfterDone);
  await fireEvent.press(screen.getByTestId("propose-send"));
  expect(await screen.findByTestId("propose-stopped")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("propose-retry"));
  expect(await screen.findByTestId("proposal-sent")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/produits/proposition");

  const [first, again] = sent("POST", PROPOSALS);
  expect(first?.body).toEqual(TV_BODY);
  expect(first?.key).toMatch(/^[0-9a-f-]{36}$/);
  expect(again?.key).toBe(first?.key);
  expect(again?.body).toEqual(first?.body);
  expect(world.proposals).toHaveLength(1);

  expect(screen.getByText(tp("proposals.sent.body"))).toBeTruthy();
  expect(screen.getByLabelText(`Écran, 50${NBSP}pouces`)).toBeTruthy();
  expect(screen.getByLabelText(`Résolution, 4K`)).toBeTruthy();
  expect(screen.getByLabelText(`${tp("proposals.rows.condition")}, ${tp("products.condition.used")}`)).toBeTruthy();
  expect(screen.getByTestId("proposal-consent")).toHaveTextContent(tp("proposals.consentGiven"));

  // "Voir ma proposition": the proposal as it waits, with its withdrawal.
  await fireEvent.press(screen.getByTestId("proposal-see"));
  expect(await screen.findByTestId("proposal-view")).toBeTruthy();
  expect(screen.getByTestId("proposal-withdraw")).toBeTruthy();
  expect(screen.getByTestId("proposal-foot")).toHaveTextContent(tp("proposals.consentGiven"));
});

test("without the consent ticked, nothing asks the server to register it, and F13 says so", async () => {
  await openAs("/pro/boutique/produits/proposer");
  await fillTv({ consent: false });
  await fireEvent.press(screen.getByTestId("propose-send"));
  expect(await screen.findByTestId("proposal-sent")).toBeTruthy();
  expect(sent("POST", PROPOSALS)[0]?.body).not.toHaveProperty("register_if_approved");
  expect(screen.getByTestId("proposal-consent")).toHaveTextContent(tp("proposals.consentNone"));
});

test("F12 checks the name, the category and each number on the phone, and sends nothing until they're right", async () => {
  await openAs("/pro/boutique/produits/proposer");
  await fireEvent.press(await screen.findByTestId("propose-send"));
  expect(screen.getByText(tp("proposals.errors.name"))).toBeTruthy();
  expect(screen.getByTestId("propose-category-error")).toHaveTextContent(tp("proposals.errors.category"));
  await fireEvent.changeText(screen.getByTestId("propose-product"), "Smart TV");
  await pick("propose-category", "cat_tv");
  await fireEvent.changeText(await screen.findByTestId("propose-attribute-ecran_pouces"), "cinquante");
  await fireEvent.changeText(screen.getByTestId("propose-size"), "2,5");
  await fireEvent.press(screen.getByTestId("propose-send"));
  expect(screen.getByText(tp("proposals.errors.number"))).toBeTruthy();
  expect(screen.getByTestId("propose-unit-error")).toHaveTextContent(tp("catalog.errors.unit"));
  expect(writesSent()).toEqual([]);
  // Corrected, it goes, with the pack as typed.
  await fireEvent.changeText(screen.getByTestId("propose-attribute-ecran_pouces"), "50");
  await fireEvent.press(screen.getByTestId("propose-unit-kg"));
  await fireEvent.press(screen.getByTestId("propose-send"));
  expect(await screen.findByTestId("proposal-sent")).toBeTruthy();
  expect(sent("POST", PROPOSALS)[0]?.body).toMatchObject({
    proposed: { pack: { count: 1, size: { value: 2.5, unit: "kg" } } },
    condition: "new",
  });
});

test("a close reference already in Mes produits: « Mes produits » keeps the form under it, its words still there on Back (R06)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, HISENSE, { condition: "new" });
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/produits/proposer?nom=Smart%20TV&categorie=cat_tv" });
  await fireEvent.changeText(await screen.findByTestId("propose-model"), "50EX2");
  await settle();
  await fireEvent.press(await screen.findByTestId(`propose-near-choose-${HISENSE.id}`));
  await fireEvent.press(await screen.findByTestId("products-condition-new"));
  await fireEvent.press(await screen.findByTestId("products-variant-products"));
  expect(await screen.findByTestId("products")).toBeTruthy();
  await act(() => {
    navigation.back();
  });
  await act(() => {
    navigation.back();
  });
  expect((await screen.findByTestId("propose-model")).props.value).toBe("50EX2");
});

test("F12's close references are the variants found for the name in its category, each saying how it differs; choosing one opens F06, then F07 to register it", async () => {
  const router = await openAs("/pro/boutique/produits/proposer?nom=Smart%20TV&categorie=cat_tv");
  await fireEvent.changeText(await screen.findByTestId("propose-attribute-ecran_pouces"), "50");
  await settle();
  expect(await screen.findByTestId(`propose-near-${HISENSE.id}`)).toBeTruthy();
  expect(screen.getByTestId(`propose-near-${TCL.id}`)).toBeTruthy();
  expect(screen.getAllByText(tp("proposals.differs", { what: "écran 43 pouces" }))).toHaveLength(2);
  const searched = sent("GET", "/v1/catalog/entries").at(-1)?.query ?? "";
  expect(searched).toContain("q=Smart%20TV");
  expect(searched).toContain("category_id=cat_tv");

  await fireEvent.press(screen.getByTestId(`propose-near-choose-${HISENSE.id}`));
  expect(await screen.findByTestId("products-variant")).toBeTruthy();
  await fireEvent.press(await screen.findByTestId("products-condition-new"));
  await fireEvent.press(screen.getByTestId("products-variant-confirm"));
  expect(await screen.findByTestId("products-review-screen")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/produits/verifier");
  expect(sent("POST", PROPOSALS)).toEqual([]);
});

test("the reference photo goes to the signed URL for the merchant, alone; the proposal names it by id, and a retry doesn't send it again", async () => {
  await openAs("/pro/boutique/produits/proposer");
  await fillTv();
  nextPhoto({ name: "tele.jpg" });
  await fireEvent.press(screen.getByTestId("propose-photo-gallery"));
  expect(await screen.findByText(tp("attach.evidenceChosen"))).toBeTruthy();
  reply(`POST ${PROPOSALS}`, new TypeError("Network request failed"));
  await fireEvent.press(screen.getByTestId("propose-send"));
  expect(await screen.findByTestId("propose-stopped")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("propose-retry"));
  expect(await screen.findByTestId("proposal-sent")).toBeTruthy();

  const uploads = sent("POST", "/v1/uploads");
  expect(uploads).toHaveLength(1);
  expect(uploads[0]?.body).toEqual({
    purpose: "catalog_photo",
    content_type: "image/jpeg",
    byte_size: 240_000,
    merchant_id: "mer_1",
  });
  const puts = world.calls.filter((call) => call.host === STORAGE);
  expect(puts).toHaveLength(1);
  expect(puts[0]?.headers).not.toHaveProperty("Authorization");
  const [first, again] = sent("POST", PROPOSALS);
  expect(first?.body).toMatchObject({ photo_upload_ids: ["upl_1"] });
  expect(again?.body).toEqual(first?.body);
  expect(again?.key).toBe(first?.key);
  // The photo is kept by its id alone: neither its address nor the upload's ticket reaches the phone.
  const kept = queryClient.getQueryData<{ data: { photos: unknown[] } }>(keys.merchant("mer_1", "proposal", "prp_1"));
  expect(kept?.data.photos).toEqual([{ id: "pho_upl_1" }]);
  expect(savedCache()).not.toContain(photoOf("upl_1").url);
  expect(savedCache()).not.toContain("ticket-sentinel");
});

test("a photo the server refuses is said on its card and the proposal waits; one not ready yet goes again without a second upload", async () => {
  await openAs("/pro/boutique/produits/proposer");
  await fillTv();
  nextPhoto({ name: "tele.jpg" });
  await fireEvent.press(screen.getByTestId("propose-photo-gallery"));
  expect(await screen.findByText(tp("attach.evidenceChosen"))).toBeTruthy();
  reply(`POST ${PROPOSALS}`, refusal(409, "MEDIA_NOT_READY", { param: "photo_upload_ids" }));
  await fireEvent.press(screen.getByTestId("propose-send"));
  expect(await screen.findByText(tp("attach.errors.slow"))).toBeTruthy();
  expect(screen.getByTestId("propose")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("propose-send"));
  expect(await screen.findByTestId("proposal-sent")).toBeTruthy();
  expect(sent("POST", "/v1/uploads")).toHaveLength(1);
  expect(sent("POST", PROPOSALS)).toHaveLength(2);
});

test("a photo the server no longer has must be chosen again: nothing is sent with it", async () => {
  await openAs("/pro/boutique/produits/proposer");
  await fillTv();
  nextPhoto({ name: "tele.jpg" });
  await fireEvent.press(screen.getByTestId("propose-photo-gallery"));
  expect(await screen.findByText(tp("attach.evidenceChosen"))).toBeTruthy();
  reply(`POST ${PROPOSALS}`, refusal(404, "NOT_FOUND", { param: "photo_upload_ids" }));
  await fireEvent.press(screen.getByTestId("propose-send"));
  expect(await screen.findByText(tp("attach.errors.again"))).toBeTruthy();
  expect(world.proposals).toEqual([]);
});

test("the server's refusals are said where they belong: the attributes (read again), a closed category, a phone number in a text", async () => {
  await openAs("/pro/boutique/produits/proposer");
  await fillTv();
  reply(`POST ${PROPOSALS}`, refusal(422, "INVALID_REQUEST", { param: "proposed.attributes" }));
  await fireEvent.press(screen.getByTestId("propose-send"));
  expect(await screen.findByTestId("propose-attributes-error")).toHaveTextContent(tp("proposals.errors.attributes"));
  await settle();
  expect(sent("GET", "/v1/categories/cat_tv/schema")).toHaveLength(2);

  reply(`POST ${PROPOSALS}`, refusal(404, "NOT_FOUND", { param: "proposed.category_id" }));
  await fireEvent.press(screen.getByTestId("propose-send"));
  expect(await screen.findByTestId("propose-category-error")).toHaveTextContent(tp("catalog.errors.categoryClosed"));

  reply(`POST ${PROPOSALS}`, refusal(422, "INVALID_REQUEST", { param: "proposed.product_name" }));
  await fireEvent.press(screen.getByTestId("propose-send"));
  expect(await screen.findByText(tp("proposals.errors.text"))).toBeTruthy();

  reply(`POST ${PROPOSALS}`, refusal(422, "INVALID_REQUEST", { param: "proposed" }));
  await fireEvent.press(screen.getByTestId("propose-send"));
  expect(await screen.findByTestId("propose-refusal")).toHaveTextContent(tp("proposals.errors.proposed"));
  expect(screen.getByTestId("propose")).toBeTruthy();
  expect(world.proposals).toEqual([]);
});

test("Garder le brouillon keeps the form for its branch and sends nothing; it comes back filled after a restart; M03 asks about it", async () => {
  const first = await openAs("/pro/boutique/produits");
  expect(await screen.findByTestId("products-none")).toBeTruthy();
  await act(() => {
    navigation.push("/pro/boutique/produits/proposer");
  });
  await fillTv();
  await fireEvent.press(screen.getByTestId("propose-keep"));
  expect(await screen.findByTestId("products-none")).toBeTruthy();
  expect(draftKindsFor(BRANCH)?.at(-1)).toBe("proposal");
  expect(writesSent()).toEqual([]);
  const note = JSON.parse(SecureStore.__items.get(DRAFTS) ?? "null") as {
    tag: string;
    drafts: Record<string, Record<string, unknown>>;
  };
  expect(note.tag).toBe("tag-ben");
  expect(note.drafts[BRANCH]).toMatchObject({
    product: " Smart TV 50 pouces ",
    category: "cat_tv",
    condition: "used",
    consent: true,
    attributes: { ecran_pouces: "50", smart_tv: "true", resolution: "uhd_4k" },
  });
  // Only the form's words: never the photo.
  expect(Object.keys(note.drafts[BRANCH] ?? {}).sort()).toEqual([
    "attributes",
    "brand",
    "category",
    "condition",
    "consent",
    "container",
    "count",
    "model",
    "product",
    "size",
    "unit",
  ]);
  await first.unmount();
  await renderRouter(app, { initialUrl: "/pro/boutique/produits/proposer" });
  expect((await screen.findByTestId("propose-product")).props.value).toBe(" Smart TV 50 pouces ");
  expect((await screen.findByTestId("propose-attribute-ecran_pouces")).props.value).toBe("50");
  expect(screen.getByLabelText("Résolution, 4K")).toBeTruthy();
  expect(checked("propose-condition-used")).toBe(true);
  expect(checked("propose-consent")).toBe(true);
  expect(draftKindsFor(BRANCH)?.at(-1)).toBe("proposal");
  // Sent, the draft is gone; an offer's draft at the same branch stays.
  const answer = jest.fn();
  registerDraft(BRANCH, { kind: "answer", discard: answer });
  await fireEvent.press(screen.getByTestId("propose-send"));
  expect(await screen.findByTestId("proposal-sent")).toBeTruthy();
  expect(answer).not.toHaveBeenCalled();
  expect(draftKindsFor(BRANCH)?.at(-1)).toBe("answer");
});

test("a draft Stage 1's form kept is read into the new form, its variant text dropped (T52)", async () => {
  SecureStore.__items.set(
    DRAFTS,
    JSON.stringify({
      tag: "tag-ben",
      drafts: {
        [BRANCH]: {
          category: "cat_tv",
          product: "Téléviseur 32 pouces",
          brand: "Écranor",
          container: "carton",
          size: "",
          unit: null,
          count: "1",
          variant: "Noir",
        },
      },
    }),
  );
  await openAs("/pro/boutique/produits/proposer");
  expect((await screen.findByTestId("propose-product")).props.value).toBe("Téléviseur 32 pouces");
  expect(screen.getByTestId("propose-container").props.value).toBe("carton");
  expect(screen.getByLabelText(`${tp("proposals.category")}, Électronique · Téléviseurs`)).toBeTruthy();
  expect(checked("propose-condition-new")).toBe(true);
  expect(checked("propose-consent")).toBe(false);
  expect(screen.queryByText("Noir")).toBeNull();
});

test("a role that doesn't manage branches proposes without a photo: the server takes none from it", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  world.pro.branches = world.pro.branches.map((one) => ({
    ...one,
    roles: ["sales_clerk"],
    capabilities: ["answer_requests", "confirm_prices"],
  }));
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/produits/proposer" });
  expect(await screen.findByTestId("propose-product")).toBeTruthy();
  expect(screen.queryByTestId("propose-photo")).toBeNull();
});

test("Mes produits lists this branch's proposals still waiting and the one just refused, each opening its proposal; they're kept for reading offline (T52)", async () => {
  const merchant = addMerchant("Maison Awa", [gounghin, pissy], "approved");
  const [here, there] = merchant.branches;
  if (!here || !there) throw new Error("no branches");
  const said = [{ kind: "request" as const, message: "Quelle marque ?", at: daysAgo(2) }];
  proposalAt(here, { id: "cpr_wait", status: "submitted", version: 1, exchanges: [] });
  proposalAt(here, { id: "cpr_asked", photos: [{ id: "pho_etiquette" }] });
  proposalAt(here, { id: "cpr_done", status: "rejected", decided_at: daysAgo(1), reason: "Doublon", exchanges: said });
  proposalAt(there, { id: "cpr_there", status: "submitted" });
  signIn();
  const router = await renderRouter(app, { initialUrl: "/pro/boutique/produits" });
  expect(await screen.findByTestId("products-pending-cpr_wait")).toBeTruthy();
  expect(screen.getByTestId("products-pending-status-cpr_asked")).toHaveTextContent(
    tp("proposals.status.needs_information"),
  );
  expect(screen.getByTestId("products-pending-status-cpr_done")).toHaveTextContent(tp("proposals.status.rejected"));
  expect(screen.queryByTestId("products-pending-cpr_there")).toBeNull();
  // What they have in common is said once, above them.
  expect(screen.getAllByText(tp("proposals.pending.none"))).toHaveLength(1);
  // A decided proposal's reason and exchanges aren't kept on the phone with the branch's list.
  expect(savedCache()).not.toContain("Doublon");
  expect(savedCache()).not.toContain("Quelle marque");
  expect(sent("GET", `/v1/merchants/${merchant.id}/catalog-proposals`)[0]?.query).toContain(`branch_id=${here.id}`);
  expect(savedCache()).toContain('"proposals"');

  await fireEvent.press(screen.getByTestId("products-pending-follow-cpr_asked"));
  expect(await screen.findByTestId("proposal-asked")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/produits/proposition");
  await act(() => {
    navigation.back();
  });

  // The refused one's reason comes with its own read, on its page.
  const see = await screen.findByTestId("products-pending-follow-cpr_done");
  expect(see.props.accessibilityLabel).toMatch(/^Voir ma proposition, Smart TV 50 pouces/u);
  // Until then it waits: the list's copy, without the reason, isn't shown as the answer.
  const read = held();
  reply("GET /v1/catalog/proposals/cpr_done", read.reply);
  await fireEvent.press(see);
  expect(await screen.findByTestId("proposal-waiting")).toBeTruthy();
  expect(screen.queryByTestId("proposal-rejected")).toBeNull();
  await read.release();
  expect(await screen.findByTestId("proposal-reason")).toHaveTextContent("Doublon", { exact: false });
});

test("a proposal Studio answered stays in Mes produits thirty days by the server's clock, while it put nothing in the shop; one registered or withdrawn isn't listed", async () => {
  const merchant = addMerchant("Maison Awa", [gounghin], "approved");
  const [here] = merchant.branches;
  if (!here) throw new Error("no branch");
  const variant = { id: HISENSE.id, label: HISENSE.title };
  const kept = { outcome: "not_registered", reason: "no_consent" } as const;
  proposalAt(here, { id: "cpr_recent", status: "rejected", decided_at: daysAgo(29) });
  proposalAt(here, { id: "cpr_old", status: "rejected", decided_at: daysAgo(30) });
  proposalAt(here, { id: "cpr_taken", status: "accepted", decided_at: daysAgo(2), variant, registration: kept });
  proposalAt(here, {
    id: "cpr_in",
    status: "matched",
    decided_at: daysAgo(2),
    variant: { id: TCL.id, label: TCL.title },
    registration: { outcome: "registered", branch_product_id: "bpr_1" },
  });
  proposalAt(here, { id: "cpr_back", status: "withdrawn", decided_at: daysAgo(2) });
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/produits" });
  expect(await screen.findByTestId("products-pending-cpr_recent")).toBeTruthy();
  expect(screen.getByTestId("products-pending-status-cpr_taken")).toHaveTextContent(
    tp("proposals.approved.notRegistered"),
  );
  for (const id of ["cpr_old", "cpr_in", "cpr_back"]) expect(screen.queryByTestId(`products-pending-${id}`)).toBeNull();

  // Sold in the other condition, it still says so; once the shop holds what it proposed, it has nothing more to say.
  registered(here.id, HISENSE, { condition: "used" });
  await act(async () => {
    await queryClient.refetchQueries();
  });
  expect(await screen.findByTestId(`products-item-bpr_1_${HISENSE.id}`)).toBeTruthy();
  expect(screen.getByTestId("products-pending-cpr_taken")).toBeTruthy();
  registered(here.id, HISENSE);
  await act(async () => {
    await queryClient.refetchQueries();
  });
  expect(await screen.findByTestId(`products-item-bpr_1_${HISENSE.id}`)).toBeTruthy();
  expect(screen.queryByTestId("products-pending-cpr_taken")).toBeNull();
  expect(screen.getByTestId("products-pending-cpr_recent")).toBeTruthy();
});

test("offline, a refused proposal opens from Mes produits' copy as refused, without the reason the phone doesn't keep", async () => {
  withProposal({ status: "rejected", version: 3, decided_at: daysAgo(1), reason: "Doublon" });
  await renderRouter(app, { initialUrl: "/pro/boutique/produits" });
  expect(await screen.findByTestId("products-pending-cpr_tv")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await fireEvent.press(screen.getByTestId("products-pending-follow-cpr_tv"));
  expect(await screen.findByTestId("proposal-rejected")).toBeTruthy();
  expect(screen.queryByTestId("proposal-reason")).toBeNull();
  expect(writesSent()).toEqual([]);
});

test("F14: the answer goes with the version read and its own key; a lost answer is sent again with the same key; the proposal is back in review with both exchanges", async () => {
  withProposal();
  await openProposal();
  expect(await screen.findByTestId("proposal-asked")).toBeTruthy();
  expect(screen.getByTestId("proposal-request")).toHaveTextContent(ASKED, { exact: false });
  expect(screen.getByText(tp("proposals.asked.kept"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("proposal-answer-send"));
  expect(screen.getByText(tp("proposals.errors.message"))).toBeTruthy();
  expect(writesSent()).toEqual([]);

  await fireEvent.changeText(screen.getByTestId("proposal-answer"), "  C’est le modèle 50EX2.  ");
  reply(`POST ${PROPOSALS}/cpr_tv/answers`, lostAfterDone);
  await fireEvent.press(screen.getByTestId("proposal-answer-send"));
  expect(await screen.findByTestId("proposal-stopped")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("proposal-retry"));
  expect(await screen.findByTestId("proposal-view")).toBeTruthy();

  const [first, again] = sent("POST", `${PROPOSALS}/cpr_tv/answers`);
  expect(first?.body).toEqual({ branch_id: BRANCH, message: "C’est le modèle 50EX2." });
  expect(first?.ifMatch).toBe('"2"');
  expect(again?.key).toBe(first?.key);
  expect(again?.ifMatch).toBe('"2"');
  expect(world.proposals[0]?.exchanges).toHaveLength(2);
  const exchanges = screen.getByTestId("proposal-exchanges");
  expect(exchanges).toHaveTextContent(ASKED, { exact: false });
  expect(exchanges).toHaveTextContent("C’est le modèle 50EX2.", { exact: false });
});

test("an answer or a withdrawal refused because the proposal changed meanwhile is said, and the proposal read again (T54)", async () => {
  const { proposal } = withProposal();
  await openProposal();
  expect(await screen.findByTestId("proposal-asked")).toBeTruthy();
  // Studio decided meanwhile.
  Object.assign(proposal, { status: "rejected", version: 3, reason: "Produit hors catalogue." });
  await fireEvent.changeText(screen.getByTestId("proposal-answer"), "La référence est 50EX2.");
  await fireEvent.press(screen.getByTestId("proposal-answer-send"));
  expect(await screen.findByTestId("proposal-rejected")).toBeTruthy();
  expect(screen.getByTestId("proposal-said")).toHaveTextContent(tp("proposals.errors.changed"));
  expect(screen.getByTestId("proposal-reason")).toHaveTextContent("Produit hors catalogue.", { exact: false });
  expect(sent("POST", `${PROPOSALS}/cpr_tv/answers`)[0]?.ifMatch).toBe('"2"');
});

test("withdrawing asks first; withdrawn, “Proposer à nouveau” opens F12 filled from it, its consent asked again", async () => {
  withProposal({ status: "submitted", version: 1, exchanges: [] });
  const router = await openProposal();
  await fireEvent.press(await screen.findByTestId("proposal-withdraw"));
  expect(await screen.findByTestId("proposal-withdrawing")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("proposal-withdraw-keep"));
  expect(await screen.findByTestId("proposal-view")).toBeTruthy();
  expect(writesSent()).toEqual([]);

  await fireEvent.press(screen.getByTestId("proposal-withdraw"));
  await fireEvent.press(await screen.findByTestId("proposal-withdraw-confirm"));
  expect(await screen.findByTestId("proposal-withdrawn")).toBeTruthy();
  const [withdrawal] = sent("POST", `${PROPOSALS}/cpr_tv/withdrawal`);
  expect(withdrawal?.body).toEqual({ branch_id: BRANCH });
  expect(withdrawal?.ifMatch).toBe('"1"');
  expect(withdrawal?.key).toMatch(/^[0-9a-f-]{36}$/);

  await fireEvent.press(screen.getByTestId("proposal-again"));
  expect(await screen.findByTestId("propose")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/produits/proposer");
  expect(screen.getByTestId("propose-product").props.value).toBe("Smart TV 50 pouces");
  expect(screen.getByTestId("propose-brand").props.value).toBe("Écranor");
  expect((await screen.findByTestId("propose-attribute-ecran_pouces")).props.value).toBe("50");
  expect(checked("propose-consent")).toBe(false);
});

test("the withdrawal's question closes on Android's Back, the proposal kept and nothing sent; while the withdrawal is on its way, Back waits (F28)", async () => {
  withProposal({ status: "submitted", version: 1, exchanges: [] });
  const router = await openProposal();
  await fireEvent.press(await screen.findByTestId("proposal-withdraw"));
  expect(await screen.findByTestId("proposal-withdrawing")).toBeTruthy();
  expect(await pressBack()).toBe(true);
  expect(await screen.findByTestId("proposal-view")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/produits/proposition");
  expect(writesSent()).toEqual([]);

  await fireEvent.press(screen.getByTestId("proposal-withdraw"));
  const gate = held();
  reply(`POST ${PROPOSALS}/cpr_tv/withdrawal`, gate.reply);
  await fireEvent.press(await screen.findByTestId("proposal-withdraw-confirm"));
  expect(await pressBack()).toBe(true);
  expect(screen.getByTestId("proposal-withdrawing")).toBeTruthy();
  await gate.release();
  expect(await screen.findByTestId("proposal-withdrawn")).toBeTruthy();
});

test("Android's Back after a withdrawal nobody knows the end of closes the question, and the proposal is read again (T54)", async () => {
  withProposal({ status: "submitted", version: 1, exchanges: [] });
  await openProposal();
  await fireEvent.press(await screen.findByTestId("proposal-withdraw"));
  reply(`POST ${PROPOSALS}/cpr_tv/withdrawal`, lostAfterDone);
  await fireEvent.press(await screen.findByTestId("proposal-withdraw-confirm"));
  expect(await screen.findByTestId("proposal-withdraw-stopped")).toBeTruthy();
  expect(await pressBack()).toBe(true);
  expect(await screen.findByTestId("proposal-withdrawn")).toBeTruthy();
});

test("too many tries judge nothing: after a try nobody knows the end of, a withdrawal, an answer and a proposal keep their « Réessayer » and its key, with the wait said (T54)", async () => {
  const limited = () => refusal(429, "RATE_LIMITED", { retry_after_seconds: 40 });
  const lost = () => Promise.reject(new TypeError("Network request failed"));
  const { proposal } = withProposal({ status: "submitted", version: 1, exchanges: [] });
  await openProposal();
  await fireEvent.press(await screen.findByTestId("proposal-withdraw"));
  reply(`POST ${PROPOSALS}/cpr_tv/withdrawal`, lost, limited());
  await fireEvent.press(await screen.findByTestId("proposal-withdraw-confirm"));
  await fireEvent.press(await screen.findByTestId("proposal-withdraw-retry"));
  expect(await screen.findByTestId("proposal-withdraw-refusal")).toHaveTextContent(tooManyPro(40));
  expect(screen.getByTestId("proposal-withdraw-confirm").props.accessibilityState).toMatchObject({ disabled: true });
  await fireEvent.press(screen.getByTestId("proposal-withdraw-retry"));
  expect(await screen.findByTestId("proposal-withdrawn")).toBeTruthy();
  const withdrawals = sent("POST", `${PROPOSALS}/cpr_tv/withdrawal`).map((call) => call.key);
  expect(withdrawals).toHaveLength(3);
  expect(new Set(withdrawals).size).toBe(1);

  Object.assign(proposal, {
    status: "needs_information",
    version: 2,
    exchanges: [{ kind: "request", message: ASKED, at: "2026-12-09T07:30:00.000Z" }],
  });
  await act(async () => {
    await queryClient.refetchQueries();
  });
  await fireEvent.changeText(await screen.findByTestId("proposal-answer"), "La référence est 50EX2.");
  reply(`POST ${PROPOSALS}/cpr_tv/answers`, lost, limited());
  await fireEvent.press(screen.getByTestId("proposal-answer-send"));
  await fireEvent.press(await screen.findByTestId("proposal-retry"));
  expect(await screen.findByTestId("proposal-refusal")).toHaveTextContent(tooManyPro(40));
  expect(screen.getByTestId("proposal-answer").props.editable).toBe(false);
  expect(screen.getByTestId("proposal-retry")).toBeTruthy();

  await act(() => {
    navigation.replace("/pro/boutique/produits/proposer?nom=Smart%20TV&categorie=cat_tv");
  });
  expect(await screen.findByTestId("propose-attribute-ecran_pouces")).toBeTruthy();
  reply(`POST ${PROPOSALS}`, lost, limited());
  await fireEvent.press(screen.getByTestId("propose-send"));
  await fireEvent.press(await screen.findByTestId("propose-retry"));
  expect(await screen.findByTestId("propose-refusal")).toHaveTextContent(tooManyPro(40));
  expect(screen.getByTestId("propose-product").props.editable).toBe(false);
  await fireEvent.press(screen.getByTestId("propose-retry"));
  expect(await screen.findByTestId("proposal-sent")).toBeTruthy();
  const proposals = sent("POST", PROPOSALS).map((call) => call.key);
  expect(proposals).toHaveLength(3);
  expect(new Set(proposals).size).toBe(1);
});

test("a withdrawal refused for too many tries says the server's wait, never that the words are wrong", async () => {
  withProposal({ status: "submitted", version: 1, exchanges: [] });
  await openProposal();
  await fireEvent.press(await screen.findByTestId("proposal-withdraw"));
  reply(`POST ${PROPOSALS}/cpr_tv/withdrawal`, refusal(429, "RATE_LIMITED", { retry_after_seconds: 40 }));
  await fireEvent.press(await screen.findByTestId("proposal-withdraw-confirm"));
  expect(await screen.findByTestId("proposal-withdraw-refusal")).toHaveTextContent(tooManyPro(40));
  expect(screen.getByTestId("proposal-withdraw-confirm").props.accessibilityState).toMatchObject({ disabled: false });
});

test.each([
  ["active", "unknown", true],
  ["active", "available", false],
  ["paused", "unknown", false],
  ["removed", "unknown", false],
] as const)(
  "F15: approved and registered, then %s and %s: its condition, and its availability asked only while it's still to say",
  async (state, availability, asked) => {
    addMerchant("Maison Awa", [gounghin], "approved");
    const row = registered(BRANCH, HISENSE, { state, availability, condition: "new" });
    const merchantBranch = world.pro.branches[0]?.branch;
    if (!merchantBranch) throw new Error("no branch");
    proposalAt(merchantBranch, {
      status: "accepted",
      version: 3,
      variant: { id: HISENSE.id, label: HISENSE.title },
      decided_at: "2026-12-09T07:45:00.000Z",
      registration: { outcome: "registered", branch_product_id: row.id },
    });
    signIn();
    const router = await openProposal();
    expect(await screen.findByTestId("proposal-registered")).toBeTruthy();
    expect(screen.getByText(tp("proposals.approved.title"))).toBeTruthy();
    expect(await screen.findByText(new RegExp(`· ${tp("products.condition.new")}$`))).toBeTruthy();
    expect(screen.queryByText(tp("proposals.approved.registeredBody")) !== null).toBe(asked);
    expect(screen.queryByTestId("proposal-withdraw")).toBeNull();
    await fireEvent.press(screen.getByTestId("proposal-products"));
    expect(await screen.findByTestId(state === "removed" ? "products-none" : "products")).toBeTruthy();
    expect(router.getPathname()).toBe("/pro/boutique/produits");
  },
);

test("the catalog's product a proposal became: its photo once read, and nothing said of one until then (F15, F25)", async () => {
  const alt = "Téléviseur Hisense noir, de face";
  world.entries = world.entries.map((one) =>
    one.id === HISENSE.id
      ? {
          ...one,
          image: {
            id: "img_tv",
            kind: "exact",
            alt_text: alt,
            sizes: [{ width: 320, url: "https://media.test/hisense.jpg" }],
          },
        }
      : one,
  );
  const { proposal } = withProposal({
    status: "accepted",
    version: 3,
    variant: { id: HISENSE.id, label: HISENSE.title },
    registration: { outcome: "not_registered", reason: "no_consent" },
  });
  const gate = held();
  reply(`GET /v1/catalog/entries/${HISENSE.id}`, gate.reply);
  await openProposal();
  const card = () => within(screen.getByTestId("proposal-summary"));
  expect(await screen.findByTestId("proposal-unregistered")).toBeTruthy();
  expect(card().getByText(HISENSE.title)).toBeTruthy();
  expect(card().queryByLabelText(/^Photo du catalogue/u)).toBeNull();
  await gate.release();
  const kind = tp("products.photoKind.exact");
  expect(await screen.findByLabelText(tp("products.photoSpokenOf", { alt, kind }))).toBeTruthy();

  // Registered, before Mes produits is read: nothing said of its photo either.
  reply(`GET /v1/branches/${BRANCH}/products`, held().reply);
  Object.assign(proposal, { registration: { outcome: "registered", branch_product_id: "bpr_1" } });
  await act(async () => {
    await queryClient.refetchQueries({ queryKey: keys.merchant("mer_1") });
  });
  expect(await screen.findByTestId("proposal-registered")).toBeTruthy();
  expect(card().queryByLabelText(/^Photo du catalogue/u)).toBeNull();
});

test("F15 not registered says why, and offers the product for the shop unless the role couldn't register it", async () => {
  withProposal({
    status: "matched",
    version: 3,
    variant: { id: HISENSE.id, label: HISENSE.title },
    registration: { outcome: "not_registered", reason: "not_as_described" },
  });
  const router = await openProposal();
  expect(await screen.findByTestId("proposal-unregistered")).toBeTruthy();
  expect(screen.getByText(tp("proposals.approved.matchedTitle"))).toBeTruthy();
  expect(screen.getByText(tp("proposals.approved.reasons.not_as_described"))).toBeTruthy();
  // F25: the catalog's product it became, its title apart from its line, as Mes produits heads it.
  const card = cardOf(ownCard(HISENSE as Parameters<typeof ownCard>[0]));
  expect(card.line).not.toBe("");
  expect(await screen.findByText(card.line)).toBeTruthy();
  expect(within(screen.getByTestId("proposal-summary")).getByText(card.title)).toBeTruthy();
  await fireEvent.press(screen.getByTestId("proposal-choose"));
  expect(await screen.findByTestId("products-variant")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/produits/variante");

  Object.assign(world.proposals[0] ?? {}, { registration: { outcome: "not_registered", reason: "not_authorized" } });
  await act(async () => {
    await queryClient.refetchQueries();
  });
  await act(() => {
    navigation.back();
  });
  expect(await screen.findByText(tp("proposals.approved.reasons.not_authorized"))).toBeTruthy();
  expect(screen.queryByTestId("proposal-choose")).toBeNull();
});

test("refused, the team's reason shows, with “Proposer à nouveau”", async () => {
  withProposal({ status: "rejected", version: 3, reason: "Ce produit existe déjà sous un autre nom." });
  await openProposal();
  expect(await screen.findByTestId("proposal-rejected")).toBeTruthy();
  expect(screen.getByTestId("proposal-reason")).toHaveTextContent("Ce produit existe déjà sous un autre nom.", {
    exact: false,
  });
  expect(screen.getByTestId("proposal-again")).toBeTruthy();
  expect(screen.queryByTestId("proposal-withdraw")).toBeNull();
});

test("the owner reading another branch's proposal sees it without a command: only that branch answers or withdraws it (T20)", async () => {
  const merchant = addMerchant("Maison Awa", [gounghin, pissy], "approved");
  const there = merchant.branches[1];
  if (!there) throw new Error("no branch");
  proposalAt(there);
  signIn();
  await openProposal();
  expect(await screen.findByTestId("proposal-asked")).toBeTruthy();
  expect(screen.getByTestId("proposal-elsewhere")).toHaveTextContent(
    tp("proposals.view.elsewhere", { place: tp("scope", { business: "Maison Awa", branch: "Pissy" }) }),
  );
  expect(screen.queryByTestId("proposal-answer-send")).toBeNull();
  expect(screen.queryByTestId("proposal-withdraw")).toBeNull();
});

test("offline, a proposal reads from Mes produits' copy with its time, and nothing is sent (T52)", async () => {
  withProposal();
  await renderRouter(app, { initialUrl: "/pro/boutique/produits" });
  expect(await screen.findByTestId("products-pending-cpr_tv")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await fireEvent.press(screen.getByTestId("products-pending-follow-cpr_tv"));
  expect(await screen.findByTestId("proposal-asked")).toBeTruthy();
  expect(screen.getByTestId("proposal-answer-send").props.accessibilityState).toMatchObject({ disabled: true });
  expect(writesSent()).toEqual([]);
});

test.each(["no_consent", "not_as_described"] as const)(
  "approved but not registered (%s): the reason, and the product offered for the shop",
  async (reason) => {
    withProposal({
      status: "accepted",
      version: 3,
      variant: { id: HISENSE.id, label: HISENSE.title },
      registration: { outcome: "not_registered", reason },
    });
    await openProposal();
    expect(await screen.findByTestId("proposal-unregistered")).toBeTruthy();
    expect(screen.getByText(tp("proposals.approved.title"))).toBeTruthy();
    expect(screen.getByText(tp(`proposals.approved.reasons.${reason}`))).toBeTruthy();
    expect(screen.getByTestId("proposal-choose")).toBeTruthy();
  },
);

test.each([
  ["used", "newOnly", "neuf"],
  ["new", "usedOnly", "d’occasion"],
] as const)(
  "a %s product the catalog doesn't take so: said with the one condition it takes",
  async (condition, words, one) => {
    withProposal({
      status: "accepted",
      version: 3,
      condition,
      variant: { id: HISENSE.id, label: HISENSE.title },
      registration: { outcome: "not_registered", reason: "condition_not_allowed" },
    });
    await openProposal();
    expect(await screen.findByTestId("proposal-unregistered")).toBeTruthy();
    expect(screen.getByText(tp(`proposals.approved.${words}`))).toBeTruthy();
    expect(tp(`proposals.approved.${words}`)).toContain(`si vous le vendez ${one}.`);
    expect(screen.getByTestId("proposal-choose")).toBeTruthy();
  },
);

test("a lost answer's “Réessayer” is gone once another branch is chosen: nothing is sent for the branch left (T20)", async () => {
  withProposal({}, [gounghin, pissy]);
  await openProposal();
  await fireEvent.changeText(await screen.findByTestId("proposal-answer"), "C’est le modèle 50EX2.");
  reply(`POST ${PROPOSALS}/cpr_tv/answers`, new TypeError("Network request failed"));
  await fireEvent.press(screen.getByTestId("proposal-answer-send"));
  expect(await screen.findByTestId("proposal-stopped")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("pro-switch"));
  await fireEvent.press(await screen.findByTestId("switch-branch-brn_mer_1_2"));
  await fireEvent.press(screen.getByTestId("switch-open"));
  expect(await screen.findByTestId("role")).toBeTruthy();
  await act(() => {
    navigation.back();
  });
  expect(await screen.findByTestId("proposal-elsewhere")).toBeTruthy();
  expect(screen.queryByTestId("proposal-stopped")).toBeNull();
  expect(screen.queryByTestId("proposal-retry")).toBeNull();
  expect(screen.queryByTestId("proposal-answer-send")).toBeNull();
  expect(sent("POST", `${PROPOSALS}/cpr_tv/answers`)).toHaveLength(1);
  expect(world.proposals[0]?.status).toBe("needs_information");
});

test("at the proposal's own branch, a role without a catalog task reads it with why it can't answer, and no command", async () => {
  withProposal();
  world.pro.branches = world.pro.branches.map((one) => ({
    ...one,
    roles: ["cashier"],
    capabilities: ["confirm_pickups"],
  }));
  await openProposal();
  expect(await screen.findByTestId("proposal-asked")).toBeTruthy();
  expect(screen.getByTestId("proposal-elsewhere")).toHaveTextContent(tp("proposals.view.role"));
  expect(screen.queryByTestId("proposal-answer-send")).toBeNull();
  expect(screen.queryByTestId("proposal-withdraw")).toBeNull();
});

test("a withdrawal whose answer is lost is sent again with the same key; kept instead, the proposal is read again and shows as it is", async () => {
  withProposal({ status: "submitted", version: 1, exchanges: [] });
  await openProposal();
  await fireEvent.press(await screen.findByTestId("proposal-withdraw"));
  reply(`POST ${PROPOSALS}/cpr_tv/withdrawal`, lostAfterDone);
  await fireEvent.press(await screen.findByTestId("proposal-withdraw-confirm"));
  expect(await screen.findByTestId("proposal-withdraw-stopped")).toBeTruthy();
  // "Garder ma proposition": the server withdrew it meanwhile, and the screen says so once read.
  await fireEvent.press(screen.getByTestId("proposal-withdraw-keep"));
  expect(await screen.findByTestId("proposal-withdrawn")).toBeTruthy();
  expect(sent("POST", `${PROPOSALS}/cpr_tv/withdrawal`)).toHaveLength(1);
});

test("a withdrawal retried after a lost answer goes with the same key and is recorded once", async () => {
  withProposal({ status: "submitted", version: 1, exchanges: [] });
  await openProposal();
  await fireEvent.press(await screen.findByTestId("proposal-withdraw"));
  reply(`POST ${PROPOSALS}/cpr_tv/withdrawal`, lostAfterDone);
  await fireEvent.press(await screen.findByTestId("proposal-withdraw-confirm"));
  // Nobody knows the end of the try: "Réessayer" sends it again, and the dock's button waits.
  const retry = await screen.findByTestId("proposal-withdraw-retry");
  expect(screen.getByTestId("proposal-withdraw-confirm").props.accessibilityState).toMatchObject({ disabled: true });
  await fireEvent.press(retry);
  expect(await screen.findByTestId("proposal-withdrawn")).toBeTruthy();
  const [first, again] = sent("POST", `${PROPOSALS}/cpr_tv/withdrawal`);
  expect(again?.key).toBe(first?.key);
  expect(again?.ifMatch).toBe('"1"');
  expect(world.proposals[0]?.version).toBe(2);
});

test("a withdrawal or an answer refused STATE_CONFLICT is said, and the proposal read again", async () => {
  const { proposal } = withProposal({ status: "submitted", version: 1, exchanges: [] });
  await openProposal();
  await fireEvent.press(await screen.findByTestId("proposal-withdraw"));
  // Studio approved it meanwhile; the server answers that the state no longer allows a withdrawal.
  Object.assign(proposal, { status: "accepted", variant: { id: HISENSE.id, label: HISENSE.title } });
  reply(`POST ${PROPOSALS}/cpr_tv/withdrawal`, refusal(409, "STATE_CONFLICT"));
  await fireEvent.press(await screen.findByTestId("proposal-withdraw-confirm"));
  expect(await screen.findByTestId("proposal-unregistered")).toBeTruthy();
  expect(screen.getByTestId("proposal-said")).toHaveTextContent(tp("proposals.errors.changed"));

  Object.assign(proposal, {
    status: "needs_information",
    version: 2,
    exchanges: [{ kind: "request", message: ASKED, at: "2026-12-09T07:30:00.000Z" }],
  });
  await act(async () => {
    await queryClient.refetchQueries();
  });
  expect(await screen.findByTestId("proposal-asked")).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("proposal-answer"), "La référence est 50EX2.");
  reply(`POST ${PROPOSALS}/cpr_tv/answers`, refusal(409, "STATE_CONFLICT"));
  await fireEvent.press(screen.getByTestId("proposal-answer-send"));
  expect(await screen.findByTestId("proposal-said")).toHaveTextContent(tp("proposals.errors.changed"));
});

test("an answer's photo the server refuses: four already, or not ready yet, each said; nothing else lost", async () => {
  withProposal({ photos: [{ id: "pho_1" }, { id: "pho_2" }, { id: "pho_3" }] });
  await openProposal();
  await fireEvent.changeText(await screen.findByTestId("proposal-answer"), "Voici l’étiquette.");
  nextPhoto({ name: "etiquette.jpg" });
  await fireEvent.press(screen.getByTestId("proposal-photo-gallery"));
  expect(await screen.findByText(tp("attach.evidenceChosen"))).toBeTruthy();
  reply(`POST ${PROPOSALS}/cpr_tv/answers`, refusal(409, "MEDIA_NOT_READY", { param: "photo_upload_ids" }));
  await fireEvent.press(screen.getByTestId("proposal-answer-send"));
  expect(await screen.findByText(tp("attach.errors.slow"))).toBeTruthy();
  expect(screen.getByTestId("proposal-answer").props.value).toBe("Voici l’étiquette.");
  reply(`POST ${PROPOSALS}/cpr_tv/answers`, refusal(422, "INVALID_REQUEST", { param: "photo_upload_ids" }));
  await fireEvent.press(screen.getByTestId("proposal-answer-send"));
  expect(await screen.findByTestId("proposal-refusal")).toHaveTextContent(tp("proposals.errors.photoFull"));
  expect(sent("POST", "/v1/uploads")).toHaveLength(1);
  // Sent without it.
  await fireEvent.press(screen.getByTestId("proposal-answer-send"));
  expect(await screen.findByTestId("proposal-view")).toBeTruthy();
  expect(sent("POST", `${PROPOSALS}/cpr_tv/answers`).at(-1)?.body).toEqual({
    branch_id: BRANCH,
    message: "Voici l’étiquette.",
  });
});

test("the words just searched beat the branch's kept draft, which stays kept when that proposal is sent", async () => {
  SecureStore.__items.set(
    DRAFTS,
    JSON.stringify({
      tag: "tag-ben",
      drafts: {
        [BRANCH]: {
          category: null,
          product: "Vieux brouillon",
          brand: "",
          model: "",
          container: "",
          size: "",
          unit: null,
          count: "1",
          condition: "new",
          consent: false,
          attributes: {},
        },
      },
    }),
  );
  await openAs("/pro/boutique/produits/proposer?nom=Smart%20TV&categorie=cat_tv");
  expect((await screen.findByTestId("propose-product")).props.value).toBe("Smart TV");
  expect(draftKindsFor(BRANCH)?.at(-1)).toBe("proposal");
  await fireEvent.changeText(await screen.findByTestId("propose-attribute-ecran_pouces"), "50");
  await fireEvent.press(screen.getByTestId("propose-send"));
  expect(await screen.findByTestId("proposal-sent")).toBeTruthy();
  expect(draftKindsFor(BRANCH)?.at(-1)).toBe("proposal");
  expect(SecureStore.__items.get(DRAFTS)).toContain("Vieux brouillon");
});

test("a kept draft is read only in the session that wrote it: another session's note, or one the app didn't write, is deleted (T52)", async () => {
  const note = (tag: string, fields: object) => JSON.stringify({ tag, drafts: { [BRANCH]: fields } });
  const fields = {
    category: "cat_tv",
    product: "Brouillon d’une autre session",
    brand: "",
    model: "",
    container: "",
    size: "",
    unit: null,
    count: "1",
  };
  SecureStore.__items.set(DRAFTS, note("tag-other", fields));
  const first = await openAs("/pro/boutique/produits/proposer");
  expect((await screen.findByTestId("propose-product")).props.value).toBe("");
  expect(SecureStore.__items.has(DRAFTS)).toBe(false);
  expect(draftKindsFor(BRANCH)).toBeNull();
  await first.unmount();

  SecureStore.__items.set(DRAFTS, note("tag-ben", { ...fields, product: 42 }));
  await renderRouter(app, { initialUrl: "/pro/boutique/produits/proposer" });
  expect((await screen.findByTestId("propose-product")).props.value).toBe("");
  expect(SecureStore.__items.has(DRAFTS)).toBe(false);
});

test("drafts too large for the phone's secure storage drop the oldest branch's first, then the last one's attributes", async () => {
  await restoreProposals("tag-ben");
  const base = {
    category: "cat_tv",
    product: "Smart TV",
    brand: "",
    model: "",
    container: "",
    size: "",
    unit: null,
    count: "1",
    condition: "new" as const,
    consent: false,
    attributes: {},
  };
  await keepProposal("tag-ben", "brn_old", base);
  const attributes = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`a${String(i)}`, "x".repeat(40)]));
  await keepProposal("tag-ben", BRANCH, { ...base, attributes });
  const saved = JSON.parse(SecureStore.__items.get(DRAFTS) ?? "null") as {
    drafts: Record<string, { attributes: object }>;
  };
  expect(Object.keys(saved.drafts)).toEqual([BRANCH]);
  expect(saved.drafts[BRANCH]?.attributes).toEqual({});
  expect(draftKindsFor("brn_old")).toBeNull();
  expect(draftKindsFor(BRANCH)?.at(-1)).toBe("proposal");
  expect(new TextEncoder().encode(SecureStore.__items.get(DRAFTS) ?? "").length).toBeLessThanOrEqual(2000);
});

test("F02 shows the active branch's proposals: another branch chosen shows its own", async () => {
  const merchant = addMerchant("Maison Awa", [gounghin, pissy], "approved");
  const [here, there] = merchant.branches;
  if (!here || !there) throw new Error("no branches");
  proposalAt(here, { id: "cpr_here" });
  proposalAt(there, { id: "cpr_there", status: "submitted", version: 1, exchanges: [] });
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/produits" });
  expect(await screen.findByTestId("products-pending-cpr_here")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("pro-switch"));
  await fireEvent.press(await screen.findByTestId("switch-branch-brn_mer_1_2"));
  await fireEvent.press(screen.getByTestId("switch-open"));
  expect(await screen.findByTestId("role")).toBeTruthy();
  await act(() => {
    navigation.back();
  });
  expect(await screen.findByTestId("products-pending-cpr_there")).toBeTruthy();
  expect(screen.queryByTestId("products-pending-cpr_here")).toBeNull();
});

describe("a proposal left as typed (T52)", () => {
  const PRODUCTS = "/pro/boutique/produits";
  const FORM = `${PRODUCTS}/proposer`;
  const FOUND = `${FORM}?nom=Smart%20TV&categorie=cat_tv`;
  const kept = () =>
    queryClient
      .getQueryCache()
      .findAll({ queryKey: typedProposalKey(BRANCH) })
      .filter((one) => one.state.data !== undefined);
  async function go(url: string) {
    await act(() => {
      navigation.push(url);
    });
    await screen.findByTestId("propose-product");
    await settle();
  }
  async function back() {
    await act(() => {
      navigation.back();
    });
    await settle();
  }

  test("is there when F12 is opened again the same way, its choices too, in memory only; a search's words open their own; once sent, nothing is left", async () => {
    await openAs(PRODUCTS);
    await go(FORM);
    await fillTv();
    await back();
    expect(sent("POST", PROPOSALS)).toEqual([]);
    expect(savedCache()).not.toContain("50EX2");

    await go(FOUND);
    expect(screen.getByTestId("propose-product").props.value).toBe("Smart TV");
    expect(screen.getByTestId("propose-model").props.value).toBe("");
    await fireEvent.changeText(screen.getByTestId("propose-model"), "S50");
    await back();

    await go(FORM);
    expect(screen.getByTestId("propose-model").props.value).toBe("50EX2");
    expect(screen.getByTestId("propose-attribute-ecran_pouces").props.value).toBe("50");
    expect(screen.queryByTestId("propose-stopped")).toBeNull();
    await fireEvent.press(screen.getByTestId("propose-send"));
    expect(await screen.findByTestId("proposal-sent")).toBeTruthy();
    expect(sent("POST", PROPOSALS)[0]?.body).toEqual(TV_BODY);
    // The other door's words stay, these are gone.
    expect(kept()).toHaveLength(1);
    await go(FORM);
    expect(screen.getByTestId("propose-product").props.value).toBe("");
    await go(FOUND);
    expect(screen.getByTestId("propose-model").props.value).toBe("S50");
  });

  test("a try whose answer was lost is still said on return, and « Réessayer » sends the same one: one proposal (T10, T54)", async () => {
    await openAs(PRODUCTS);
    await go(FORM);
    await fillTv();
    nextPhoto({ name: "tele.jpg" });
    await fireEvent.press(screen.getByTestId("propose-photo-gallery"));
    expect(await screen.findByText(tp("attach.evidenceChosen"))).toBeTruthy();
    reply(`POST ${PROPOSALS}`, lostAfterDone);
    await fireEvent.press(screen.getByTestId("propose-send"));
    expect(await screen.findByTestId("propose-stopped")).toBeTruthy();
    await back();

    await go(FORM);
    expect(screen.getByTestId("propose-stopped")).toBeTruthy();
    expect(screen.getByTestId("propose-product").props.editable).toBe(false);
    // The photo went with it, and isn't on the phone any more: none is asked for.
    expect(screen.queryByTestId("propose-photo-gallery")).toBeNull();
    await fireEvent.press(screen.getByTestId("propose-retry"));
    expect(await screen.findByTestId("proposal-sent")).toBeTruthy();
    const [first, again] = sent("POST", PROPOSALS);
    expect(first?.body).toMatchObject({ photo_upload_ids: ["upl_1"] });
    expect(again?.body).toEqual(first?.body);
    expect(again?.key).toBe(first?.key);
    expect(sent("POST", "/v1/uploads")).toHaveLength(1);
    expect(world.proposals).toHaveLength(1);
    expect(kept()).toEqual([]);
  });

  test("on return, a refusal that judged nothing keeps the try in doubt; one on its merits frees the form, and what's sent next is another proposal (T54)", async () => {
    await openAs(PRODUCTS);
    await go(FORM);
    await fillTv();
    reply(
      `POST ${PROPOSALS}`,
      new TypeError("Network request failed"),
      refusal(429, "RATE_LIMITED", { retry_after_seconds: 40 }),
      refusal(422, "INVALID_REQUEST", { param: "proposed.product_name" }),
    );
    await fireEvent.press(screen.getByTestId("propose-send"));
    await back();
    await go(FORM);
    await fireEvent.press(screen.getByTestId("propose-retry"));
    expect(await screen.findByTestId("propose-refusal")).toHaveTextContent(tooManyPro(40));
    await back();
    await go(FORM);
    expect(screen.getByTestId("propose-product").props.editable).toBe(false);
    await fireEvent.press(screen.getByTestId("propose-retry"));
    expect(await screen.findByText(tp("proposals.errors.text"))).toBeTruthy();
    expect(screen.queryByTestId("propose-stopped")).toBeNull();
    await back();
    await go(FORM);
    expect(screen.queryByTestId("propose-stopped")).toBeNull();
    await fireEvent.changeText(screen.getByTestId("propose-product"), "Téléviseur 50 pouces");
    await fireEvent.press(screen.getByTestId("propose-send"));
    expect(await screen.findByTestId("proposal-sent")).toBeTruthy();
    const keysSent = sent("POST", PROPOSALS).map((call) => call.key);
    expect(new Set(keysSent.slice(0, 3)).size).toBe(1);
    expect(keysSent[3]).not.toBe(keysSent[0]);
    expect(sent("POST", PROPOSALS)[3]?.body).toMatchObject({ proposed: { product_name: "Téléviseur 50 pouces" } });
  });

  test("left while it's on its way, its answer opens nothing over the page they're on; opened again meanwhile, it may have arrived", async () => {
    const router = await openAs(PRODUCTS);
    await go(FORM);
    await fillTv();
    const slow = held("answer");
    reply(`POST ${PROPOSALS}`, slow.reply);
    await fireEvent.press(screen.getByTestId("propose-send"));
    await settle();
    await back();
    await go(FORM);
    expect(screen.getByTestId("propose-stopped")).toBeTruthy();
    await back();
    await act(slow.release);
    await settle();
    expect(router.getPathname()).toBe(PRODUCTS);
    expect(world.proposals).toHaveLength(1);
    expect(kept()).toEqual([]);
    await go(FORM);
    expect(screen.getByTestId("propose-product").props.value).toBe("");
  });

  test("answered while another tab is in front: nothing moves there, and back on the form its proposal opens, sent once (T54)", async () => {
    const router = await openAs(PRODUCTS);
    await go(FORM);
    await fillTv();
    const slow = held("answer");
    reply(`POST ${PROPOSALS}`, slow.reply);
    await fireEvent.press(screen.getByTestId("propose-send"));
    await settle();
    await fireEvent.press(screen.getByTestId("tab-offres"));
    await settle();
    const elsewhere = router.getPathname();
    expect(elsewhere).not.toBe(FORM);
    await act(slow.release);
    await settle();
    expect(router.getPathname()).toBe(elsewhere);
    await fireEvent.press(screen.getByTestId("tab-boutique"));
    await settle();
    expect(screen.getByTestId("proposal-sent")).toBeTruthy();
    expect(screen.queryByTestId("propose")).toBeNull();
    expect(router.getPathname()).toBe("/pro/boutique/produits/proposition");
    expect(world.proposals).toHaveLength(1);
    // Nothing of the form is left under it.
    await back();
    expect(router.getPathname()).toBe(PRODUCTS);
  });

  test("the first visit's send lost only now doesn't undo what was typed since it was refused (T54)", async () => {
    await openAs(PRODUCTS);
    await go(FORM);
    await fillTv();
    let lose: () => void = () => undefined;
    reply(
      `POST ${PROPOSALS}`,
      () =>
        new Promise<Response>((_resolve, reject) => {
          lose = () => {
            reject(new TypeError("Network request failed"));
          };
        }),
      refusal(422, "INVALID_REQUEST", { param: "proposed.product_name" }),
    );
    await fireEvent.press(screen.getByTestId("propose-send"));
    await settle();
    await back();
    await go(FORM);
    await fireEvent.press(screen.getByTestId("propose-retry"));
    expect(await screen.findByText(tp("proposals.errors.text"))).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId("propose-product"), "Téléviseur 50 pouces");
    await act(async () => {
      lose();
      await jest.advanceTimersByTimeAsync(400);
    });
    await back();
    await go(FORM);
    expect(screen.queryByTestId("propose-stopped")).toBeNull();
    expect(screen.getByTestId("propose-product").props).toMatchObject({
      value: "Téléviseur 50 pouces",
      editable: true,
    });
  });

  test("left while its photo goes up: nothing is proposed, and what was typed is there", async () => {
    await openAs(PRODUCTS);
    await go(FORM);
    await fillTv();
    nextPhoto({ name: "tele.jpg" });
    await fireEvent.press(screen.getByTestId("propose-photo-gallery"));
    expect(await screen.findByText(tp("attach.evidenceChosen"))).toBeTruthy();
    const slow = held("answer");
    reply("POST /v1/uploads", slow.reply);
    await fireEvent.press(screen.getByTestId("propose-send"));
    await settle();
    await back();
    await act(slow.release);
    await settle();
    await settle();
    expect(sent("POST", PROPOSALS)).toEqual([]);
    await go(FORM);
    expect(screen.getByTestId("propose-model").props.value).toBe("50EX2");
    expect(screen.queryByTestId("propose-stopped")).toBeNull();
    expect(screen.getByTestId("propose-photo-gallery")).toBeTruthy();
  });

  test("« Garder le brouillon » puts it in the branch's draft, and leaves nothing older behind it", async () => {
    await openAs(PRODUCTS);
    await go(FORM);
    await fireEvent.changeText(screen.getByTestId("propose-product"), "Vieux mots");
    await back();
    await go(FOUND);
    await fireEvent.changeText(screen.getByTestId("propose-model"), "S50");
    await fireEvent.press(screen.getByTestId("propose-keep"));
    await settle();
    expect(kept()).toEqual([]);
    await go(FORM);
    expect(screen.getByTestId("propose-product").props.value).toBe("Smart TV");
    expect(screen.getByTestId("propose-model").props.value).toBe("S50");
  });

  test("a try in doubt stays, and is said first, when another product's words are put in the draft; once sent, the draft is there (T54)", async () => {
    await openAs(PRODUCTS);
    await go(FORM);
    await fillTv();
    reply(`POST ${PROPOSALS}`, lostAfterDone);
    await fireEvent.press(screen.getByTestId("propose-send"));
    await settle();
    await back();
    await go(FOUND);
    await fireEvent.changeText(screen.getByTestId("propose-model"), "S50");
    await fireEvent.press(screen.getByTestId("propose-keep"));
    await settle();
    await go(FORM);
    expect(screen.getByTestId("propose-stopped")).toBeTruthy();
    expect(screen.getByTestId("propose-model").props.value).toBe("50EX2");
    await fireEvent.press(screen.getByTestId("propose-retry"));
    expect(await screen.findByTestId("proposal-sent")).toBeTruthy();
    expect(world.proposals).toHaveLength(1);
    expect(draftKindsFor(BRANCH)?.at(-1)).toBe("proposal");
    await go(FORM);
    expect(screen.getByTestId("propose-model").props.value).toBe("S50");
  });

  /** The shop's draft X, sent and on its way, its page left; then another product's words, Y, put in the draft instead. */
  async function draftReplaced(answer: Reply) {
    await openAs(PRODUCTS);
    await go(FORM);
    await fillTv();
    await fireEvent.press(screen.getByTestId("propose-keep"));
    await settle();
    await go(FORM);
    reply(`POST ${PROPOSALS}`, answer);
    await fireEvent.press(screen.getByTestId("propose-send"));
    await settle();
    await back();
    await go(FOUND);
    await fireEvent.changeText(screen.getByTestId("propose-model"), "S50");
    await fireEvent.press(screen.getByTestId("propose-keep"));
    await settle();
  }
  const draftLeft = async () => {
    await go(FORM);
    expect(screen.queryByTestId("propose-stopped")).toBeNull();
    expect(screen.getByTestId("propose-model").props.value).toBe("S50");
  };

  test("the draft it came from replaced while it's in doubt: sent again, it leaves the new one (T52, T54)", async () => {
    await draftReplaced(lostAfterDone);
    await go(FORM);
    expect(screen.getByTestId("propose-model").props.value).toBe("50EX2");
    await fireEvent.press(screen.getByTestId("propose-retry"));
    expect(await screen.findByTestId("proposal-sent")).toBeTruthy();
    expect(world.proposals).toHaveLength(1);
    await draftLeft();
  });

  test("the draft it came from replaced while it's on its way: answered, it leaves the new one (T52, T54)", async () => {
    const slow = held("answer");
    await draftReplaced(slow.reply);
    await act(slow.release);
    await settle();
    expect(world.proposals).toHaveLength(1);
    await draftLeft();
  });

  test("a first send refused as too many only now leaves the second one's doubt: « Réessayer » still sends the same (T54)", async () => {
    await openAs(PRODUCTS);
    await go(FORM);
    await fillTv();
    let refuse: () => void = () => undefined;
    reply(
      `POST ${PROPOSALS}`,
      () =>
        new Promise<Response>((resolve) => {
          refuse = () => {
            resolve(refusal(429, "RATE_LIMITED", { retry_after_seconds: 40 }));
          };
        }),
      lostAfterDone,
    );
    await fireEvent.press(screen.getByTestId("propose-send"));
    await settle();
    await back();
    await go(FORM);
    await fireEvent.press(screen.getByTestId("propose-retry"));
    expect(await screen.findByTestId("propose-stopped")).toBeTruthy();
    await act(async () => {
      refuse();
      await jest.advanceTimersByTimeAsync(400);
    });
    await back();
    await go(FORM);
    expect(screen.getByTestId("propose-stopped")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("propose-retry"));
    expect(await screen.findByTestId("proposal-sent")).toBeTruthy();
    expect(new Set(sent("POST", PROPOSALS).map((call) => call.key)).size).toBe(1);
    expect(world.proposals).toHaveLength(1);
  });

  test("sent from two visits, the first refused for too many tries: the second is still on its way, and once refused so too, it can be changed (T10)", async () => {
    await openAs(PRODUCTS);
    await go(FORM);
    await fillTv();
    const late: (() => void)[] = [];
    const slowly = () =>
      new Promise<Response>((resolve) => {
        late.push(() => {
          resolve(refusal(429, "RATE_LIMITED", { retry_after_seconds: 40 }));
        });
      });
    reply(`POST ${PROPOSALS}`, slowly, slowly);
    await fireEvent.press(screen.getByTestId("propose-send"));
    await settle();
    await back();
    await go(FORM);
    await fireEvent.press(screen.getByTestId("propose-retry"));
    await settle();
    expect(late).toHaveLength(2);
    const ends = async (one: number) => {
      await act(async () => {
        late[one]?.();
        await jest.advanceTimersByTimeAsync(400);
      });
      await back();
      await go(FORM);
    };
    await ends(0);
    expect(screen.getByTestId("propose-stopped")).toBeTruthy();
    await ends(1);
    // Neither try did anything: nothing is in doubt.
    expect(screen.queryByTestId("propose-stopped")).toBeNull();
    await fireEvent.changeText(screen.getByTestId("propose-product"), "Téléviseur 50 pouces");
    expect(screen.getByTestId("propose-product").props.value).toBe("Téléviseur 50 pouces");
  });

  test("refused once its draft was deleted: what's written then is there on return (T52)", async () => {
    await openAs(PRODUCTS);
    await go(FORM);
    await fillTv();
    await fireEvent.press(screen.getByTestId("propose-keep"));
    await settle();
    await go(FORM);
    reply(
      `POST ${PROPOSALS}`,
      new TypeError("Network request failed"),
      refusal(422, "INVALID_REQUEST", { param: "proposed.product_name" }),
    );
    await fireEvent.press(screen.getByTestId("propose-send"));
    await settle();
    await back();
    await act(async () => {
      discardDraft(BRANCH);
      await jest.advanceTimersByTimeAsync(10);
    });
    await go(FORM);
    await fireEvent.press(screen.getByTestId("propose-retry"));
    expect(await screen.findByText(tp("proposals.errors.text"))).toBeTruthy();
    // As refused, then as corrected.
    await back();
    await go(FORM);
    expect(screen.getByTestId("propose-model").props.value).toBe("50EX2");
    await fireEvent.changeText(screen.getByTestId("propose-product"), "Téléviseur 50 pouces");
    await back();
    await go(FORM);
    expect(screen.getByTestId("propose-product").props.value).toBe("Téléviseur 50 pouces");
  });

  test("changed over the branch's draft: there on return, and gone with the draft once it's deleted; sent, the draft goes", async () => {
    await openAs(PRODUCTS);
    await go(FORM);
    await fireEvent.changeText(screen.getByTestId("propose-product"), "Smart TV");
    await fireEvent.press(screen.getByTestId("propose-keep"));
    await settle();
    await go(FORM);
    await fillTv();
    await back();
    await go(FORM);
    expect(screen.getByTestId("propose-model").props.value).toBe("50EX2");
    await back();
    await act(async () => {
      discardDraft(BRANCH);
      await jest.advanceTimersByTimeAsync(10);
    });
    await go(FORM);
    expect(screen.getByTestId("propose-product").props.value).toBe("");
    expect(screen.getByTestId("propose-model").props.value).toBe("");
    // What's typed now is this visit's alone, nothing of the one deleted.
    await fireEvent.changeText(screen.getByTestId("propose-product"), "Congélateur");
    await fireEvent.press(screen.getByTestId("propose-keep"));
    await settle();
    await go(FORM);
    expect(screen.getByTestId("propose-model").props.value).toBe("");
    await fillTv();
    await back();
    await go(FORM);
    await fireEvent.press(screen.getByTestId("propose-send"));
    expect(await screen.findByTestId("proposal-sent")).toBeTruthy();
    expect(draftKindsFor(BRANCH)).toBeNull();
  });
});

test("an answer to Studio typed and not sent is there on return, for that request alone, in memory only; once sent it's gone (T14, T52)", async () => {
  const { proposal } = withProposal();
  const typed = "La référence est 50EX2.";
  const view = "/pro/boutique/produits/proposition?id=cpr_tv";
  await openProposal();
  await fireEvent.changeText(await screen.findByTestId("proposal-answer"), typed);
  await settle();
  expect(savedCache()).not.toContain(typed);
  await screen.unmount();
  await renderRouter(app, { initialUrl: view });
  expect((await screen.findByTestId("proposal-answer")).props.value).toBe(typed);
  // Studio asked something else meanwhile: those words answered another question.
  await screen.unmount();
  proposal.version = 3;
  await renderRouter(app, { initialUrl: view });
  await screen.findByTestId("proposal-answer");
  await act(async () => {
    await queryClient.refetchQueries();
  });
  expect(screen.getByTestId("proposal-answer").props.value).toBe("");
  await fireEvent.changeText(screen.getByTestId("proposal-answer"), "C’est écrit 50EX2.");
  await fireEvent.press(screen.getByTestId("proposal-answer-send"));
  expect(await screen.findByTestId("proposal-view")).toBeTruthy();
  expect(queryClient.getQueryData(keys.branch(BRANCH, "proposal-answer", "cpr_tv", "3"))).toBeUndefined();
});
