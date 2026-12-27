// The pages when a signed-in session ends (T13, T21; docs/plans/app-session-end.md): signed out from
// Moi, or ended by the server, over Expo Router's testing library, the app's own tree and the fake API
// in tests/fake-api.ts:
// - every page the person had open closes with the session: behind another tab, under another page or on
//   the screen, nothing of theirs is drawn for a guest or for the next account;
// - each tab opens again on its first page. What anyone may see stays: a pack's page, a shop's; from any
//   other page the app asks to sign in, over its tab, as Espace Pro does (T19);
// - an answer that comes after the person left opens nothing, and writes nothing of theirs on the phone;
// - what was typed and not sent goes with them, and the page closing doesn't keep it again.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { onlineManager } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { useState } from "react";

import { api, appTokens, queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { Pages } from "../src/nav/Pages.tsx";
import { reopenAt } from "../src/nav/reopen.ts";
import { draftKindsFor } from "../src/pro/drafts.ts";
import { keepOffer, keptOffer } from "../src/pro/offerDrafts.ts";
import { changePlan } from "../src/pro/planDrafts.ts";
import { pickDocument, pickPhoto } from "../src/pro/picked.ts";
import { dropProposal, keepProposal, keptProposal } from "../src/pro/proposalDrafts.ts";
import type { ProposalFields } from "../src/screens/Proposals.tsx";
import { saveDraft, type FindDraft } from "../src/requests/draft.ts";
import { sessionOver, sessionStarted } from "../src/session/over.ts";
import { SessionProvider, useSession } from "../src/session/SessionProvider.tsx";
import { FIND_DRAFT, PRO_OFFERS, PRO_PLANS, PRO_PROPOSALS } from "../src/session/storage.ts";
import {
  addLead,
  addMerchant,
  app,
  ben,
  follow,
  gounghin,
  held,
  installFakeApi,
  json,
  pissy,
  pressBack,
  published,
  refusal,
  registered,
  removeFakeApi,
  reply,
  sent,
  session,
  signInThroughB02,
  STORAGE,
  TCL,
  TV_FAMILY,
  world,
} from "./fake-api.ts";
import { CACHE, filesLeft, nextPhoto, putFile, resetFiles } from "./files.ts";

const SecureStore = jest.requireMock<{
  __items: Map<string, string>;
  deleteItemAsync: jest.Mock<Promise<void>, [string]>;
}>("expo-secure-store");
/** How the phone's secure storage deletes, when a test says: slowly, or not at all. */
let deletions: ((key: string) => Promise<void>) | null = null;
const atOnce = SecureStore.deleteItemAsync.getMockImplementation();
SecureStore.deleteItemAsync.mockImplementation((key) => (deletions ?? atOnce)?.(key) ?? Promise.resolve());

// Each command and each session its own key, as on a phone.
let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

beforeEach(installFakeApi);
afterEach(() => {
  deletions = null;
  onlineManager.setOnline(true);
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const TAG = "tag-ben";
const WORDS = "Pour le salon de Bénédicte, à côté de la fenêtre.";
const BUDGET = "175000";
/** The budget as a field or a page writes it, with or without its spaces. */
const AMOUNT = /175\s?000/u;

const settle = (ms = 1000) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
const path = () => (screen as unknown as { getPathname(): string }).getPathname();
/** Everything drawn, the pages under the one on the screen and the other tabs' too. */
const drawn = () => JSON.stringify(screen.toJSON());
const press = async (testID: string) => {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
};
const tab = async (name: string) => {
  const last = screen.getAllByTestId(`tab-${name}`).at(-1);
  if (last) await fireEvent.press(last);
  await settle();
};
const go = async (href: Href) => {
  await act(() => {
    router.push(href);
  });
  await settle();
};

/** Who holds a live session at the server: a request that needs an account answers 401 to anyone else,
 * and one person's request reads as missing for another (T7). */
let who: "ben" | "guest" | "awa" = "ben";
const PUBLIC = /^\/v1\/(auth|localities|zones|categories|catalog|daily|shop-types|storefronts)/u;
function asTheServer() {
  const spy = globalThis.fetch as unknown as jest.Mock;
  const real = spy.getMockImplementation() as (url: unknown, init?: RequestInit) => Promise<Response>;
  spy.mockImplementation((url: unknown, init?: RequestInit) => {
    const at = new URL(String(url)).pathname;
    if (at.startsWith("/v1/") && !PUBLIC.test(at)) {
      if (who === "guest") return Promise.resolve(refusal(401, "UNAUTHENTICATED"));
      if (who === "awa" && at === "/v1/me/intents") return Promise.resolve(json(200, { items: [], next_cursor: null }));
      if (who === "awa" && at.startsWith("/v1/intents/")) return Promise.resolve(refusal(404, "NOT_FOUND"));
    }
    return real(url, init);
  });
}

async function open(url: string) {
  who = "ben";
  asTheServer();
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: TAG }));
  world.profile = { ...ben(), zones: [gounghin, pissy] };
  await renderRouter(app, { initialUrl: url });
  await settle();
}

