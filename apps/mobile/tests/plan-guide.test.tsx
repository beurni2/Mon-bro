// M13's terms in the shop's own words (Stage 6, slice 12; ai §10.1; docs/plans/stage-6-app-guided-terms.md), over Expo
// Router's testing library and the fake API (tests/fake-api.ts):
// - « Dire mes conditions avec mes mots » opens one session for the branch; the words go as one message on « Remplir le
//   plan », under one key across a retry (T54), and fill the pages' own fields, which the shop checks one page at a time;
// - nothing is published by it, and what the shop didn't say stays as it was (T67);
// - the plan's pages as they were whenever the guidance can't serve (T69), and for an answer that comes too late;
// - the session discarded once when M13 closes (T20), and its words kept nowhere (T68).
import { dehydrate, onlineManager } from "@tanstack/react-query";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";

import { persistOptions } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { tp } from "../src/copy/index.ts";
import { forgetDrafts } from "../src/pro/drafts.ts";
import { forgetPlans, planDraft } from "../src/pro/planDrafts.ts";
import { NEW_PLAN } from "../src/pro/planForm.ts";
import { tooManyPro } from "../src/pro/ProductsFlow.tsx";
import {
  addMerchant,
  app,
  ben,
  gounghin,
  held,
  installFakeApi,
  pissy,
  pressBack,
  refusal,
  registered,
  removeFakeApi,
  reply,
  sent,
  session,
  stockAt,
  TCL,
  world,
  type Entry,
} from "./fake-api.ts";
import { forgetLayout, laidOut } from "./laid-out.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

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
  forgetPlans();
  onlineManager.setOnline(true);
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const BRANCH = "brn_mer_1_1";
const FAN: Entry = { ...TCL, id: "var_ventilateur", title: "Ventilateur sur pied 16 pouces", attributes: [] };
const PRODUCT = `bpr_1_${FAN.id}`;
const NOTE = "mb.pro.plans.v1";
const GUIDE = `/v1/branches/${BRANCH}/campaign-guidance`;
const at = (n = 1) => `${GUIDE}/aig_plan_${String(n)}`;
const MESSAGES = `${at()}/messages`;
const WORDS = "30 pièces, 15 000 au début, 13 500 à partir de 10, 12 000 à partir de 20, acompte 3 000";
const OPEN_DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const network = () => Promise.reject(new TypeError("Network request failed"));

const settle = (ms = 700) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
const type = (testID: string, text: string) => fireEvent.changeText(screen.getByTestId(testID), text);
const plain = (text: unknown) => String(text).replace(/\s+/gu, " ").trim();
const valueOf = (testID: string) => plain(screen.getByTestId(testID).props.value);
const textOf = (testID: string) => {
  const words: string[] = [];
  const read = (node: unknown): void => {
    if (typeof node === "string") words.push(node);
    else if (node !== null && typeof node === "object") (node as { children?: unknown[] }).children?.forEach(read);
  };
  read(screen.getByTestId(testID));
  return plain(words.join(" "));
};

/** Boutique A in Gounghin (and Pissy) with 38 fans in stock, on M13's first page, then the words' step. */
async function open({ on = true, describe = true, zones = [gounghin] } = {}) {
  addMerchant("Boutique A", zones, "approved");
  const branch = world.branches.get(BRANCH);
  if (branch) branch.hours = OPEN_DAYS.map((day) => ({ day, opens: "08:00", closes: "18:00" }));
  registered(BRANCH, FAN, { availability: "available" });
  stockAt(BRANCH, { id: FAN.id, label: FAN.title } as never, { on_hand: 38 });
  world.planGuide.on = on;
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
  await renderRouter(app, { initialUrl: `/pro/offres/creer/pieces?produit=${PRODUCT}` });
  await settle();
  if (describe) await press("plan-say");
}
/** M03's switch, as the header's button opens it. */
async function switchTo(branchId: string) {
  await press("pro-switch");
  await press(`switch-branch-${branchId}`);
  await press("switch-open");
}
async function say(words = WORDS) {
  await type("plan-describe-words", words);
  await press("plan-describe-fill");
}

