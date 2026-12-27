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
import { router, type Href } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { useState } from "react";

import { appTokens, queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { Pages } from "../src/nav/Pages.tsx";
import { reopenAt } from "../src/nav/reopen.ts";
import { pickDocument, pickPhoto } from "../src/pro/picked.ts";
import { dropProposal, keepProposal, keptProposal } from "../src/pro/proposalDrafts.ts";
import type { ProposalFields } from "../src/screens/Proposals.tsx";
import { saveDraft, type FindDraft } from "../src/requests/draft.ts";
import { sessionOver, sessionStarted } from "../src/session/over.ts";
import { SessionProvider, useSession } from "../src/session/SessionProvider.tsx";
import { FIND_DRAFT, PRO_PROPOSALS } from "../src/session/storage.ts";
import {
  addMerchant,
  app,
  ben,
  follow,
  gounghin,
  installFakeApi,
  json,
  pissy,
  pressBack,
  published,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  signInThroughB02,
  TCL,
  TV_FAMILY,
  world,
} from "./fake-api.ts";
import { CACHE, filesLeft, putFile, resetFiles } from "./files.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

// Each command and each session its own key, as on a phone.
let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

beforeEach(installFakeApi);
afterEach(removeFakeApi);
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

test("a shop's proposal isn't kept for a session that's over", async () => {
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