async function signOut() {
  await tab("moi");
  await press("me-sign-out");
  who = "guest";
  await settle();
  expect(SecureStore.__items.has("mb.session")).toBe(false);
}

/** The server ended the session: found at the app's next request (src/api/session.ts). */
async function endedByServer() {
  who = "guest";
  const held = await appTokens.read();
  await act(async () => {
    if (held) await appTokens.ended(held);
  });
  await settle();
  expect(SecureStore.__items.has("mb.session")).toBe(false);
}

/** « Modifier ma recherche », open in Recherches with a new budget typed. */
async function openEdit() {
  const intent = published({ description: WORDS });
  await open("/accueil");
  await tab("recherches");
  await press(`mine-${intent.id}`);
  await go(`/recherches/${intent.id}/modifier`);
  await press("compose-precise");
  await fireEvent.changeText(screen.getByTestId("compose-budget"), BUDGET);
  await settle();
  expect(drawn()).toMatch(AMOUNT);
  expect(drawn()).toContain(WORDS);
  return intent;
}
const nothingOfBen = () => {
  expect(drawn()).not.toMatch(AMOUNT);
  expect(drawn()).not.toContain(WORDS);
};

test("signed out with a request open in Recherches: Moi for a guest, and Recherches on its first page", async () => {
  await openEdit();
  await signOut();
  expect(path()).toBe("/moi");
  expect(screen.getByTestId("me-sign-in")).toBeTruthy();
  nothingOfBen();
  await tab("recherches");
  expect(path()).toBe("/recherches");
  nothingOfBen();
});

test("the next account finds its own Recherches, never the page left open", async () => {
  await openEdit();
  await signOut();
  await press("me-sign-in");
  who = "awa";
  world.profile = { ...ben(), zones: [pissy] };
  await signInThroughB02();
  await settle(2000);
  expect(path()).toBe("/moi");
  nothingOfBen();
  await tab("recherches");
  expect(path()).toBe("/recherches");
  nothingOfBen();
});

test("ended by the server on a private page: asked to sign in, with its tab beneath", async () => {
  await openEdit();
  await endedByServer();
  expect(path()).toBe("/connexion");
  nothingOfBen();
  expect(await pressBack()).toBe(true);
  await settle();
  expect(path()).toBe("/recherches");
  nothingOfBen();
});

test("a pack's page is anyone's: it stays when the session ends, its own page for a guest", async () => {
  follow(TCL, []);
  await open(`/prix-du-jour/${TCL.id}`);
  await endedByServer();
  expect(path()).toBe(`/prix-du-jour/${TCL.id}`);
  expect(screen.queryByTestId("signin-phone")).toBeNull();
});

test("Espace Pro ended by the server: asked to sign in to come back to it, and Moi beneath", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  await open("/pro/accueil");
  await endedByServer();
  expect(path()).toBe("/connexion");
  await act(() => {
    router.back();
  });
  await settle();
  expect(path()).toBe("/moi");
  expect(screen.getByTestId("me-sign-in")).toBeTruthy();
});