test("the terms said in one sentence fill the three pages, each saying what to check until the shop goes past it", async () => {
  await open();
  expect(screen.getByTestId("plan-describe")).toBeTruthy();
  expect(sent("POST", GUIDE)).toHaveLength(1);
  // Nothing goes as the shop types.
  await type("plan-describe-words", WORDS);
  await settle(2_000);
  expect(sent("POST", MESSAGES)).toHaveLength(0);
  const announced = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  announced.mockClear();
  await press("plan-describe-fill");
  const [message, ...others] = sent("POST", MESSAGES);
  expect(others).toEqual([]);
  expect(message).toMatchObject({ body: { text: WORDS }, ifMatch: '"1"' });
  expect(message?.key).toMatch(/^[0-9a-f-]{36}$/u);

  expect(screen.getByTestId("plan-pieces")).toBeTruthy();
  expect(valueOf("plan-places")).toBe("30");
  const first =
    "Rempli d’après vos mots : garantie, pièces, prix, acompte, jour de fin, heure de fin et jours de retrait. À vérifier. Ce plan n’a pas de minimum : il a lieu dès la première pièce réservée.";
  expect(textOf("plan-said")).toBe(first);
  expect(announced.mock.calls.map(([words]) => plain(words))).toContain(first);

  await press("plan-next");
  expect(textOf("plan-said")).toBe("Rempli d’après vos mots : prix et acompte. À vérifier.");
  expect([1, 2, 3].map((row) => valueOf(`plan-price-${String(row)}`))).toEqual(["15 000", "13 500", "12 000"]);
  expect([2, 3].map((row) => valueOf(`plan-from-${String(row)}`))).toEqual(["10", "20"]);
  expect(valueOf("plan-deposit")).toBe("3 000");

  await press("plan-next");
  expect(textOf("plan-said")).toBe(
    "Rempli d’après vos mots : jour de fin, heure de fin et jours de retrait. À vérifier.",
  );
  expect(valueOf("plan-end-time")).toBe("18 h");
  expect(screen.getByTestId("plan-edition")).toBeTruthy();
  // Only « Publier » publishes (T67).
  expect(sent("POST", `/v1/branches/${BRANCH}/campaigns`)).toHaveLength(0);

  // Gone past, a page doesn't say it again.
  await act(async () => {
    navigation.dismissTo(`/pro/offres/creer/pieces?produit=${PRODUCT}`);
    await jest.advanceTimersByTimeAsync(700);
  });
  expect(screen.queryByTestId("plan-said")).toBeNull();
  expect(valueOf("plan-places")).toBe("30");
});

test("what the shop typed stays where its words say nothing, and what has no one value is left to it by name", async () => {
  await open({ describe: false });
  await type("plan-places", "25");
  await press("plan-each-more");
  await press("plan-say");
  world.planGuide.next.push({ heard: { places: 30 }, unsure: ["tiers", "closes_on"] });
  await say("30 pièces, entre 12 000 et 15 000, ça finit la semaine prochaine");
  expect(valueOf("plan-places")).toBe("30");
  expect(screen.getByTestId("plan-each-value")).toHaveTextContent("2");
  expect(textOf("plan-said")).toBe(
    "Rempli d’après vos mots : pièces. À vérifier. À préciser vous-même : prix et jour de fin.",
  );
  await press("plan-warranty");
  await press("plan-warranty-12");
  await press("plan-next");
  expect(textOf("plan-said")).toBe("À préciser vous-même : prix.");
  expect(valueOf("plan-price-1")).toBe("");
});

test("a « prix de départ » said among the prices never becomes one that buyers pay (ADR-087)", async () => {
  await open();
  world.planGuide.next.push({ heard: { places: 30, tiers: [{ from: 1, unit_xof: 18_000 }] } });
  await say("30 pièces, prix de départ 18 000");
  expect(textOf("plan-said")).toBe("Rempli d’après vos mots : pièces. À vérifier. À préciser vous-même : prix.");
  await press("plan-warranty");
  await press("plan-warranty-12");
  await press("plan-next");
  expect(valueOf("plan-price-1")).toBe("");
  expect(valueOf("plan-starting")).toBe("");
});

