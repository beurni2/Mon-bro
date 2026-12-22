// Slice 10 (docs/plans/stage-2-app-support.md): B30 · Assistance, over Expo Router's testing library
// and the fake API in tests/fake-api.ts:
// - the ways in: B23 « Signaler un problème » and « Suivre mon dossier » (F44, F47), B22 « Ouvrir un
//   dossier d’assistance » (F43), B24 « Obtenir de l’aide pour cet achat » (F49), each with its
//   reference carried;
// - F51: one key per case (T54); the photo sent on its own and given by its id; what's written kept in
//   memory until it's sent; a try with no answer held and sent again as it was; a case that stands, a
//   reservation that ended, another's (T7);
// - F52: the case opened once while its photo is on its way, or failed; the photo alone sent again;
// - F53 to F55: the history, a precision, the appeal once; offline; a case that isn't the buyer's;
// - nothing of a case on the phone's storage, and no photo's signed address kept anywhere (T14).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { onlineManager } from "@tanstack/react-query";
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { tooManyTitle } from "../src/screens/failures.ts";
import {
  app,
  ben,
  EVIDENCE_SENTINEL,
  held,
  installFakeApi,
  pressBack,
  published,
  refusal,
  removeFakeApi,
  reply,
  reservation,
  sent,
  session,
  STORAGE,
  supportCase,
  theirOffer,
  world,
  type FakeCase,
  type FakeReservation,
} from "./fake-api.ts";
import { filesLeft, nextPhoto } from "./files.ts";
import { persisted } from "./persisted.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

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

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

async function open(url: string) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
  await renderRouter(app, { initialUrl: url });
  await settle();
}

async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}

const goBack = async () => {
  await act(() => {
    void testRouter.back();
  });
  await settle();
};

async function write(testID: string, words: string) {
  await fireEvent.changeText(screen.getByTestId(testID), words);
  await settle();
}

const disabled = (testID: string) =>
  (screen.getByTestId(testID).props.accessibilityState as { disabled?: boolean } | undefined)?.disabled === true;

/** The server did it, and its answer was lost on the way. */
const LOST_ON_THE_WAY = (next: () => Response) => {
  next();
  return Promise.reject(new Error("network"));
};

const STATEMENT = "Le produit présenté ne correspond pas à l’offre. Je n’ai pas accepté la remise.";
const CASES = "/v1/support-cases";
const messages = (id: string) => `${CASES}/${id}/messages`;

/** Ben's Hisense at Wend Électronique · Pissy, to collect. */
function toCollect(more: Partial<FakeReservation> = {}): FakeReservation {
  const intent = published({ offers_received: 1, state: "reserved" });
  return reservation(theirOffer(intent, { state: "reserved" }), more);
}

/** The same, handed over: what B24 is about. */
function bought(): FakeReservation {
  const done = toCollect({ purchase_id: "pur_b30", state: "collected" });
  world.handedOver.pur_b30 = "2026-12-09T07:00:00.000Z";
  world.counterReceipts.pur_b30 = "A-3218";
  return done;
}

const decided = (more: Partial<FakeCase> = {}): Partial<FakeCase> => ({
  state: "resolved",
  on_hold: false,
  resolution: {
    outcome: "reservation_cancelled",
    message: "Le produit ne correspondait pas à l’offre. L’achat n’a pas été remis.",
    decided_at: world.intentTime,
    money: { paid_online_xof: 0, paid_at_counter_xof: 0, refund_due_xof: 0 },
  },
  ...more,
});

async function onThePhone() {
  const stored = await AsyncStorage.multiGet(await AsyncStorage.getAllKeys());
  return JSON.stringify([stored, [...SecureStore.__items.values()]]);
}