test("the words typed in Trouve-moi ça go with the session, and closing the page keeps none of them", async () => {
  await open("/accueil");
  await go("/trouve-moi-ca");
  await fireEvent.changeText(screen.getByTestId("find-words"), "machine à coudre");
  await settle();
  await endedByServer();
  expect(path()).toBe("/trouve-moi-ca");
  expect(screen.getByTestId("find-words").props.value).toBe("");
  expect(drawn()).not.toContain("machine à coudre");
  // Neither on the phone nor in memory, as a draft of the session that's over.
  expect(await AsyncStorage.getItem(FIND_DRAFT)).toBeNull();
  expect(queryClient.getQueryData(keys.findDraft(TAG))).toBeUndefined();
});

test("signing in again from there comes back to the tab, and what that session leaves closes with it too", async () => {
  await openEdit();
  await endedByServer();
  who = "ben";
  await signInThroughB02();
  await settle(2000);
  expect(path()).toBe("/recherches");
  // A session begun by signing in, not found at launch: its late answer is dropped the same.
  const tag = (JSON.parse(SecureStore.__items.get("mb.session") ?? "{}") as { cache_tag: string }).cache_tag;
  await act(async () => {
    await saveDraft(tag, draft());
    await queryClient.invalidateQueries({ queryKey: keys.findDraft(tag) });
  });
  await go("/trouve-moi-ca/apercu");
  const answer = late("POST /v1/intents");
  await press("preview-publish");
  expect(sent("POST", "/v1/intents")).toHaveLength(1);
  await act(() => {
    router.dismissAll();
  });
  await signOut();
  await answer();
  expect(path()).toBe("/moi");
  expect(queryClient.getQueryData(keys.intent("int_2"))).toBeUndefined();
  nothingOfBen();
});

test("the page on the screen is never drawn once more for a guest", async () => {
  const draws: string[] = [];
  let pages = 0;
  function Page() {
    const [id] = useState(() => (pages += 1));
    const { session: now } = useSession();
    draws.push(`${String(id)} ${now.status}`);
    return null;
  }
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: TAG }));
  await renderRouter({
    _layout: () => (
      <SessionProvider>
        <Pages />
      </SessionProvider>
    ),
    index: () => null,
    accueil: Page,
  });
  await act(() => {
    router.push("/accueil");
  });
  await settle();
  expect(draws).toContain("1 signedIn");
  await endedByServer();
  expect(draws).toContain("2 guest");
  expect(draws).not.toContain("1 guest");
});

test.each(["photo", "document"] as const)("a %s picked once the session is over is deleted at once", async (what) => {
  resetFiles();
  const folder = what === "photo" ? "ImagePicker" : "DocumentPicker";
  const uri = `${CACHE}${folder}/cnib.jpg`;
  let choose: () => void = () => undefined;
  jest
    .requireMock<{ __queue: unknown[] }>(what === "photo" ? "expo-image-picker" : "expo-document-picker")
    .__queue.push(
      new Promise((resolve) => {
        choose = () => {
          putFile(uri, 10);
          resolve({ canceled: false, assets: [{ uri }] });
        };
      }),
    );
  await open("/accueil");
  const picking = what === "photo" ? pickPhoto("gallery") : pickDocument();
  await settle();
  await endedByServer();
  choose();
  expect(await picking).toEqual({ kind: "cancelled" });
  expect(filesLeft()).toEqual([]);
});

const draft = (more: Partial<FindDraft> = {}): FindDraft => ({
  words: "smart tv",
  chosen: { kind: "family", id: TV_FAMILY.id, title: TV_FAMILY.title, version: 1 },
  keptAt: new Date(Date.now() - 60_000).toISOString(),
  terms: {
    entryId: TV_FAMILY.id,
    answers: {},
    condition: "new",
    quantity: "1",
    warranty: "not_needed",
    alternatives: true,
    description: WORDS,
    budget: BUDGET,
    budgetFor: "1",
    photoId: null,
  },
  ...more,
});

/** The next answer to `at`, sent and kept by the server, but heard by the phone only when `release` runs. */
function late(at: string) {
  let release: () => void = () => undefined;
  reply(at, (next) => {
    const answer = next();
    return new Promise((resolve) => {
      release = () => {
        resolve(answer);
      };
    });
  });
  return async () => {
    await act(async () => {
      release();
      await jest.advanceTimersByTimeAsync(1000);
    });
  };
}

async function publishing() {
  await saveDraft(TAG, draft());
  await open("/accueil");
  await go("/trouve-moi-ca/apercu");
  const answer = late("POST /v1/intents");
  await press("preview-publish");
  expect(sent("POST", "/v1/intents")).toHaveLength(1);
  return answer;
}