test("more said later goes to the same session and joins what the pages hold", async () => {
  await open();
  await say();
  world.planGuide.next.push({ heard: { tiers: [{ from: 30, unit_xof: 10_000 }] } });
  await press("plan-say");
  // The words before are gone with their answer.
  expect(valueOf("plan-describe-words")).toBe("");
  await say("Et 10 000 à partir de 30");
  expect(sent("POST", GUIDE)).toHaveLength(1);
  expect(sent("POST", MESSAGES).map((one) => one.ifMatch)).toEqual(['"1"', '"2"']);
  // What the first ones filled is still to check too.
  expect(textOf("plan-said")).toMatch(
    /garantie, .*prix, .*jours de retrait\. À vérifier\. Ce plan n’a pas de minimum/u,
  );
  await press("plan-next");
  expect([1, 2, 3, 4].map((row) => valueOf(`plan-price-${String(row)}`))).toEqual([
    "15 000",
    "13 500",
    "12 000",
    "10 000",
  ]);
});

test("words that say nothing of a plan leave the page as it was, and it says so", async () => {
  await open();
  world.planGuide.next.push({ status: "awaiting_clarification" });
  await say("Bonjour");
  expect(textOf("plan-said")).toBe(plain(tp("plans.say.nothing")));
  expect(valueOf("plan-places")).toBe("");
  // Asked again, the words are still there to correct.
  await press("plan-say");
  expect(valueOf("plan-describe-words")).toBe("Bonjour");
});

test("switched off, the shop is told before it writes, and fills the plan itself (T69)", async () => {
  await open({ on: false });
  expect(screen.queryByTestId("plan-describe")).toBeNull();
  expect(textOf("plan-said")).toBe(plain(tp("plans.say.unavailable")));
  await type("plan-places", "30");
  expect(valueOf("plan-places")).toBe("30");
});

test("switched off once the shop has written its words, or an answer the app can't read: the page as it was", async () => {
  await open();
  world.planGuide.on = false;
  await say();
  expect(textOf("plan-said")).toBe(plain(tp("plans.say.unavailable")));
  expect(valueOf("plan-places")).toBe("");
  world.planGuide.on = true;
  await press("plan-say");
  const other = world.planGuide.sessions.get("aig_plan_2");
  reply(`POST ${at(2)}/messages`, () =>
    Promise.resolve(new Response(JSON.stringify({ ...other, mode: "merchant_private_offer" }), { status: 201 })),
  );
  await say();
  expect(textOf("plan-said")).toBe(plain(tp("plans.say.unavailable")));
  expect(valueOf("plan-places")).toBe("");
});

test.each([
  ["that names another branch (T20)", { branch: { id: "brn_mer_9_1" } }],
  ["whose reading failed", { status: "failed" }],
])("an answer %s fills nothing", async (_, changed: { branch?: { id: string }; status?: string }) => {
  await open();
  const held = world.planGuide.sessions.get("aig_plan_1") as unknown as { branch: object };
  const body = {
    ...held,
    version: 2,
    heard: { places: 30 },
    ...changed,
    branch: { ...held.branch, ...changed.branch },
  };
  reply(`POST ${MESSAGES}`, () => Promise.resolve(new Response(JSON.stringify(body), { status: 201 })));
  await say();
  expect(textOf("plan-said")).toBe(plain(tp("plans.say.unavailable")));
  expect(valueOf("plan-places")).toBe("");
});

test("the same answer, unchanged, is one the app reads", async () => {
  await open();
  const held = world.planGuide.sessions.get("aig_plan_1");
  const body = { ...held, version: 2, heard: { places: 30 } };
  reply(`POST ${MESSAGES}`, () => Promise.resolve(new Response(JSON.stringify(body), { status: 201 })));
  await say();
  expect(valueOf("plan-places")).toBe("30");
});