describe("the ways in", () => {
  test("B23 « Signaler un problème » opens the form about that reservation, and the case it sends holds the pickup (F44, F51, F47)", async () => {
    const mine = toCollect();
    await open(`/retrait/${mine.id}`);
    await press("pickup-report");
    expect(testRouter.canGoBack()).toBe(true);
    expect(await screen.findByTestId("support-form")).toBeTruthy();
    expect(screen.getByTestId("support-about")).toHaveTextContent(/Hisense.*Wend Électronique · Pissy/u);
    expect(screen.getByTestId("support-holds")).toHaveTextContent(tb("support.holds"));
    expect(disabled("support-send")).toBe(true);
    await write("support-text", `  ${STATEMENT}  `);
    await press("support-send");
    const [call] = sent("POST", CASES);
    expect(call?.body).toEqual({
      kind: "pickup_problem",
      subject: { type: "reservation", id: mine.id },
      statement: STATEMENT,
    });
    expect(call?.key).toMatch(/^00000000-/u);
    // The case's own page, over B23, which now says the pickup is suspended.
    expect(await screen.findByTestId("case")).toBeTruthy();
    expect(screen.getByTestId("case-state")).toHaveTextContent(tb("support.badges.open"));
    expect(screen.getByTestId("case-status")).toHaveTextContent(new RegExp(tb("support.holdBody"), "u"));
    await goBack();
    expect(await screen.findByTestId("pickup-held")).toBeTruthy();
    expect(screen.queryByTestId("pickup-report")).toBeNull();
    expect(screen.getByTestId("pickup-case")).toHaveTextContent(/Dossier .* · ouvert le 9 décembre à 8 h/u);
    await press("pickup-follow");
    expect(await screen.findByTestId("case")).toBeTruthy();
    expect(sent("POST", CASES)).toHaveLength(1);
  });

  test("B22 of a suspended shop offers « Ouvrir un dossier d’assistance » (F43), then « Suivre mon dossier » while a case holds it", async () => {
    const mine = toCollect({ branch_standing: "suspended" });
    await open(`/reservations/${mine.id}`);
    expect(await screen.findByTestId("reservation-suspended")).toHaveTextContent(
      new RegExp(tb("reserve.suspendedHelp"), "u"),
    );
    expect(sent("GET", "/v1/me/support-cases")).toHaveLength(0);
    await press("reservation-open-case");
    expect(await screen.findByTestId("support-form")).toBeTruthy();
    await write("support-text", STATEMENT);
    await press("support-send");
    expect(await screen.findByTestId("case")).toBeTruthy();
    await press("case-reservation");
    expect(await screen.findByTestId("reservation")).toBeTruthy();
    expect(screen.queryByTestId("reservation-open-case")).toBeNull();
    await press("reservation-follow");
    expect(await screen.findByTestId("case")).toBeTruthy();
  });

  test("a reservation to collect at an open shop offers no case on B22, and one ended by a case leads to its decision", async () => {
    const mine = toCollect();
    await open(`/reservations/${mine.id}`);
    expect(await screen.findByTestId("reservation")).toBeTruthy();
    expect(screen.queryByTestId("reservation-open-case")).toBeNull();
    expect(screen.queryByTestId("reservation-follow")).toBeNull();
    expect(sent("GET", "/v1/me/support-cases")).toHaveLength(0);
    await screen.unmount();
    queryClient.clear();
    supportCase(mine, decided());
    mine.state = "resolved";
    await open(`/reservations/${mine.id}`);
    await press("reservation-follow");
    expect(await screen.findByTestId("case-status")).toHaveTextContent(
      new RegExp(tb("support.outcomes.reservation_cancelled"), "u"),
    );
  });

  test("B24 « Obtenir de l’aide pour cet achat » opens the form about the purchase, which holds nothing (F49)", async () => {
    bought();
    await open("/recu/pur_b30");
    await press("receipt-help");
    expect(await screen.findByTestId("support-form")).toBeTruthy();
    expect(screen.getByTestId("support-about")).toHaveTextContent(/Payé au comptoir/u);
    expect(screen.queryByTestId("support-holds")).toBeNull();
    await write("support-text", STATEMENT);
    await press("support-send");
    expect(sent("POST", CASES)[0]?.body).toEqual({
      kind: "purchase_problem",
      subject: { type: "purchase", id: "pur_b30" },
      statement: STATEMENT,
    });
    expect(await screen.findByTestId("case")).toBeTruthy();
    expect(screen.getByTestId("case-status")).not.toHaveTextContent(new RegExp(tb("support.holdBody"), "u"));
    await press("case-receipt");
    expect(await screen.findByTestId("receipt-form")).toBeTruthy();
  });
});