test("a publication answered after signing out opens nothing and keeps nothing of the request", async () => {
  const answer = await publishing();
  await act(() => {
    router.dismissAll();
  });
  await signOut();
  await answer();
  expect(path()).toBe("/moi");
  expect(screen.queryByTestId("published")).toBeNull();
  nothingOfBen();
  expect(queryClient.getQueryData(keys.intent("int_1"))).toBeUndefined();
  expect(await AsyncStorage.getItem(FIND_DRAFT)).toBeNull();
});

test("a publication answered once its page was left opens over nothing: the request is in Recherches, its draft gone", async () => {
  const answer = await publishing();
  await act(() => {
    router.dismissAll();
  });
  await tab("bons-plans");
  await answer();
  expect(path()).toBe("/bons-plans");
  expect(screen.queryByTestId("published")).toBeNull();
  expect(await AsyncStorage.getItem(FIND_DRAFT)).toBeNull();
  await tab("recherches");
  expect(screen.getByTestId("mine-int_1")).toBeTruthy();
});

test("a publication answered one step back in the same search is told: Recherche publiée, over Recherches", async () => {
  const answer = await publishing();
  await act(() => {
    router.replace("/trouve-moi-ca/composer");
  });
  await settle();
  await answer();
  expect(path()).toBe("/trouve-moi-ca/publiee");
  expect(screen.getByTestId("published")).toBeTruthy();
  expect(await AsyncStorage.getItem(FIND_DRAFT)).toBeNull();
});

test("one step back with the budget changed since: told, and the changed draft stays", async () => {
  const answer = await publishing();
  await act(() => {
    router.replace("/trouve-moi-ca/composer");
  });
  await settle();
  await fireEvent.changeText(screen.getByTestId("compose-budget"), "90000");
  await settle();
  await answer();
  expect(path()).toBe("/trouve-moi-ca/publiee");
  expect(await AsyncStorage.getItem(FIND_DRAFT)).toContain("90000");
});

test("a new search begun since: the late answer opens nothing over it, and its words stay", async () => {
  const answer = await publishing();
  await act(() => {
    router.dismissAll();
  });
  await go("/trouve-moi-ca");
  await fireEvent.changeText(screen.getByTestId("find-words"), "machine à coudre");
  await answer();
  expect(path()).toBe("/trouve-moi-ca");
  expect(screen.getByTestId("find-words").props.value).toBe("machine à coudre");
});

test("a draft changed since its publication went stays, once that publication is answered", async () => {
  const answer = await publishing();
  await act(() => {
    router.replace("/trouve-moi-ca/composer");
  });
  await settle();
  await fireEvent.changeText(screen.getByTestId("compose-budget"), "90000");
  await settle();
  await act(() => {
    router.dismissAll();
  });
  await settle();
  await answer();
  expect(path()).toBe("/accueil");
  expect(sent("POST", "/v1/intents")).toHaveLength(1);
  expect(await AsyncStorage.getItem(FIND_DRAFT)).toContain("90000");
});

test("a publication with no answer, its session ended: the draft isn't written again", async () => {
  await saveDraft(TAG, draft());
  await open("/accueil");
  await go("/trouve-moi-ca/apercu");
  let lose: () => void = () => undefined;
  reply(
    "POST /v1/intents",
    new Promise((_, reject) => {
      lose = () => {
        reject(new TypeError("Network request failed"));
      };
    }),
  );
  await press("preview-publish");
  await endedByServer();
  await act(async () => {
    lose();
    await jest.advanceTimersByTimeAsync(1000);
  });
  expect(await AsyncStorage.getItem(FIND_DRAFT)).toBeNull();
  nothingOfBen();
});

test("a product gone from the catalog, said once the page was left: nothing opens", async () => {
  await saveDraft(TAG, draft());
  await open("/accueil");
  await go("/trouve-moi-ca/apercu");
  let refuse: () => void = () => undefined;
  reply(
    "POST /v1/intents",
    new Promise((resolve) => {
      refuse = () => {
        resolve(refusal(404, "NOT_FOUND"));
      };
    }),
  );
  await press("preview-publish");
  await act(() => {
    router.dismissAll();
  });
  await tab("bons-plans");
  await act(async () => {
    refuse();
    await jest.advanceTimersByTimeAsync(1000);
  });
  expect(path()).toBe("/bons-plans");
  expect(await AsyncStorage.getItem(FIND_DRAFT)).toContain("smart tv");
});