test("no answer: the words stay, and the same ones go again under the same key (T54)", async () => {
  await open();
  reply(`POST ${MESSAGES}`, network);
  await say();
  expect(screen.getByTestId("plan-describe-line")).toHaveTextContent(tp("plans.say.lostOffline"));
  expect(valueOf("plan-describe-words")).toBe(WORDS);
  await press("plan-describe-fill");
  const [lost, again] = sent("POST", MESSAGES);
  expect(again?.key).toBe(lost?.key);
  expect(valueOf("plan-places")).toBe("30");
});

test("words still being read when they go again: the session is read until it's done, then asked under the same key", async () => {
  await open();
  await type("plan-describe-words", WORDS);
  const one = world.planGuide.sessions.get("aig_plan_1");
  if (one) one.status = "understanding";
  await fireEvent.press(screen.getByTestId("plan-describe-fill"));
  await settle(100);
  expect(screen.getByTestId("plan-describe-reading")).toBeTruthy();
  if (one) Object.assign(one, { status: "ready_for_review", version: 2 });
  await settle(2_500);
  const tries = sent("POST", MESSAGES);
  expect(tries.map((each) => each.ifMatch)).toEqual(['"1"', '"2"']);
  expect(new Set(tries.map((each) => each.key)).size).toBe(1);
  expect(valueOf("plan-places")).toBe("30");
});

test("a session that never finishes reading, or a server that fails: the words are kept, to send again", async () => {
  await open();
  const one = world.planGuide.sessions.get("aig_plan_1");
  if (one) one.status = "understanding";
  await say();
  await settle(12_000);
  expect(screen.getByTestId("plan-describe-line")).toHaveTextContent(tp("plans.say.lost"));
  expect(valueOf("plan-describe-words")).toBe(WORDS);
});

test("too many tries say how long to wait", async () => {
  await open();
  reply(`POST ${MESSAGES}`, refusal(429, "RATE_LIMITED", { retry_after_seconds: 60 }));
  await say();
  expect(screen.getByTestId("plan-describe-line")).toHaveTextContent(tooManyPro(60));
});

test("what a try came to is brought into view each time: on a small phone it's under the bar", async () => {
  await open();
  await type("plan-describe-words", WORDS);
  const scrolls = laidOut("plan-describe");
  for (const nth of [1, 2]) {
    reply(`POST ${MESSAGES}`, network);
    await press("plan-describe-fill");
    expect(screen.getByTestId("plan-describe-line")).toHaveTextContent(tp("plans.say.lostOffline"));
    expect(scrolls()).toHaveLength(nth);
  }
  forgetLayout();
});

test("an ended session gives way to a new one, once", async () => {
  await open();
  const one = world.planGuide.sessions.get("aig_plan_1");
  if (one) one.status = "expired";
  await say();
  expect(sent("POST", GUIDE)).toHaveLength(2);
  expect(sent("POST", `${at(2)}/messages`)).toHaveLength(1);
  expect(valueOf("plan-places")).toBe("30");
});

test("a session refused twice is not asked for a third time", async () => {
  await open();
  reply(`POST ${MESSAGES}`, refusal(409, "SESSION_EXPIRED"));
  reply(`POST ${at(2)}/messages`, refusal(409, "SESSION_EXPIRED"));
  await say();
  expect(sent("POST", GUIDE)).toHaveLength(2);
  expect(textOf("plan-said")).toBe(plain(tp("plans.say.unavailable")));
});

test("« Remplir moi-même » and Back leave the page as it was; an answer that comes later changes nothing (T67)", async () => {
  await open();
  await press("plan-describe-close");
  expect(screen.getByTestId("plan-pieces")).toBeTruthy();
  await press("plan-say");
  const slow = held();
  reply(`POST ${MESSAGES}`, slow.reply);
  await say();
  expect(screen.getByTestId("plan-describe-reading")).toBeTruthy();
  await pressBack();
  expect(screen.getByTestId("plan-pieces")).toBeTruthy();
  await type("plan-places", "12");
  await slow.release();
  await settle();
  expect(screen.getByTestId("plan-pieces")).toBeTruthy();
  expect(valueOf("plan-places")).toBe("12");
  expect(screen.queryByTestId("plan-said")).toBeNull();
});