describe("F51 · Joindre une preuve", () => {
  test("a photo ready by then goes with the case by its id; its copy leaves the phone", async () => {
    const mine = toCollect();
    await open(`/assistance/nouveau?reservation=${mine.id}`);
    const uri = nextPhoto({ name: "preuve.jpg" });
    await press("support-photo-add");
    expect(await screen.findByTestId("support-photo-sent")).toBeTruthy();
    expect(sent("POST", "/v1/me/uploads")[0]?.body).toMatchObject({ purpose: "case_evidence" });
    const puts = world.calls.filter((call) => call.host === STORAGE);
    expect(puts).toHaveLength(1);
    expect(puts[0]?.headers).not.toHaveProperty("Authorization");
    expect(filesLeft()).not.toContain(uri);
    await write("support-text", STATEMENT);
    await press("support-send");
    expect(sent("POST", CASES)[0]?.body).toMatchObject({ photo_upload_ids: ["upl_1"] });
    expect(await screen.findByTestId("case")).toBeTruthy();
    expect(screen.queryByTestId("support-photo-pending")).toBeNull();
    // The signed address of the photo, in the answer, is kept nowhere (T14).
    expect(
      JSON.stringify(
        queryClient
          .getQueryCache()
          .getAll()
          .map((one) => one.state.data),
      ),
    ).not.toContain(EVIDENCE_SENTINEL);
  });

  test("Back keeps what was written and the photo already sent, in memory alone (F51's note)", async () => {
    const mine = toCollect();
    await open(`/retrait/${mine.id}`);
    await press("pickup-report");
    nextPhoto({ name: "preuve.jpg" });
    await press("support-photo-add");
    await write("support-text", STATEMENT);
    await goBack();
    await settle(2_000);
    expect(await onThePhone()).not.toContain("ne correspond pas");
    expect(persisted()).not.toContain("ne correspond pas");
    await press("pickup-report");
    expect(screen.getByTestId("support-text").props.value).toBe(STATEMENT);
    expect(screen.getByTestId("support-photo-sent")).toBeTruthy();
    await press("support-send");
    expect(sent("POST", CASES)[0]?.body).toMatchObject({ statement: STATEMENT, photo_upload_ids: ["upl_1"] });
    // Sent, the draft goes: another problem starts empty.
    expect(queryClient.getQueryData(["case-draft", mine.id])).toBeUndefined();
  });

  test("a try with no answer holds the words and the photo as sent, and goes again under the same key: one case", async () => {
    const mine = toCollect();
    await open(`/assistance/nouveau?reservation=${mine.id}`);
    await write("support-text", STATEMENT);
    reply(`POST ${CASES}`, LOST_ON_THE_WAY);
    await press("support-send");
    expect(await screen.findByTestId("support-send-notice")).toHaveTextContent(tb("support.unconfirmed"));
    expect(screen.getByTestId("support-text").props.value).toBe(STATEMENT);
    expect(disabled("support-photo-add")).toBe(true);
    await press("support-send");
    const calls = sent("POST", CASES);
    expect(calls).toHaveLength(2);
    expect(calls[1]?.key).toBe(calls[0]?.key);
    expect(calls[1]?.body).toEqual(calls[0]?.body);
    expect(world.cases).toHaveLength(1);
    expect(await screen.findByTestId("case")).toBeTruthy();
  });

  test("a case that stands already is offered instead, before and after writing; the words stay", async () => {
    const mine = toCollect();
    await open(`/assistance/nouveau?reservation=${mine.id}`);
    await write("support-text", STATEMENT);
    // Opened meanwhile from the buyer's other phone.
    const other = supportCase(mine);
    await press("support-send");
    expect(await screen.findByTestId("support-refused")).toHaveTextContent(
      new RegExp(tb("support.already.reservation"), "u"),
    );
    expect(screen.getByTestId("support-refused")).toHaveTextContent(/ton texte est conservé ici/u);
    expect(screen.getByTestId("support-text").props.value).toBe(STATEMENT);
    expect(screen.queryByTestId("support-send")).toBeNull();
    expect(world.cases).toHaveLength(1);
    await press("support-follow");
    expect(await screen.findByTestId("case")).toBeTruthy();
    expect(sent("GET", `${CASES}/${other.id}`).length).toBeGreaterThan(0);
  });

  test("a reservation that ended meanwhile says so, and nothing is sent again", async () => {
    const mine = toCollect();
    await open(`/assistance/nouveau?reservation=${mine.id}`);
    await write("support-text", STATEMENT);
    mine.state = "cancelled";
    await press("support-send");
    expect(await screen.findByTestId("support-refused")).toHaveTextContent(tb("support.ended"));
    expect(screen.queryByTestId("support-follow")).toBeNull();
    expect(screen.queryByTestId("support-send")).toBeNull();
  });

  test("too many tries says the server's wait, and the same words go under the same key", async () => {
    const mine = toCollect();
    await open(`/assistance/nouveau?reservation=${mine.id}`);
    await write("support-text", STATEMENT);
    reply(`POST ${CASES}`, refusal(429, "RATE_LIMITED", { retry_after_seconds: 42 }));
    await press("support-send");
    expect(await screen.findByTestId("support-send-notice")).toHaveTextContent(tooManyTitle(42));
    await press("support-send");
    const calls = sent("POST", CASES);
    expect(calls[1]?.key).toBe(calls[0]?.key);
    expect(await screen.findByTestId("case")).toBeTruthy();
  });

  test("a photo the server no longer has is asked for again, the words kept, no case opened", async () => {
    const mine = toCollect();
    await open(`/assistance/nouveau?reservation=${mine.id}`);
    nextPhoto({ name: "preuve.jpg" });
    await press("support-photo-add");
    await write("support-text", STATEMENT);
    world.uploads.delete("upl_1");
    await press("support-send");
    expect(await screen.findByTestId("support-photo-gone")).toBeTruthy();
    expect(screen.getByTestId("support-text").props.value).toBe(STATEMENT);
    expect(world.cases).toHaveLength(0);
    await press("support-send");
    const calls = sent("POST", CASES);
    expect(calls[1]?.body).not.toHaveProperty("photo_upload_ids");
    // Another command: what's sent changed (T54).
    expect(calls[1]?.key).not.toBe(calls[0]?.key);
    expect(await screen.findByTestId("case")).toBeTruthy();
  });

  test("a lost answer is retried whatever is read meanwhile: the case it opened isn't offered as another, nor the words asked for twice", async () => {
    const mine = toCollect();
    await open(`/assistance/nouveau?reservation=${mine.id}`);
    await write("support-text", STATEMENT);
    reply(`POST ${CASES}`, LOST_ON_THE_WAY);
    await press("support-send");
    expect(world.cases).toHaveLength(1);
    // The network comes back later: the buyer's cases are read again, and hold the one it opened.
    await act(() => {
      onlineManager.setOnline(false);
    });
    await settle(31_000);
    const reads = sent("GET", "/v1/me/support-cases").length;
    await act(() => {
      onlineManager.setOnline(true);
    });
    await settle();
    expect(sent("GET", "/v1/me/support-cases").length).toBeGreaterThan(reads);
    expect(screen.queryByTestId("support-refused")).toBeNull();
    expect(screen.getByTestId("support-send-notice")).toHaveTextContent(tb("support.unconfirmed"));
    await press("support-send");
    const calls = sent("POST", CASES);
    expect(calls[1]?.key).toBe(calls[0]?.key);
    expect(await screen.findByTestId("case")).toBeTruthy();
    expect(world.cases).toHaveLength(1);
  });

  test("a lost answer, then left and opened again: the case is offered, without asking for words it already has", async () => {
    const mine = toCollect();
    await open(`/retrait/${mine.id}`);
    await press("pickup-report");
    await write("support-text", STATEMENT);
    reply(`POST ${CASES}`, LOST_ON_THE_WAY);
    await press("support-send");
    await goBack();
    await act(async () => {
      router.push({ pathname: "/assistance/nouveau", params: { reservation: mine.id } });
      await jest.advanceTimersByTimeAsync(400);
    });
    const refused = await screen.findByTestId("support-refused");
    expect(refused).toHaveTextContent(new RegExp(tb("support.already.reservation"), "u"));
    expect(refused).not.toHaveTextContent(/ton texte est conservé ici/u);
    expect(screen.getByTestId("support-follow")).toBeTruthy();
  });

  test("a deadline that passes on the phone's copy doesn't stop the retry of a lost answer; a refusal that judged nothing keeps saying it", async () => {
    const mine = toCollect({ deadline: new Date(Date.parse(world.intentTime) + 60_000).toISOString() });
    await open(`/assistance/nouveau?reservation=${mine.id}`);
    await write("support-text", STATEMENT);
    reply(`POST ${CASES}`, LOST_ON_THE_WAY, refusal(403, "FORBIDDEN"));
    await press("support-send");
    await settle(90_000);
    expect(screen.queryByTestId("support-refused")).toBeNull();
    await press("support-send");
    expect(screen.getByTestId("support-send-notice")).toHaveTextContent(tb("support.unconfirmed"));
    await press("support-send");
    expect(await screen.findByTestId("case")).toBeTruthy();
    expect(world.cases).toHaveLength(1);
  });

  test("offline, « Envoyer mon dossier » waits and says why; another's reservation reads as gone (T7)", async () => {
    const mine = toCollect();
    await open(`/assistance/nouveau?reservation=${mine.id}`);
    await write("support-text", STATEMENT);
    await act(() => {
      onlineManager.setOnline(false);
    });
    expect(disabled("support-send")).toBe(true);
    expect(screen.getByTestId("support-send-offline")).toHaveTextContent(tb("support.offline"));
    await act(() => {
      onlineManager.setOnline(true);
    });
    await screen.unmount();
    await open("/assistance/nouveau?reservation=res_of_another");
    expect(await screen.findByTestId("support-form-gone")).toHaveTextContent(tb("support.formGone"));
    expect(screen.queryByTestId("support-send")).toBeNull();
  });
});