/** A product a shop proposes, half written. */
const fields: ProposalFields = {
  category: null,
  product: "Ventilateur",
  brand: "",
  model: "",
  container: "",
  size: "",
  unit: null,
  count: "",
  condition: "new",
  consent: false,
  attributes: {},
};
test("a shop's proposal isn't kept for a session that's over", async () => {
  sessionStarted("tag-awa");
  await keepProposal("tag-awa", "brn_1", fields);
  expect(SecureStore.__items.get(PRO_PROPOSALS)).toContain("Ventilateur");
  sessionOver();
  await dropProposal("brn_1");
  await keepProposal("tag-awa", "brn_1", fields);
  expect(keptProposal("brn_1")).toBeNull();
  expect(SecureStore.__items.get(PRO_PROPOSALS)).toBeUndefined();
});

test("a suggestion answered after signing out writes nothing back on the phone", async () => {
  await saveDraft(TAG, draft({ words: "ventilateur sur pied", chosen: null }));
  await open("/accueil");
  await go("/trouve-moi-ca/suggerer");
  const answer = late("POST /v1/catalog/suggestions");
  await press("suggest-send");
  expect(sent("POST", "/v1/catalog/suggestions")).toHaveLength(1);
  await act(() => {
    router.dismissAll();
  });
  await signOut();
  await answer();
  expect(path()).toBe("/moi");
  expect(await AsyncStorage.getItem(FIND_DRAFT)).toBeNull();
  expect(queryClient.getQueryData(keys.suggestion("sug_1"))).toBeUndefined();
  expect(drawn()).not.toContain("ventilateur sur pied");
});

test.each([
  ["/", { tab: "/accueil" }],
  ["/accueil", { tab: "/accueil" }],
  ["/mes-zones", { tab: "/accueil" }],
  ["/bons-plans", { tab: "/bons-plans" }],
  ["/recherches", { tab: "/recherches" }],
  ["/moi", { tab: "/moi" }],
  // Anyone's pages.
  ["/prix-du-jour", { tab: "/accueil", page: "/prix-du-jour" }],
  ["/proposer-un-produit", { tab: "/accueil", page: "/prix-du-jour" }],
  ["/prix-du-jour/zones", { tab: "/accueil", page: "/prix-du-jour" }],
  ["/prix-du-jour/var_tcl_43", { tab: "/accueil", page: "/prix-du-jour/var_tcl_43" }],
  ["/prix-du-jour/var_tcl_43/alerte", { tab: "/accueil", page: "/prix-du-jour/var_tcl_43" }],
  ["/prix-du-jour/var_tcl_43/reserver", { tab: "/accueil", page: "/prix-du-jour/var_tcl_43" }],
  ["/boutique/sto_awa", { tab: "/accueil", page: "/boutique/sto_awa" }],
  ["/plans-d-offre/pl_1", { tab: "/bons-plans", page: "/plans-d-offre/pl_1" }],
  ["/plans-d-offre/pl_1/conditions", { tab: "/bons-plans", page: "/plans-d-offre/pl_1" }],
  ["/trouve-moi-ca", { tab: "/accueil", page: "/trouve-moi-ca" }],
  ["/trouve-moi-ca/composer", { tab: "/accueil", page: "/trouve-moi-ca" }],
  // The account's.
  ["/recherches/int_1/offres", { tab: "/recherches", signIn: "/recherches" }],
  ["/prix-du-jour/demandes", { tab: "/recherches", signIn: "/recherches" }],
  ["/prix-du-jour/alertes/alr_1", { tab: "/recherches", signIn: "/recherches" }],
  ["/reserver", { tab: "/recherches", signIn: "/recherches" }],
  ["/reservations/res_1", { tab: "/moi", signIn: "/moi" }],
  ["/paiements", { tab: "/moi", signIn: "/moi" }],
  ["/moi/preferences", { tab: "/moi", signIn: "/moi" }],
  ["/pro/ventes/comptoir", { tab: "/moi", signIn: "/pro/accueil" }],
  ["/ailleurs", { tab: "/moi", signIn: "/moi" }],
])("a session that ends on %s opens again on its place", (from, to) => {
  expect(reopenAt(from)).toEqual(to);
});