test("offline, the words wait: nothing is sent and nothing is lost", async () => {
  await open();
  await type("plan-describe-words", WORDS);
  await act(async () => {
    onlineManager.setOnline(false);
    await jest.advanceTimersByTimeAsync(100);
  });
  expect(screen.getByTestId("plan-describe-fill").props.accessibilityState).toMatchObject({ disabled: true });
  expect(valueOf("plan-describe-words")).toBe(WORDS);
});

test("M13 closed: its session is discarded once (T20), and neither the cache nor the phone holds its words (T68)", async () => {
  await open();
  await say();
  const kept = [
    JSON.stringify(dehydrate(queryClient, persistOptions.dehydrateOptions)),
    ...SecureStore.__items.values(),
  ].join("\n");
  expect(kept).toContain(PRODUCT);
  expect(kept).not.toContain("au début");
  expect(kept).not.toContain("aig_plan");
  await act(async () => {
    navigation.dismissTo("/pro/offres");
    await jest.advanceTimersByTimeAsync(700);
  });
  expect(sent("POST", `${at()}/discard`)).toHaveLength(1);
});

test("a session that opens after M13 closed is discarded too", async () => {
  await open({ describe: false });
  const slow = held();
  reply(`POST ${GUIDE}`, slow.reply);
  await fireEvent.press(screen.getByTestId("plan-say"));
  await act(async () => {
    navigation.dismissTo("/pro/offres");
    await jest.advanceTimersByTimeAsync(100);
  });
  await slow.release();
  await settle();
  expect(world.planGuide.sessions.size).toBe(1);
  expect(sent("POST", `${at()}/discard`)).toHaveLength(1);
});

test("a role that lost the right meanwhile is read again (T20)", async () => {
  await open();
  reply(`POST ${MESSAGES}`, refusal(403, "FORBIDDEN"));
  const before = sent("GET", "/v1/me/pro").length;
  await say();
  expect(sent("GET", "/v1/me/pro").length).toBeGreaterThan(before);
});

test("another branch chosen while the words are read: nothing is written in it, and the first one's session goes (T20)", async () => {
  await open({ zones: [gounghin, pissy] });
  const slow = held();
  reply(`POST ${MESSAGES}`, slow.reply);
  await say();
  expect(screen.getByTestId("plan-describe-reading")).toBeTruthy();
  await switchTo("brn_mer_1_2");
  expect(sent("POST", `${at()}/discard`)).toHaveLength(1);
  await slow.release();
  await settle(1_500);
  expect(SecureStore.__items.get(NOTE)).toBeUndefined();
  // Back at the first, the plan is as it was.
  await switchTo(BRANCH);
  expect(planDraft(BRANCH, PRODUCT).fields).toEqual(NEW_PLAN);
  expect(planDraft("brn_mer_1_2", PRODUCT).fields).toEqual(NEW_PLAN);
});

test("away to another branch and back while the words are read: the page isn't left waiting for them", async () => {
  await open({ zones: [gounghin, pissy] });
  reply(`POST ${MESSAGES}`, held().reply);
  await say();
  // The switch is made from another tab: the plan's page stays open under its own.
  await act(async () => {
    navigation.navigate("/pro/boutique");
    await jest.advanceTimersByTimeAsync(300);
  });
  await switchTo("brn_mer_1_2");
  await switchTo(BRANCH);
  await act(async () => {
    navigation.navigate(`/pro/offres/creer/pieces?produit=${PRODUCT}`);
    await jest.advanceTimersByTimeAsync(700);
  });
  expect(screen.queryByTestId("plan-describe-reading")).toBeNull();
  await press("plan-say");
  await say();
  expect(valueOf("plan-places")).toBe("30");
});