describe("F52 · Envoi à reprendre", () => {
  test("the photo failed: the case opens without it, and « Renvoyer cette photo » sends the photo alone", async () => {
    const mine = toCollect();
    await open(`/retrait/${mine.id}`);
    await press("pickup-report");
    nextPhoto({ name: "preuve.jpg" });
    reply(`PUT ${STORAGE}`, new Error("network"));
    await press("support-photo-add");
    expect(await screen.findByTestId("support-photo-failed")).toHaveTextContent(tb("support.photoFailed"));
    await write("support-text", STATEMENT);
    await press("support-send");
    expect(sent("POST", CASES)[0]?.body).not.toHaveProperty("photo_upload_ids");
    expect(await screen.findByTestId("support-photo-pending")).toBeTruthy();
    expect(screen.getByTestId("support-saved")).toHaveTextContent(new RegExp(tb("support.photoFailedBody"), "u"));
    expect(screen.getByTestId("support-state")).toHaveTextContent(tb("support.badges.photo"));
    expect(screen.getByTestId("support-statement")).toHaveTextContent(new RegExp(STATEMENT, "u"));
    await press("support-photo-retry");
    await settle();
    const [added] = sent("POST", messages("cas_1"));
    expect(added?.body).toEqual({ photo_upload_ids: ["upl_1"] });
    expect(sent("POST", CASES)).toHaveLength(1);
    expect(await screen.findByTestId("case")).toBeTruthy();
    expect(screen.getByTestId("case-step-1")).toHaveTextContent(/Preuve reçue.*Photo jointe au dossier\./u);
    // Back from the case is B23, never the form again.
    await goBack();
    expect(await screen.findByTestId("pickup-held")).toBeTruthy();
  });

  test("a photo still on its way doesn't delay the case: it joins it when it arrives", async () => {
    const mine = toCollect();
    await open(`/assistance/nouveau?reservation=${mine.id}`);
    nextPhoto({ name: "preuve.jpg" });
    const slow = held();
    reply(`PUT ${STORAGE}`, slow.reply);
    await press("support-photo-add");
    expect(screen.getByTestId("support-photo-sending")).toBeTruthy();
    await write("support-text", STATEMENT);
    await press("support-send");
    expect(world.cases).toHaveLength(1);
    expect(await screen.findByTestId("support-photo-pending")).toBeTruthy();
    expect(screen.getByTestId("support-state")).toHaveTextContent(tb("support.badges.open"));
    expect(screen.getByTestId("support-photo-sending")).toBeTruthy();
    const announced = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    announced.mockClear();
    await slow.release();
    await settle(3_000);
    expect(announced.mock.calls).toEqual([[tb("support.onePhoto")]]);
    expect(sent("POST", messages("cas_1")).map((call) => call.body)).toEqual([{ photo_upload_ids: ["upl_1"] }]);
    expect(await screen.findByTestId("case")).toBeTruthy();
    expect(world.cases[0]?.evidence).toEqual(["upl_1"]);
  });

  test("the photo there, its joining lost: « Renvoyer cette photo » sends the same command, not another upload", async () => {
    const mine = toCollect();
    await open(`/assistance/nouveau?reservation=${mine.id}`);
    nextPhoto({ name: "preuve.jpg" });
    reply(`PUT ${STORAGE}`, new Error("network"));
    await press("support-photo-add");
    await write("support-text", STATEMENT);
    await press("support-send");
    reply(`POST ${messages("cas_1")}`, LOST_ON_THE_WAY);
    await press("support-photo-retry");
    expect(await screen.findByTestId("support-photo-failed")).toBeTruthy();
    await press("support-photo-retry");
    const calls = sent("POST", messages("cas_1"));
    expect(calls).toHaveLength(2);
    expect(calls[1]?.key).toBe(calls[0]?.key);
    expect(world.cases[0]?.evidence).toEqual(["upl_1"]);
    expect(await screen.findByTestId("case")).toBeTruthy();
  });

  test("leaving while the photo is on its way: the case says it doesn't have it, until a precision brings one", async () => {
    const mine = toCollect();
    await open(`/assistance/nouveau?reservation=${mine.id}`);
    nextPhoto({ name: "preuve.jpg" });
    const slow = held();
    reply(`PUT ${STORAGE}`, slow.reply);
    await press("support-photo-add");
    await write("support-text", STATEMENT);
    await press("support-send");
    const announced = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    announced.mockClear();
    await press("support-see");
    expect(await screen.findByTestId("case-notice")).toHaveTextContent(tb("support.photoMissingAdd"));
    expect(announced).toHaveBeenCalledWith(tb("support.photoMissingAdd"));
    expect(announced).not.toHaveBeenCalledWith(tb("support.savedTitle"));
    // The photo that arrives after isn't sent behind the buyer's back.
    await slow.release();
    await settle(3_000);
    expect(sent("POST", messages("cas_1"))).toHaveLength(0);
    await press("case-add-open");
    nextPhoto({ name: "autre.jpg" });
    await press("support-photo-add");
    await settle(3_000);
    await press("case-add-send");
    expect(world.cases[0]?.evidence).toHaveLength(1);
    expect(screen.queryByTestId("case-notice")).toBeNull();
  });

  test("the case decided while its photo was on its way: its page says the photo isn't in it", async () => {
    const mine = toCollect();
    await open(`/assistance/nouveau?reservation=${mine.id}`);
    nextPhoto({ name: "preuve.jpg" });
    const slow = held();
    reply(`PUT ${STORAGE}`, slow.reply);
    await press("support-photo-add");
    await write("support-text", STATEMENT);
    await press("support-send");
    if (world.cases[0]) Object.assign(world.cases[0], decided());
    await slow.release();
    await settle(3_000);
    expect(await screen.findByTestId("case-status")).toBeTruthy();
    expect(screen.getByTestId("case-notice")).toHaveTextContent(tb("support.photoMissing"));
  });

  test("the photo that arrives with the case's own answer joins it all the same", async () => {
    const mine = toCollect();
    await open(`/assistance/nouveau?reservation=${mine.id}`);
    nextPhoto({ name: "preuve.jpg" });
    const photo = held();
    const answer = held();
    reply(`PUT ${STORAGE}`, photo.reply);
    reply(`POST ${CASES}`, answer.reply);
    await press("support-photo-add");
    await write("support-text", STATEMENT);
    await press("support-send");
    await act(async () => {
      await Promise.all([photo.release(), answer.release()]);
      await jest.advanceTimersByTimeAsync(3_000);
    });
    await settle(3_000);
    expect(world.cases[0]?.evidence).toEqual(["upl_1"]);
    expect(await screen.findByTestId("case")).toBeTruthy();
    expect(screen.queryByTestId("case-notice")).toBeNull();
  });

  test("Android's Back, « Retirer la photo » and « Voir mon dossier » lead to the case, open without its photo: said, unless it was taken off", async () => {
    for (const [leave, told] of [
      [() => pressBack(), true],
      [() => press("support-photo-remove"), false],
      [() => press("support-see"), true],
    ] as const) {
      world.cases = [];
      world.replies.clear();
      const mine = toCollect();
      await open(`/assistance/nouveau?reservation=${mine.id}`);
      nextPhoto({ name: "preuve.jpg" });
      reply(`PUT ${STORAGE}`, new Error("network"));
      await press("support-photo-add");
      await write("support-text", STATEMENT);
      await press("support-send");
      expect(await screen.findByTestId("support-photo-pending")).toBeTruthy();
      await leave();
      await settle();
      expect(await screen.findByTestId("case")).toBeTruthy();
      expect(screen.queryByTestId("case-notice") !== null).toBe(told);
      expect(sent("POST", messages("cas_1"))).toHaveLength(0);
      expect(filesLeft()).toEqual([]);
      await screen.unmount();
      queryClient.clear();
    }
  });
});