// What a session began can outlast it, and what the phone holds of it takes a moment to delete.

/** The end of the session, begun and not waited for: signed out from Moi, or found by a request. */
const ENDS = ["signed out", "ended by the server"] as const;
async function beginEnd(how: (typeof ENDS)[number]) {
  if (how === "signed out") {
    who = "guest";
    await fireEvent.press(screen.getByTestId("me-sign-out"));
    return;
  }
  who = "guest";
  const held = await appTokens.read();
  if (held) void appTokens.ended(held).catch(() => undefined);
}

/** Ben's shop, on a lead whose offer is being written. */
async function openOffer() {
  world.profile = ben();
  addMerchant("Maison Awa", [gounghin], "approved");
  registered("brn_mer_1_1", TCL, { condition: "used", availability: "available" });
  const lead = addLead("brn_mer_1_1", { condition: "used" });
  await open(`/pro/demandes/demande?id=${lead.id}`);
  await fireEvent.changeText(screen.getByTestId("offer-unit-price"), "135000");
  return lead;
}

test.each(ENDS)(
  "%s: the pages close before the phone is cleared, so nothing typed there is kept again",
  async (how) => {
    const lead = await openOffer();
    await settle();
    expect(keptOffer("brn_mer_1_1", lead.id, null)).toMatchObject({ unitPrice: "135000" });
    await act(() => keepProposal(TAG, "brn_mer_1_1", fields));
    // A Plan d'offre being written, its prices with it (M13).
    await act(() => {
      changePlan(TAG, "brn_mer_1_1", "bpr_1", { places: "30" });
    });
    await settle(1000);
    expect(SecureStore.__items.get(PRO_PLANS)).toContain('"places":"30"');
    expect(draftKindsFor("brn_mer_1_1")).toEqual(["answer", "proposal", "plan"]);
    const kept = keptOffer("brn_mer_1_1", lead.id, null);
    // The last key: its keep is due while the phone's notes are being deleted, slowly.
    await fireEvent.changeText(screen.getByTestId("offer-unit-price"), "136000");
    if (how === "signed out")
      await act(async () => {
        router.replace("/moi");
        await jest.advanceTimersByTimeAsync(20);
      });
    deletions = async (key) => {
      await new Promise((resolve) => setTimeout(resolve, 800));
      SecureStore.__items.delete(key);
    };
    await act(async () => {
      await beginEnd(how);
      await jest.advanceTimersByTimeAsync(20);
    });
    expect(screen.queryByTestId("offer-unit-price")).toBeNull();
    expect(screen.queryByTestId("me-sign-out")).toBeNull();
    expect(keptOffer("brn_mer_1_1", lead.id, null)).toBeNull();
    expect(keptProposal("brn_mer_1_1")).toBeNull();
    expect(draftKindsFor("brn_mer_1_1")).toBeNull();
    // A keep that comes even now, the form's last, keeps nothing.
    if (kept !== null && kept !== "stale") await keepOffer(TAG, "brn_mer_1_1", lead.id, kept, null);
    changePlan(TAG, "brn_mer_1_1", "bpr_1", { places: "31" });
    expect(keptOffer("brn_mer_1_1", lead.id, null)).toBeNull();
    await settle(5000);
    // Open again, for a guest, with nothing of the offer left.
    expect(path()).toBe(how === "signed out" ? "/moi" : "/connexion");
    expect(SecureStore.__items.has("mb.session")).toBe(false);
    expect(SecureStore.__items.has(PRO_OFFERS)).toBe(false);
    expect(SecureStore.__items.has(PRO_PROPOSALS)).toBe(false);
    expect(SecureStore.__items.has(PRO_PLANS)).toBe(false);
  },
);

test("the phone refuses to delete the session the server ended: the pages close and the app opens again all the same", async () => {
  await open("/moi/preferences");
  deletions = () => Promise.reject(new Error("Keystore"));
  await act(async () => {
    await beginEnd("ended by the server");
  });
  await settle();
  expect(path()).toBe("/connexion");
  expect(screen.getByTestId("signin-phone")).toBeTruthy();
});