test("another branch chosen while the session opens: the words never go, and the session is discarded", async () => {
  await open({ zones: [gounghin, pissy], describe: false });
  const slow = held();
  reply(`POST ${GUIDE}`, slow.reply);
  await press("plan-say");
  await say();
  await switchTo("brn_mer_1_2");
  await slow.release();
  await settle();
  expect(world.planGuide.sessions.size).toBe(1);
  expect(sent("POST", MESSAGES)).toHaveLength(0);
  expect(sent("POST", `${at()}/discard`)).toHaveLength(1);
});

test("the shop gone to another tab: the answer changes nothing there or here, and its words wait for it (T67)", async () => {
  await open();
  const slow = held();
  reply(`POST ${MESSAGES}`, slow.reply);
  await say();
  await act(async () => {
    navigation.navigate("/pro/boutique");
    await jest.advanceTimersByTimeAsync(300);
  });
  const announced = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  announced.mockClear();
  await slow.release();
  await settle(1_500);
  expect(announced.mock.calls.flat().join(" ")).not.toMatch(/vos mots/u);
  expect(SecureStore.__items.get(NOTE)).toBeUndefined();
  await act(async () => {
    navigation.navigate(`/pro/offres/creer/pieces?produit=${PRODUCT}`);
    await jest.advanceTimersByTimeAsync(700);
  });
  expect(valueOf("plan-describe-words")).toBe(WORDS);
  await press("plan-describe-fill");
  const [first, again] = sent("POST", MESSAGES);
  expect(again?.key).toBe(first?.key);
  expect(valueOf("plan-places")).toBe("30");
});

test("told the help isn't there while the shop is on another tab: it's said once the page is back", async () => {
  await open({ describe: false });
  world.planGuide.on = false;
  const slow = held();
  reply(`POST ${GUIDE}`, slow.reply);
  await press("plan-say");
  await act(async () => {
    navigation.navigate("/pro/boutique");
    await jest.advanceTimersByTimeAsync(300);
  });
  const announced = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  announced.mockClear();
  const said = () => announced.mock.calls.filter(([words]) => plain(words) === plain(tp("plans.say.unavailable")));
  await slow.release();
  await settle();
  expect(said()).toHaveLength(0);
  await act(async () => {
    navigation.navigate(`/pro/offres/creer/pieces?produit=${PRODUCT}`);
    await jest.advanceTimersByTimeAsync(700);
  });
  expect(textOf("plan-said")).toBe(plain(tp("plans.say.unavailable")));
  expect(said()).toHaveLength(1);
});

test("what the words left on a page not seen yet is still said after others", async () => {
  await open();
  world.planGuide.next.push(
    { heard: { places: 30 }, unsure: ["closes_on"] },
    { heard: { warranty_months: 6 } },
    { heard: { closes_on: "2026-12-11" } },
  );
  await say("30 pièces, fin la semaine prochaine");
  await press("plan-say");
  await say("garantie 6 mois");
  expect(textOf("plan-said")).toBe(
    "Rempli d’après vos mots : garantie et pièces. À vérifier. À préciser vous-même : jour de fin.",
  );
  await press("plan-say");
  await say("fin le 11 décembre");
  expect(textOf("plan-said")).toBe("Rempli d’après vos mots : garantie, pièces et jour de fin. À vérifier.");
});

test("« Continuer » is the end of the line that said the help wasn't there", async () => {
  await open({ on: false });
  await press("plan-next");
  expect(screen.queryByTestId("plan-said")).toBeNull();
});

test("the words don't change while they are read", async () => {
  await open();
  const slow = held();
  reply(`POST ${MESSAGES}`, slow.reply);
  await say();
  expect(screen.getByTestId("plan-describe-words").props.editable).toBe(false);
  await slow.release();
  await settle();
  expect(valueOf("plan-places")).toBe("30");
});

test("a session with no message left gives way to a new one, and is discarded", async () => {
  await open();
  await say();
  const one = world.planGuide.sessions.get("aig_plan_1");
  if (one) one.messages_left = 0;
  await press("plan-say");
  await say("garantie 12 mois");
  expect(sent("POST", `${at(2)}/messages`)).toHaveLength(1);
  expect(sent("POST", `${at()}/discard`)).toHaveLength(1);
});