describe("F53 to F55 · the case", () => {
  test("in review: its history oldest first, the hold said, nothing of it kept on the phone (F53, T14)", async () => {
    const mine = toCollect();
    const one = supportCase(mine, {
      state: "in_review",
      evidence: ["upl_9"],
      statement: STATEMENT,
      history: [
        { kind: "opened", at: "2026-12-09T07:10:00.000Z", text: STATEMENT },
        { kind: "evidence_added", at: "2026-12-09T07:15:00.000Z", photos: 1 },
        { kind: "taken", at: "2026-12-09T07:30:00.000Z" },
      ],
    });
    await open(`/assistance/${one.id}`);
    expect(await screen.findByTestId("case-state")).toHaveTextContent(tb("support.badges.in_review"));
    expect(screen.getByTestId("case-status")).toHaveTextContent(new RegExp(tb("support.reviewTitle"), "u"));
    expect(screen.getByTestId("case-status")).toHaveTextContent(new RegExp(tb("support.holdBody"), "u"));
    expect(screen.getByTestId("case-step-0").props.accessibilityLabel).toContain(tb("support.stepDone"));
    expect(screen.getByTestId("case-step-2").props.accessibilityLabel).toContain(tb("support.stepNow"));
    expect(screen.queryByTestId("case-contest-open")).toBeNull();
    await settle(2_000);
    for (const kept of [await onThePhone(), persisted()]) {
      expect(kept).not.toContain("ne correspond pas");
      expect(kept).not.toContain(EVIDENCE_SENTINEL);
      expect(kept).not.toContain(one.reference);
    }
    expect(
      JSON.stringify(
        queryClient
          .getQueryCache()
          .getAll()
          .map((it) => it.state.data),
      ),
    ).not.toContain(EVIDENCE_SENTINEL);
  });

  test("a case no longer holding it says nothing of the pickup's hold", async () => {
    const one = supportCase(toCollect(), { state: "in_review", on_hold: false });
    await open(`/assistance/${one.id}`);
    expect(await screen.findByTestId("case-status")).toBeTruthy();
    expect(screen.queryByText(tb("support.holdBody"))).toBeNull();
  });

  test("« Ajouter une précision »: a text and a photo, once, into the same case", async () => {
    const one = supportCase(toCollect(), { state: "in_review" });
    await open(`/assistance/${one.id}`);
    await press("case-add-open");
    expect(disabled("case-add-send")).toBe(true);
    nextPhoto({ name: "preuve.jpg" });
    await press("support-photo-add");
    await write("case-add-text", " Le modèle présenté n’a pas le Wi-Fi. ");
    const announced = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    announced.mockClear();
    await press("case-add-send");
    expect(sent("POST", messages(one.id)).map((call) => call.body)).toEqual([
      { text: "Le modèle présenté n’a pas le Wi-Fi.", photo_upload_ids: ["upl_1"] },
    ]);
    expect(screen.queryByTestId("case-add")).toBeNull();
    expect(screen.getByTestId("case-step-1")).toHaveTextContent(/Le modèle présenté n’a pas le Wi-Fi\./u);
    expect(announced).toHaveBeenCalledWith(tb("support.added"));
    // The next one starts empty.
    await press("case-add-open");
    expect(screen.getByTestId("case-add-text").props.value).toBe("");
    expect(screen.getByTestId("support-photo-add")).toBeTruthy();
  });

  test("a precision whose photo is on its way waits for it; Android's Back closes it with its words kept", async () => {
    const one = supportCase(toCollect());
    await open(`/assistance/${one.id}`);
    await press("case-add-open");
    await write("case-add-text", "Une précision.");
    expect(disabled("case-add-send")).toBe(false);
    nextPhoto({ name: "preuve.jpg" });
    const slow = held();
    reply(`PUT ${STORAGE}`, slow.reply);
    await press("support-photo-add");
    expect(disabled("case-add-send")).toBe(true);
    await slow.release();
    await settle(3_000);
    expect(disabled("case-add-send")).toBe(false);
    expect(await pressBack()).toBe(true);
    await settle();
    expect(screen.queryByTestId("case-add")).toBeNull();
    await press("case-add-open");
    expect(screen.getByTestId("case-add-text").props.value).toBe("Une précision.");
  });

  test("resolved: the decision, its money and the code's end; « Reprendre ma recherche » opens the request (F54)", async () => {
    const mine = toCollect({ state: "resolved" });
    const one = supportCase(mine, decided());
    await open(`/assistance/${one.id}`);
    expect(await screen.findByTestId("case-status")).toHaveTextContent(
      new RegExp(tb("support.outcomes.reservation_cancelled"), "u"),
    );
    expect(screen.getByTestId("case-consequences")).toHaveTextContent(
      /Payé en ligne.*0.F.CFA.*Payé au comptoir.*0.F.CFA.*Remboursement dû.*0.F.CFA/u,
    );
    expect(screen.getByTestId("case-consequences")).toHaveTextContent(new RegExp(tb("support.codeOver"), "u"));
    expect(screen.queryByTestId("case-add-open")).toBeNull();
    await press("case-resume");
    expect(testRouter.canGoBack()).toBe(true);
    expect(await screen.findByTestId("request")).toBeTruthy();
  });

  test("« Contester cette décision » once, under one key; its answer lost, then sent again (F55, FQ72)", async () => {
    const one = supportCase(toCollect({ state: "resolved" }), decided());
    await open(`/assistance/${one.id}`);
    await press("case-contest-open");
    expect(screen.queryByTestId("support-evidence")).toBeNull();
    await write("case-contest-text", "Je souhaite un réexamen.");
    reply(`POST ${CASES}/${one.id}/appeal`, LOST_ON_THE_WAY);
    await press("case-contest-send");
    expect(await screen.findByTestId("case-contest-notice")).toHaveTextContent(tb("support.unconfirmed"));
    await press("case-contest-send");
    const calls = sent("POST", `${CASES}/${one.id}/appeal`);
    expect(calls).toHaveLength(2);
    expect(calls[1]?.key).toBe(calls[0]?.key);
    expect(calls[1]?.body).toEqual({ statement: "Je souhaite un réexamen." });
    expect(screen.getByTestId("case-state")).toHaveTextContent(tb("support.badges.appealed"));
    expect(screen.getByTestId("case-contested")).toHaveTextContent(new RegExp(tb("support.contested"), "u"));
    expect(screen.getByTestId("case-appeal")).toHaveTextContent(/Je souhaite un réexamen\./u);
    expect(screen.getByTestId("case-status")).toHaveTextContent(new RegExp(tb("support.appealReceived"), "u"));
    expect(screen.queryByTestId("case-contest-open")).toBeNull();
    expect(screen.getByTestId("case-add-open")).toBeTruthy();
  });

  test("the case decided while a precision is written: it's read again and says so", async () => {
    const mine = toCollect();
    const one = supportCase(mine, { state: "in_review" });
    await open(`/assistance/${one.id}`);
    await press("case-add-open");
    await write("case-add-text", "Une précision.");
    Object.assign(one, decided());
    await press("case-add-send");
    expect(await screen.findByTestId("case-notice")).toHaveTextContent(tb("support.changed.add"));
    expect(screen.queryByTestId("case-add")).toBeNull();
    // Its words can still serve the appeal.
    await press("case-contest-open");
    expect(screen.getByTestId("case-contest-text").props.value).toBe("Une précision.");
  });

  test("a lost appeal, read as sent, leaves « Ajouter une précision » free; a lost precision says so again when it's opened again", async () => {
    const one = supportCase(toCollect({ state: "resolved" }), decided());
    await open(`/assistance/${one.id}`);
    await press("case-contest-open");
    await write("case-contest-text", "Je souhaite un réexamen.");
    reply(`POST ${CASES}/${one.id}/appeal`, LOST_ON_THE_WAY);
    await press("case-contest-send");
    // The network comes back and the case is read again: the appeal is there.
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ["support-case", one.id] });
    });
    await settle();
    expect(screen.getByTestId("case-state")).toHaveTextContent(tb("support.badges.appealed"));
    await press("case-add-open");
    expect(screen.getByTestId("case-add-text").props.value).toBe("");
    expect(screen.queryByTestId("case-add-notice")).toBeNull();
    await write("case-add-text", "Une précision.");
    reply(`POST ${messages(one.id)}`, LOST_ON_THE_WAY);
    await press("case-add-send");
    await press("case-add-cancel");
    await press("case-add-open");
    expect(screen.getByTestId("case-add-text").props.value).toBe("Une précision.");
    expect(screen.getByTestId("case-add-notice")).toHaveTextContent(tb("support.unconfirmed"));
    await press("case-add-send");
    const calls = sent("POST", messages(one.id));
    expect(calls).toHaveLength(2);
    expect(calls[1]?.key).toBe(calls[0]?.key);
    expect(sent("POST", `${CASES}/${one.id}/appeal`)).toHaveLength(1);
    expect(one.history.filter((step) => step.kind === "buyer_message")).toHaveLength(1);
  });

  test("a replayed answer is an earlier one: the case is read again after it, so an old state never stays", async () => {
    const mine = toCollect();
    const one = supportCase(mine, { state: "in_review" });
    await open(`/assistance/${one.id}`);
    await press("case-add-open");
    await write("case-add-text", "Une précision.");
    reply(`POST ${messages(one.id)}`, LOST_ON_THE_WAY);
    await press("case-add-send");
    Object.assign(one, decided());
    await press("case-add-send");
    await settle();
    expect(screen.getByTestId("case-state")).toHaveTextContent(tb("support.badges.resolved"));
    expect(screen.getByTestId("case")).not.toHaveTextContent(new RegExp(tb("support.holdBody"), "u"));
  });

  test("the hold lifted while B23 waits under the case: going back, the pickup is there again", async () => {
    const mine = toCollect();
    const one = supportCase(mine, { state: "in_review" });
    await open(`/retrait/${mine.id}`);
    expect(await screen.findByTestId("pickup-held")).toBeTruthy();
    Object.assign(one, {
      ...decided(),
      resolution: {
        outcome: "hold_lifted",
        message: "Tu peux retirer ton achat.",
        decided_at: world.intentTime,
        new_deadline: "2026-12-11T18:00:00.000Z",
        money: { paid_online_xof: 0, paid_at_counter_xof: 0, refund_due_xof: 0 },
      },
    });
    mine.on_hold = false;
    await press("pickup-follow");
    expect(await screen.findByTestId("case-consequences")).toHaveTextContent(/11 décembre à 18 h/u);
    await settle();
    await goBack();
    expect(screen.queryByTestId("pickup-held")).toBeNull();
    expect(screen.getByTestId("pickup-ready")).toBeTruthy();
  });

  test("an answer that comes back once the session ended writes nothing of the case into memory (T14)", async () => {
    const mine = toCollect();
    await open(`/assistance/nouveau?reservation=${mine.id}`);
    await write("support-text", STATEMENT);
    const slow = held();
    reply(`POST ${CASES}`, slow.reply);
    await press("support-send");
    await screen.unmount();
    queryClient.clear();
    await slow.release();
    await settle();
    expect(world.cases).toHaveLength(1);
    expect(
      JSON.stringify(
        queryClient
          .getQueryCache()
          .getAll()
          .map((query) => query.state.data),
      ),
    ).not.toContain(STATEMENT);
  });

  test("the focus goes to the field that opens, and back to its button (T51)", async () => {
    const one = supportCase(toCollect());
    await open(`/assistance/${one.id}`);
    const focused = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    focused.mockClear();
    await press("case-add-open");
    expect(focused.mock.calls.map(([, event]) => event)).toEqual(["focus"]);
    await press("case-add-cancel");
    expect(focused.mock.calls.map(([, event]) => event)).toEqual(["focus", "focus"]);
    expect(focused.mock.calls[1]?.[0]).not.toBe(focused.mock.calls[0]?.[0]);
  });

  test("the pickup allowed again names its new deadline; an answered appeal shows the answer and can't be contested again", async () => {
    const mine = toCollect();
    const lifted = supportCase(mine, {
      ...decided(),
      resolution: {
        outcome: "hold_lifted",
        message: "Tu peux retirer ton achat.",
        decided_at: world.intentTime,
        new_deadline: "2026-12-11T18:00:00.000Z",
        money: { paid_online_xof: 0, paid_at_counter_xof: 0, refund_due_xof: 0 },
      },
    });
    await open(`/assistance/${lifted.id}`);
    expect(await screen.findByTestId("case-consequences")).toHaveTextContent(/11 décembre à 18 h/u);
    expect(screen.queryByTestId("case-consequences-money")).toBeNull();
    await screen.unmount();
    queryClient.clear();
    const answered = supportCase(toCollect({ state: "resolved" }), {
      ...decided(),
      appeal: {
        statement: "Je souhaite un réexamen.",
        sent_at: world.intentTime,
        answer: "La décision est maintenue.",
        answered_at: world.intentTime,
      },
    });
    await open(`/assistance/${answered.id}`);
    expect(await screen.findByTestId("case-answer")).toHaveTextContent(/La décision est maintenue\./u);
    expect(screen.queryByTestId("case-status")).toBeNull();
    expect(screen.queryByTestId("case-contest-open")).toBeNull();
    expect(screen.queryByTestId("case-add-open")).toBeNull();
  });

  test("offline, the case as last read says when, and its sends wait; another's reads as gone (T7)", async () => {
    const one = supportCase(toCollect());
    await open(`/assistance/${one.id}`);
    await press("case-add-open");
    await write("case-add-text", "Une précision.");
    await act(() => {
      onlineManager.setOnline(false);
    });
    expect(screen.getByTestId("case-stale")).toBeTruthy();
    expect(disabled("case-add-send")).toBe(true);
    await act(() => {
      onlineManager.setOnline(true);
    });
    await screen.unmount();
    await open("/assistance/cas_of_another");
    expect(await screen.findByTestId("case-gone")).toHaveTextContent(tb("support.gone"));
    expect(screen.queryByTestId("case")).toBeNull();
  });
});