test.each(["another person", "the same person"])(
  "a photo still on its way when the session ends: nothing that follows it goes once %s has signed in",
  async (next) => {
    await openOffer();
    await press("offer-confirm");
    await press("offer-warranty");
    await press("offer-warranty-12");
    nextPhoto({ name: "tele.jpg" });
    await press("offer-add-photo");
    await press("offer-preview");
    const put = held();
    reply(`PUT ${STORAGE}`, put.reply);
    await press("offer-send");
    expect(world.calls.filter((call) => call.host === STORAGE)).toHaveLength(1);
    await endedByServer();
    who = next === "the same person" ? "ben" : "awa";
    await signInThroughB02();
    await settle(2000);
    const before = world.calls.length;
    const at = path();
    await put.release();
    await settle(3000);
    expect(world.calls.slice(before).map((call) => `${call.method} ${call.path}`)).toEqual([]);
    expect(path()).toBe(at);
  },
);

test("two answers find the session over at once: it ends once, and neither page is answered", async () => {
  await open("/moi/preferences");
  for (const route of ["GET /v1/me/intents", "GET /v1/me/reservations"]) reply(route, refusal(401, "UNAUTHENTICATED"));
  reply("POST /v1/auth/refresh", refusal(401, "UNAUTHENTICATED"));
  const given: string[] = [];
  await act(async () => {
    void api({ method: "GET", path: "/v1/me/intents" }).then(() => given.push("intents"));
    void api({ method: "GET", path: "/v1/me/reservations" }).then(() => given.push("reservations"));
    await jest.advanceTimersByTimeAsync(2000);
  });
  expect(sent("POST", "/v1/auth/refresh")).toHaveLength(1);
  expect(given).toEqual([]);
  expect(path()).toBe("/connexion");
  expect(SecureStore.__items.has("mb.session")).toBe(false);
});

test("tokens renewed after signing out and another sign-in: the new session is untouched, and the late answer isn't given", async () => {
  await open("/moi");
  reply("GET /v1/me/intents", refusal(401, "UNAUTHENTICATED"));
  const refresh = held();
  reply("POST /v1/auth/refresh", refresh.reply);
  const given: string[] = [];
  await act(async () => {
    void api({ method: "GET", path: "/v1/me/intents" }).then(() => given.push("intents"));
    await jest.advanceTimersByTimeAsync(500);
  });
  await signOut();
  await press("me-sign-in");
  who = "awa";
  await signInThroughB02();
  await settle(2000);
  const stored = SecureStore.__items.get("mb.session");
  const before = world.calls.length;
  await refresh.release();
  await settle(2000);
  expect(SecureStore.__items.get("mb.session")).toBe(stored);
  expect(given).toEqual([]);
  expect(world.calls.slice(before)).toEqual([]);
  expect(path()).toBe("/moi");
});

test("signed out offline: closed at once, and only the end still to tell the server is left on the phone", async () => {
  const intent = published({ description: WORDS });
  await open(`/recherches/${intent.id}`);
  await tab("moi");
  await act(() => {
    onlineManager.setOnline(false);
  });
  (globalThis.fetch as unknown as jest.Mock).mockImplementation(() =>
    Promise.reject(new TypeError("Network request failed")),
  );
  await press("me-sign-out");
  await settle(3000);
  expect(path()).toBe("/moi");
  expect(drawn()).not.toContain(WORDS);
  const kept = await Promise.all((await AsyncStorage.getAllKeys()).map((key) => AsyncStorage.getItem(key)));
  expect(kept.join(" ")).not.toContain(WORDS);
  expect([...SecureStore.__items.keys()].sort()).toEqual(["mb.installation", "mb.signout.pending"]);
});

test.each(ENDS)("%s: a guest's own requests are answered", async (how) => {
  await open("/moi");
  await act(async () => {
    await beginEnd(how);
  });
  await settle();
  const given: string[] = [];
  await act(async () => {
    void api({ method: "GET", path: "/v1/categories" }).then(() => given.push("categories"));
    await jest.advanceTimersByTimeAsync(500);
  });
  expect(given).toEqual(["categories"]);
});
