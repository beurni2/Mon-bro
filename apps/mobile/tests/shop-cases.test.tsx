// Stage 4, slice 6a (docs/plans/stage-4-app-shop-disputes.md): a shop's cases (M19), over Expo Router's testing library
// and the fake API in tests/fake-api.ts:
// - the ways in: Mon Bro's question on Accueil, a blocked sale, « Assistance » in Boutique once there's a case;
// - who reads which (T20): the five roles, a role taken away, another branch, whose case is never the last one's;
// - the answer: its words and photo, one key for every try (T54), a case that moved on, the time to answer passed;
// - offline, stopped and tried again (T52); nothing of it on the phone, and nothing of the customer's anywhere (T9, T14).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { onlineManager } from "@tanstack/react-query";
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";
import { AccessibilityInfo, Linking } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tb, tp } from "../src/copy/index.ts";
import {
  addMerchant,
  app,
  ben,
  EVIDENCE_SENTINEL,
  gounghin,
  held,
  installFakeApi,
  pissy,
  pressBack,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  SHOP_CASE_SENTINELS,
  STORAGE,
  world,
  type FakeShopCase,
} from "./fake-api.ts";
import { filesLeft, nextPhoto } from "./files.ts";
import { persisted } from "./persisted.ts";

let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

beforeEach(installFakeApi);
afterEach(() => {
  onlineManager.setOnline(true);
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const BRANCH = "brn_mer_1_1";
const OTHER = "brn_mer_1_2";
const LIST = `/v1/branches/${BRANCH}/support-cases`;
const READ = `${LIST}/cas_1`;
const SEND = `${READ}/messages`;
const PAGE = "/pro/boutique/assistance/dossier?id=cas_1";
const FAN = "Ventilateur sur pied 16 pouces";
const QUESTION = "Avez-vous vérifié l’article avec le client avant la remise ?";
const ANSWER = "Oui, nous l’avons branché ensemble au comptoir.";
const WHY_ADD = "Nous avons aussi gardé le ticket.";
const DECISION = "L’article a été remis avec une grille cassée.";
const before = (minutes: number) => new Date(Date.parse(world.intentTime) - minutes * 60_000).toISOString();
const after = (minutes: number) => before(-minutes);

/** A dispute whose question waits, until tomorrow at the server. */
const dispute = (more: Partial<FakeShopCase> = {}): FakeShopCase => ({
  id: "cas_1",
  reference: "W4RT-6MHC",
  kind: "dispute",
  state: "in_review",
  simulated: true,
  problem: "defective",
  sale: {
    sale_id: "ord_1",
    reference: "V5KD-8HWN",
    product_title: FAN,
    condition: "new",
    final_price_xof: 10_000,
    share_xof: 10_000,
    collected_at: before(3000),
  },
  held_xof: 10_000,
  question: { text: QUESTION, asked_at: before(60), answer_by: after(1440), waits: true },
  opened_at: before(120),
  updated_at: before(60),
  evidence: [],
  history: [
    { kind: "opened", at: before(120) },
    { kind: "taken", at: before(90) },
    { kind: "question", at: before(60), text: QUESTION },
  ],
  can_add: true,
  can_appeal: false,
  ...more,
});
const decided = (more: Partial<FakeShopCase> = {}): Partial<FakeShopCase> => ({
  state: "resolved",
  held_xof: undefined as never,
  question: { text: QUESTION, asked_at: before(60), answer_by: after(1440), waits: false, answered_at: before(30) },
  history: [
    ...dispute().history,
    { kind: "answer", at: before(30), text: ANSWER },
    { kind: "decided", at: before(1), text: DECISION },
  ],
  decision: { outcome: "given_back", message: DECISION, decided_at: before(1), not_paid_xof: 10_000 },
  can_add: false,
  can_appeal: true,
  ...more,
});
const payoutCase = (): FakeShopCase => {
  const one = dispute({ id: "cas_2" });
  delete one.sale;
  delete one.problem;
  delete one.held_xof;
  return {
    ...one,
    reference: "M5GR-8XDQ",
    kind: "payout",
    payout: { payout_id: "pyo_1", reference: "T7HK-3WPB", state: "to_verify", amount_xof: 25_000 },
  };
};

type Role = { roles: string[]; capabilities: string[] };
const MANAGER: Role = { roles: ["manager"], capabilities: ["answer_requests", "adjust_stock", "manage_branches"] };
const FINANCE: Role = { roles: ["finance"], capabilities: ["view_settlements"] };
const CASHIER: Role = { roles: ["cashier"], capabilities: ["confirm_pickups"] };

function awa(cases: FakeShopCase[] = [dispute()], role?: Role, zones = [gounghin]) {
  addMerchant("Maison Awa", zones, "approved");
  const access = world.pro.branches[0];
  if (!access) throw new Error("no branch");
  if (role) world.pro.branches[0] = { ...access, ...role };
  world.shopCases.set(BRANCH, cases);
}
const mine = () => world.shopCases.get(BRANCH)?.[0] as FakeShopCase;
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
async function write(words: string) {
  await fireEvent.changeText(screen.getByTestId("case-text"), words);
  await settle(0);
}
/** The open case read again, as when its page shows anew. */
async function readAgain() {
  await act(async () => {
    await queryClient.refetchQueries({ queryKey: keys.branch(BRANCH, "case", "cas_1"), exact: true });
  });
  await settle();
}
/** Another role at the branch from now, as the app next reads it. */
async function become(role: Role) {
  const access = world.pro.branches[0];
  if (!access) throw new Error("no branch");
  world.pro.branches[0] = { ...access, ...role };
  await act(async () => {
    await queryClient.refetchQueries({ queryKey: keys.pro(), exact: true });
  });
  await settle();
}
const goBack = async () => {
  await act(() => {
    void testRouter.back();
  });
  await settle();
};
const disabled = (testID: string) =>
  (screen.getByTestId(testID).props.accessibilityState as { disabled?: boolean } | undefined)?.disabled === true;
const label = (testID: string) => String(screen.getByTestId(testID).props.accessibilityLabel).replace(/\s+/gu, " ");
const down = () => Promise.resolve(new Response("{}", { status: 503 }));
const refusing =
  (status: number, code: string, more: object = {}) =>
  () =>
    Promise.resolve(refusal(status, code, more));
/** The server did it, and its answer was lost on the way. */
const lostOnTheWay = (next: () => Response) => {
  next();
  return Promise.reject(new Error("network"));
};
const askedOf = () => world.calls.filter(({ path }) => path.includes("/support-cases"));

describe("the ways in", () => {
  test("Accueil: « 1 question de Mon Bro » opens « Assistance » in Boutique, and the case under it (F11)", async () => {
    awa();
    await open("/pro/accueil");
    expect(screen.getByTestId("pro-home-questions")).toHaveTextContent("1 question de Mon Bro", { exact: false });
    await press("pro-home-questions");
    expect(screen).toHavePathname("/pro/boutique/assistance");
    expect(screen.getByTestId("case-row-cas_1")).toHaveTextContent(/Ventilateur.*Répondez avant le/u);
    await press("case-row-cas_1");
    expect(screen).toHavePathname("/pro/boutique/assistance/dossier");
    expect(screen.getByTestId("shop-case-title")).toHaveTextContent("Un client a signalé un problème");
    expect(screen.getByTestId("shop-case-about")).toHaveTextContent(FAN);
    expect(screen.getByTestId("shop-case-money")).toHaveTextContent(/^10.000.F CFA bloqués pendant l’examen$/u);
    expect(screen.getByTestId("shop-case-reason")).toHaveTextContent("L’article reçu est abîmé.");
    expect(screen.getByTestId("shop-case-question")).toHaveTextContent(QUESTION);
    expect(screen.getByTestId("shop-case-by")).toHaveTextContent(/^Répondez avant le/u);
    // Read letter by letter and in full.
    expect(label("shop-case-reference")).toBe("Dossier W 4 R T, 6 M H C");
    expect(label("shop-case-money")).toBe("10000 francs CFA bloqués pendant l’examen");
    expect(label("shop-case-by")).toMatch(/2026/u);
    await goBack();
    expect(screen).toHavePathname("/pro/boutique/assistance");
    await goBack();
    expect(screen).toHavePathname("/pro/boutique");
  });

  test("« Bloqué »: « Voir le dossier » on a disputed sale alone, over Ventes, so Back leads to the money (F09)", async () => {
    awa();
    world.money.set(BRANCH, {
      sums: { at_partner_xof: 20_000, blocked_xof: 20_000 },
      sales: [
        {
          id: "ord_1",
          reference: "V5KD-8HWN",
          title: FAN,
          amount: 10_000,
          reasons: ["dispute"],
          caseId: "cas_1",
        },
        { id: "ord_2", reference: "H6WN-2PQD", title: FAN, amount: 10_000, reasons: ["partner_difference"] },
      ],
    });
    await open("/pro/boutique/argent");
    await press("money-blocked");
    expect(screen.queryByTestId("blocked-case-ord_2")).toBeNull();
    expect(label("blocked-case-ord_1")).toBe("Voir le dossier, Vente V 5 K D, 8 H W N");
    await press("blocked-case-ord_1");
    expect(screen).toHavePathname("/pro/boutique/argent/dossier");
    expect(screen.getByTestId("shop-case-question")).toBeTruthy();
    await goBack();
    expect(screen).toHavePathname("/pro/boutique/argent/bloque");
  });

  test("Boutique: « Assistance » is there once the shop has a case, and leaves nothing to read without one", async () => {
    awa([]);
    await open("/pro/boutique");
    expect(screen.queryByTestId("shop-way-cases")).toBeNull();
    world.shopCases.set(BRANCH, [dispute(decided())]);
    await act(() => {
      router.navigate("/pro/accueil");
    });
    await settle();
    // Decided: nothing to do about it on Accueil, and still in Boutique.
    expect(screen.queryByTestId("pro-home-questions")).toBeNull();
    await act(() => {
      router.navigate("/pro/boutique");
    });
    await settle();
    await press("shop-way-cases");
    expect(screen).toHavePathname("/pro/boutique/assistance");
    expect(screen.getByTestId("case-row-cas_1")).toHaveTextContent(/Terminé/u);
  });
});

describe("who reads which (T20)", () => {
  test("a manager reads the sales' cases and never a payout's; nothing of it is counted or listed", async () => {
    awa([dispute(), payoutCase()], MANAGER);
    await open("/pro/boutique/assistance");
    expect(screen.getByTestId("case-row-cas_1")).toBeTruthy();
    expect(screen.queryByTestId("case-row-cas_2")).toBeNull();
    await act(() => {
      router.navigate("/pro/boutique/assistance/dossier?id=cas_2");
    });
    await settle();
    expect(screen.getByTestId("shop-case-gone")).toHaveTextContent(tp("cases.gone"));
    expect(screen.queryByTestId("case-text")).toBeNull();
  });

  test("the finance role finds Mon Bro's question over the way to the money, and a payout's case alone", async () => {
    awa([dispute(), payoutCase()], FINANCE);
    await open("/pro/accueil");
    expect(screen.getByTestId("pro-home-questions")).toHaveTextContent("1 question de Mon Bro", { exact: false });
    expect(screen.getByTestId("pro-home-money")).toBeTruthy();
    await press("pro-home-questions");
    expect(screen.queryByTestId("case-row-cas_1")).toBeNull();
    await press("case-row-cas_2");
    expect(screen.getByTestId("shop-case-title")).toHaveTextContent("Votre question sur un versement");
    await write("Toujours rien reçu.");
    await press("case-send");
    expect(sent("POST", `${LIST}/cas_2/messages`)).toHaveLength(1);
  });

  test("a case kept from before the owner became Finance is no longer shown, though its copy is still there", async () => {
    awa([dispute(), payoutCase()]);
    await open("/pro/boutique/assistance");
    expect(screen.getByTestId("case-row-cas_1")).toBeTruthy();
    await become(FINANCE);
    expect(JSON.stringify(queryClient.getQueryData(keys.branch(BRANCH, "cases")))).toContain("cas_1");
    expect(screen.queryByTestId("case-row-cas_1")).toBeNull();
    expect(screen.getByTestId("case-row-cas_2")).toBeTruthy();
  });

  test("the case open when the owner became Finance is no longer shown either, nor the way to it from « Bloqué »", async () => {
    awa();
    world.money.set(BRANCH, {
      sums: { at_partner_xof: 10_000, blocked_xof: 10_000 },
      sales: [
        { id: "ord_1", reference: "V5KD-8HWN", title: FAN, amount: 10_000, reasons: ["dispute"], caseId: "cas_1" },
      ],
    });
    await open("/pro/boutique/argent/bloque");
    expect(screen.getByTestId("blocked-case-ord_1")).toBeTruthy();
    await press("blocked-case-ord_1");
    expect(screen.getByTestId("shop-case-question")).toBeTruthy();
    await become(FINANCE);
    expect(JSON.stringify(queryClient.getQueryData(keys.branch(BRANCH, "case", "cas_1")))).toContain("W4RT");
    expect(screen.queryByTestId("shop-case-question")).toBeNull();
    expect(screen.queryByTestId("case-text")).toBeNull();
    expect(screen.getByTestId("shop-case-gone")).toBeTruthy();
    await goBack();
    expect(screen.queryByTestId("blocked-case-ord_1")).toBeNull();
  });

  test("Boutique's way is there for a case this person may read, not for another's (T20)", async () => {
    awa([dispute()], undefined);
    await open("/pro/boutique");
    expect(screen.getByTestId("shop-way-cases")).toBeTruthy();
    // The list kept in memory holds the sale's case alone: nothing there for the finance role, before it's read again.
    const slow = held();
    reply(`GET ${LIST}`, slow.reply, slow.reply);
    await become({ roles: ["finance"], capabilities: ["view_settlements"] });
    expect(JSON.stringify(queryClient.getQueryData(keys.branch(BRANCH, "cases")))).toContain("cas_1");
    expect(screen.queryByTestId("shop-way-cases")).toBeNull();
    await slow.release();
    await settle();
  });

  test("another branch's answer is no answer, for the list as for a case (T7)", async () => {
    awa([dispute()], undefined, [gounghin, pissy]);
    const others = (next: () => Response) =>
      Promise.resolve(next())
        .then((answer) => answer.text())
        .then(
          (body) =>
            new Response(body.replaceAll(BRANCH, OTHER), {
              status: 200,
              headers: { "content-type": "application/json" },
            }),
        );
    reply(`GET ${LIST}`, others, others, others);
    await open("/pro/boutique/assistance");
    await settle(20_000);
    expect(screen.queryByTestId("case-row-cas_1")).toBeNull();
    expect(screen.getByTestId("cases-failed")).toBeTruthy();
    reply(`GET ${READ}`, others, others, others);
    await act(() => {
      router.navigate(PAGE);
    });
    await settle(20_000);
    expect(screen.queryByTestId("shop-case-title")).toBeNull();
    expect(screen.getByTestId("shop-case-failed")).toBeTruthy();
  });

  test.each([
    ["the counter", CASHIER],
    ["a sales clerk", { roles: ["sales_clerk"], capabilities: ["answer_requests", "confirm_prices"] }],
  ])("%s is refused both pages and asks for nothing", async (_who, role) => {
    awa([dispute()], role);
    await open("/pro/boutique/assistance");
    expect(screen.getByText(tp("branches.denied.casesTitle"))).toBeTruthy();
    await act(() => {
      router.navigate(PAGE);
    });
    await settle();
    expect(screen.queryByTestId("shop-case-title")).toBeNull();
    await act(() => {
      router.navigate("/pro/boutique");
    });
    await settle();
    expect(screen.queryByTestId("shop-way-cases")).toBeNull();
    expect(askedOf()).toEqual([]);
  });

  test("the right taken away while an answer is being written: it isn't sent, and nothing of the case stays (T7, T20)", async () => {
    awa();
    await open(PAGE);
    await write(ANSWER);
    const access = world.pro.branches[0];
    if (!access) throw new Error("no branch");
    world.pro.branches[0] = { ...access, ...CASHIER };
    await press("case-send");
    expect(mine().history.some(({ kind }) => kind === "answer")).toBe(false);
    expect(screen.getByText(tp("branches.denied.casesTitle"))).toBeTruthy();
    expect(screen.queryByTestId("shop-case-title")).toBeNull();
    expect(queryClient.getQueryData(keys.branch(BRANCH, "case", "cas_1"))).toBeUndefined();
  });

  test("another branch's case, an unknown one and no id read alike: not there (T7)", async () => {
    awa([dispute()], undefined, [gounghin, pissy]);
    world.shopCases.set(OTHER, [dispute({ id: "cas_9", reference: "Q2LK-9TVB" })]);
    await open("/pro/boutique/assistance/dossier?id=cas_9");
    expect(screen.getByTestId("shop-case-gone")).toBeTruthy();
    for (const id of ["?id=cas_404", ""]) {
      await act(() => {
        router.navigate(`/pro/boutique/assistance/dossier${id}`);
      });
      await settle();
      expect(screen.getAllByTestId("shop-case-gone").at(-1)).toHaveTextContent(tp("cases.gone"));
    }
    expect(screen.queryByText(/Q2LK/u)).toBeNull();
  });
});

describe("the answer", () => {
  test("words and a photo go together, once; then what was written, and who has the case (T14)", async () => {
    awa();
    await open(PAGE);
    expect(disabled("case-send")).toBe(true);
    const uri = nextPhoto({ name: "grille.jpg" });
    await press("case-photo-add");
    expect(screen.getByTestId("case-photo-sent")).toHaveTextContent(tp("cases.photo.ready"));
    expect(sent("POST", "/v1/uploads")[0]?.body).toMatchObject({ purpose: "case_evidence", merchant_id: "mer_1" });
    expect(sent("POST", "/v1/me/uploads")).toEqual([]);
    expect(filesLeft()).not.toContain(uri);
    await write(`  ${ANSWER} `);
    const announced = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    announced.mockClear();
    await press("case-send");
    expect(sent("POST", SEND).map(({ body }) => body)).toEqual([{ text: ANSWER, photo_upload_ids: ["upl_1"] }]);
    expect(screen.getByTestId("shop-case-told")).toHaveTextContent(tp("cases.answer.sent"));
    expect(announced.mock.calls.flat()).toContain(tp("cases.answer.sent"));
    expect(screen.getByText(ANSWER)).toBeTruthy();
    expect(screen.getByText(/^1.photo jointe$/u)).toBeTruthy();
    expect(screen.getByTestId("shop-case-status")).toHaveTextContent("Mon Bro examine ce dossier.");
    // The question left the field's place; what's added next is the shop's choice.
    expect(screen.queryByTestId("case-text")).toBeNull();
    expect(screen.getByTestId("case-add")).toBeTruthy();
    // Accueil no longer asks for it.
    await act(() => {
      router.navigate("/pro/accueil");
    });
    await settle();
    expect(screen.queryByTestId("pro-home-questions")).toBeNull();
  });

  test("once answered, Accueil no longer counts a question, though its next read hasn't come", async () => {
    awa();
    await open("/pro/accueil");
    await press("pro-home-questions");
    await press("case-row-cas_1");
    await write(ANSWER);
    const counts = `/v1/branches/${BRANCH}/dashboard`;
    const read = sent("GET", counts).length;
    await press("case-send");
    expect(sent("GET", counts).length).toBeGreaterThan(read);
    expect(queryClient.getQueryData(keys.branch(BRANCH, "dashboard"))).toMatchObject({ data: { questions: 0 } });
  });

  test("a photo alone is an answer, and words alone too", async () => {
    awa();
    await open(PAGE);
    nextPhoto({ name: "grille.jpg" });
    await press("case-photo-add");
    await press("case-send");
    expect(sent("POST", SEND)[0]?.body).toEqual({ photo_upload_ids: ["upl_1"] });
    await press("case-add");
    // The photo sent before isn't there again.
    expect(screen.queryByTestId("case-photo-sent")).toBeNull();
    await write("La grille était entière.");
    await press("case-send");
    expect(sent("POST", SEND)[1]?.body).toEqual({ text: "La grille était entière." });
    expect(screen.getByTestId("shop-case-told")).toHaveTextContent(tp("cases.add.sent"));
    const [first, second] = sent("POST", SEND);
    expect(first?.key).not.toBe(second?.key);
  });

  test("a photo that didn't leave is sent again or taken off before anything goes", async () => {
    awa();
    await open(PAGE);
    await write(ANSWER);
    reply(`PUT ${STORAGE}`, new Error("network"));
    nextPhoto({ name: "grille.jpg" });
    await press("case-photo-add");
    expect(screen.getByTestId("case-photo-failed")).toHaveTextContent(tp("cases.photo.failed"));
    expect(disabled("case-send")).toBe(true);
    await press("case-photo-remove");
    expect(disabled("case-send")).toBe(false);
    reply(`PUT ${STORAGE}`, new Error("network"));
    nextPhoto({ name: "grille-2.jpg" });
    await press("case-photo-add");
    await press("case-photo-again");
    expect(screen.getByTestId("case-photo-sent")).toBeTruthy();
    await press("case-send");
    expect((sent("POST", SEND)[0]?.body as { photo_upload_ids: string[] }).photo_upload_ids).toHaveLength(1);
  });

  test("an answer lost on the way stays as it was, and goes again under the same key: sent once (T54)", async () => {
    awa();
    await open(PAGE);
    await write(ANSWER);
    reply(`POST ${SEND}`, lostOnTheWay, down);
    await press("case-send");
    expect(screen.getByTestId("case-notice")).toHaveTextContent(tp("cases.unconfirmed"));
    // What was sent can't be changed until its fate is known.
    await write("Autre chose.");
    expect(screen.getByTestId("case-text").props.value).toBe(ANSWER);
    for (const one of ["case-photo-add", "case-photo-camera"]) expect([one, disabled(one)]).toEqual([one, true]);
    await press("case-send");
    expect(screen.getByTestId("case-notice")).toHaveTextContent(tp("cases.unconfirmed"));
    await press("case-send");
    const tries = sent("POST", SEND);
    expect(tries).toHaveLength(3);
    expect(new Set(tries.map(({ key }) => key)).size).toBe(1);
    expect(new Set(tries.map(({ body }) => JSON.stringify(body))).size).toBe(1);
    expect(mine().history.filter(({ kind }) => kind === "answer")).toHaveLength(1);
    expect(screen.getByTestId("shop-case-told")).toHaveTextContent(tp("cases.answer.sent"));
  });

  test("a lost answer the server had, read again meanwhile: the case shows it, and the same try settles it", async () => {
    awa();
    await open(PAGE);
    await write(ANSWER);
    reply(`POST ${SEND}`, lostOnTheWay);
    await press("case-send");
    // The phone's own read brings the answer already there; what was sent stays to be settled.
    await readAgain();
    expect(screen.queryByTestId("shop-case-question")).toBeNull();
    expect(screen.getByTestId("case-text").props.value).toBe(ANSWER);
    await press("case-send");
    expect(mine().history.filter(({ kind }) => kind === "answer")).toHaveLength(1);
    expect(screen.queryByTestId("case-text")).toBeNull();
  });

  test.each([
    ["the session ended", refusing(401, "UNAUTHENTICATED")],
    ["a right in doubt", refusing(403, "FORBIDDEN")],
  ])("after a lost answer, %s settles nothing: the same answer goes again, sent once (T54)", async (_what, answer) => {
    awa();
    await open(PAGE);
    await write(ANSWER);
    reply(`POST ${SEND}`, lostOnTheWay, answer);
    await press("case-send");
    await press("case-send");
    await write("Autre chose.");
    if (screen.queryByTestId("case-send")) await press("case-send");
    const tries = sent("POST", SEND);
    expect(tries.length).toBeGreaterThan(1);
    expect(new Set(tries.map(({ key }) => key)).size).toBe(1);
    expect(new Set(tries.map(({ body }) => JSON.stringify(body))).size).toBe(1);
    expect(mine().history.filter(({ kind }) => kind === "answer")).toHaveLength(1);
  });

  test("the page left while the answer is on its way: what was written is there again, and goes once (T54)", async () => {
    awa();
    await open("/pro/boutique/assistance");
    await press("case-row-cas_1");
    await write(ANSWER);
    let fail: (error: Error) => void = () => undefined;
    reply(`POST ${SEND}`, (next) => {
      next();
      return new Promise<Response>((_answered, refused) => {
        fail = refused;
      });
    });
    await press("case-send");
    await goBack();
    await act(() => {
      fail(new Error("network"));
    });
    await settle();
    reply(`GET ${READ}`, down, down, down);
    await press("case-row-cas_1");
    expect(screen.getByTestId("case-text").props.value).toBe(ANSWER);
    expect(screen.getByTestId("case-notice")).toHaveTextContent(tp("cases.unconfirmed"));
    await press("case-send");
    const tries = sent("POST", SEND);
    expect([tries.length, new Set(tries.map(({ key }) => key)).size]).toEqual([2, 1]);
    expect(mine().history.filter(({ kind }) => kind === "answer")).toHaveLength(1);
  });

  test("what's written waits in memory while the page is closed, and is gone with the session (T14)", async () => {
    awa();
    await open("/pro/boutique/assistance");
    await press("case-row-cas_1");
    await write("Une réponse à finir");
    await goBack();
    await press("case-row-cas_1");
    expect(screen.getByTestId("case-text").props.value).toBe("Une réponse à finir");
    expect(persisted()).not.toContain("Une réponse à finir");
    await press("case-send");
    expect(
      JSON.stringify(
        queryClient
          .getQueryCache()
          .getAll()
          .map(({ queryKey }) => queryKey),
      ),
    ).not.toContain("case-draft");
  });

  test("an answer that comes after the session ended writes nothing back (T14)", async () => {
    awa();
    await open(PAGE);
    await write(ANSWER);
    const slow = held();
    reply(`POST ${SEND}`, slow.reply);
    await press("case-send");
    await act(() => {
      router.replace("/moi");
      queryClient.clear();
    });
    await slow.release();
    await settle();
    expect(
      JSON.stringify(
        queryClient
          .getQueryCache()
          .getAll()
          .map(({ state }) => state.data),
      ),
    ).not.toContain(ANSWER);
  });

  test("two presses send one answer", async () => {
    awa();
    await open(PAGE);
    await write(ANSWER);
    const slow = held();
    reply(`POST ${SEND}`, slow.reply);
    await press("case-send");
    await press("case-send");
    expect(sent("POST", SEND)).toHaveLength(1);
    await slow.release();
    await settle();
    expect(mine().history.filter(({ kind }) => kind === "answer")).toHaveLength(1);
  });

  test("two presses in the same instant, before the button turns off, send one answer too", async () => {
    awa();
    await open(PAGE);
    await write(ANSWER);
    const slow = held();
    reply(`POST ${SEND}`, slow.reply);
    const button = screen.getByTestId("case-send");
    await act(() => {
      void fireEvent.press(button);
      void fireEvent.press(button);
    });
    expect(sent("POST", SEND)).toHaveLength(1);
    await slow.release();
    await settle();
  });

  test("an answer refused on its merits is over: the same words sent again are a new try (T54)", async () => {
    awa();
    await open(PAGE);
    await write(ANSWER);
    reply(`POST ${SEND}`, refusing(422, "INVALID_REQUEST"));
    await press("case-send");
    expect(screen.getByTestId("case-text").props.value).toBe(ANSWER);
    await press("case-send");
    const tries = sent("POST", SEND);
    expect([tries.length, new Set(tries.map(({ key }) => key)).size]).toEqual([2, 2]);
    expect(mine().history.filter(({ kind }) => kind === "answer")).toHaveLength(1);
  });

  test("decided while it was being written: nothing is sent, the page says so and shows the decision", async () => {
    awa();
    await open(PAGE);
    await write(ANSWER);
    Object.assign(mine(), decided());
    const announced = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    announced.mockClear();
    await press("case-send");
    expect(screen.getByTestId("shop-case-told")).toHaveTextContent(tp("cases.moved"));
    expect(announced.mock.calls.flat().filter((words) => words === tp("cases.moved"))).toHaveLength(1);
    expect(screen.getByTestId("shop-case-title")).toHaveTextContent("L’argent sera rendu au client");
    expect(screen.getByTestId("shop-case-money")).toHaveTextContent(/ne seront pas versés à la boutique/u);
    expect(screen.getByTestId("shop-case-message")).toHaveTextContent(DECISION);
    expect(screen.queryByTestId("case-text")).toBeNull();
    expect(screen.queryByText(ANSWER)).toBeNull();
    // Nothing more can be written there: the words don't wait anywhere, and never become the appeal's.
    expect(queryClient.getQueryData(keys.branch(BRANCH, "case-draft", "cas_1"))).toBeUndefined();
    await press("case-contest");
    expect(screen.getByTestId("case-text").props.value).toBe("");
  });

  test("the time to answer passes while the page is open: it says so, and the answer still goes (T1, FQ128)", async () => {
    awa([dispute({ question: { text: QUESTION, asked_at: before(2000), answer_by: after(10), waits: true } })]);
    await open(PAGE);
    expect(screen.getByTestId("shop-case-by")).toHaveTextContent(/^Répondez avant le/u);
    // Its clock is read again at most half a minute later.
    for (let half = 0; half <= 21; half += 1) await settle(30_000);
    expect(screen.getByTestId("shop-case-by")).toHaveTextContent(tp("cases.late"));
    await write(ANSWER);
    await press("case-send");
    expect(sent("POST", SEND)).toHaveLength(1);
  });

  test.each([
    ["a limit reached", refusing(429, "RATE_LIMITED", { retry_after_seconds: 120 }), /^Trop d’essais. Réessayez dans/u],
    ["words refused", refusing(422, "INVALID_REQUEST", { param: "text" }), tp("cases.notSent")],
    ["a photo not ready", refusing(409, "MEDIA_NOT_READY"), tp("attach.errors.slow")],
  ])("%s: said in words, and what was written stays", async (_what, answer, said) => {
    awa();
    await open(PAGE);
    await write(ANSWER);
    reply(`POST ${SEND}`, answer);
    await press("case-send");
    expect(screen.getByTestId("case-notice")).toHaveTextContent(said);
    expect(screen.getByTestId("case-text").props.value).toBe(ANSWER);
    expect(disabled("case-send")).toBe(false);
    await press("case-send");
    expect(mine().history.at(-1)).toMatchObject({ kind: "answer", text: ANSWER });
  });

  test("a photo the server no longer has is asked for again, the words kept (FQ40)", async () => {
    awa();
    await open(PAGE);
    nextPhoto({ name: "grille.jpg" });
    await press("case-photo-add");
    await write(ANSWER);
    world.uploads.clear();
    await press("case-send");
    expect(screen.getByTestId("case-photo-gone")).toHaveTextContent(tp("cases.photo.gone"));
    expect(screen.getByTestId("case-text").props.value).toBe(ANSWER);
    await press("case-send");
    expect(sent("POST", SEND).at(-1)?.body).toEqual({ text: ANSWER });
  });

  test("« Ajouter une précision » closes by « Annuler » or Android's Back, its words kept until the page closes", async () => {
    awa([
      dispute({ ...decided(), state: "in_review", decision: undefined as never, can_add: true, can_appeal: false }),
    ]);
    await open(PAGE);
    await press("case-add");
    await write("Une précision.");
    await press("case-cancel");
    expect(screen.queryByTestId("case-text")).toBeNull();
    await press("case-add");
    expect(screen.getByTestId("case-text").props.value).toBe("Une précision.");
    expect(await pressBack()).toBe(true);
    await settle();
    expect(screen.queryByTestId("case-text")).toBeNull();
    expect(screen).toHavePathname("/pro/boutique/assistance/dossier");
    expect(sent("POST", SEND)).toEqual([]);
  });

  test("a colleague answered while it was being written: the words are there to add", async () => {
    awa();
    await open(PAGE);
    await write(ANSWER);
    const one = mine();
    one.question = {
      ...(one.question as NonNullable<FakeShopCase["question"]>),
      waits: false,
      answered_at: world.intentTime,
    };
    await readAgain();
    expect(screen.queryByTestId("case-text")).toBeNull();
    await press("case-add");
    expect(screen.getByTestId("case-text").props.value).toBe(ANSWER);
  });

  test("Mon Bro asks while a precision is being written: it isn't sent as the answer, and comes back after it", async () => {
    awa();
    const { question } = mine();
    delete mine().question;
    await open(PAGE);
    await press("case-add");
    await write(WHY_ADD);
    if (question) mine().question = question;
    await readAgain();
    expect(screen.getByTestId("case-send")).toHaveTextContent("Envoyer ma réponse");
    expect(screen.getByTestId("case-text").props.value).toBe("");
    await write(ANSWER);
    await press("case-send");
    expect(screen.getByTestId("case-text").props.value).toBe(WHY_ADD);
    expect(sent("POST", SEND).map(({ body }) => body)).toEqual([{ text: ANSWER }]);
  });

  test("a case the shop can't add to has neither a field nor a way to one", async () => {
    awa([dispute(decided())]);
    await open(PAGE);
    expect(screen.getByTestId("shop-case-decided")).toHaveTextContent(/^Décision du/u);
    for (const one of ["case-text", "case-add", "case-send", "shop-case-question", "shop-case-reason"])
      expect([one, screen.queryByTestId(one)]).toEqual([one, null]);
  });

  test("money to give back: the sum and its reference, then the day the partner had it (T34, FQ128)", async () => {
    const debt = { reference: "R6YB-2KVN", sale_reference: "V5KD-8HWN", owed_xof: 10_000, left_xof: 10_000 };
    awa([
      dispute(
        decided({ debt, decision: { outcome: "given_back", message: DECISION, decided_at: before(1) }, can_add: true }),
      ),
    ]);
    await open(PAGE);
    expect(screen.getByTestId("shop-case-money")).toHaveTextContent(/^10.000.F CFA à rendre au prestataire$/u);
    expect(label("shop-case-to-return")).toContain("R 6 Y B, 2 K V N");
    // Mon Bro asks about it on the decided case: the question and its field are there, and the answer goes.
    mine().question = {
      text: "Avez-vous rendu cet argent ?",
      asked_at: before(0),
      answer_by: after(2880),
      waits: true,
    };
    await readAgain();
    expect(screen.getByTestId("shop-case-question")).toHaveTextContent("Avez-vous rendu cet argent ?");
    await write("Oui, ce matin.");
    await press("case-send");
    expect(mine().history.at(-1)).toMatchObject({ kind: "answer", text: "Oui, ce matin." });
    expect(screen.getByTestId("shop-case-told")).toHaveTextContent(tp("cases.answer.sent"));
    // A part of it is back: what's left, and of how much.
    mine().debt = { ...debt, left_xof: 6_000 };
    await readAgain();
    expect(screen.getByTestId("shop-case-money")).toHaveTextContent(
      /^Encore 6.000.F CFA à rendre au prestataire, sur 10.000.F CFA$/u,
    );
    expect(label("shop-case-money")).toBe("Encore 6000 francs CFA à rendre au prestataire, sur 10000 francs CFA");
    expect(label("shop-case-to-return")).toContain("R 6 Y B, 2 K V N");
    mine().debt = { ...debt, left_xof: 0, returned_at: before(0) };
    await readAgain();
    expect(screen.getByTestId("shop-case-money")).toHaveTextContent(/rendus au prestataire le/u);
    expect(screen.queryByTestId("shop-case-to-return")).toBeNull();
  });
});

const APPEAL = `${READ}/appeal`;
const WHY = "La grille était entière quand le client est parti.";
const contested = () => ({
  state: "appealed" as const,
  can_appeal: false,
  can_add: true,
  history: [...mine().history, { kind: "appealed", at: world.intentTime, text: WHY }],
});

describe("contesting a decision", () => {
  const OWING = { reference: "R6YB-2KVN", sale_reference: "V5KD-8HWN", owed_xof: 10_000, left_xof: 10_000 };

  test("once, in words alone: what was sent, that Mon Bro reads it, and that the decision applies meanwhile (F12, FQ128)", async () => {
    awa([dispute(decided())]);
    await open(PAGE);
    expect(screen.getByText(tp("cases.contest.note"))).toBeTruthy();
    expect(screen.queryByTestId("case-add")).toBeNull();
    await press("case-contest");
    // The field's own words; no photo goes with an appeal; the way there leaves, its line stays once.
    expect(screen.getByTestId("case-send")).toHaveTextContent("Envoyer mon recours");
    expect(screen.queryByTestId("case-photo-add")).toBeNull();
    expect(screen.queryByTestId("case-contest")).toBeNull();
    expect(screen.getAllByText(tp("cases.contest.note"))).toHaveLength(1);
    expect(disabled("case-send")).toBe(true);
    await write(`  ${WHY}  `);
    await press("case-send");
    expect(sent("POST", APPEAL).map(({ body }) => body)).toEqual([{ statement: WHY }]);
    expect(screen.getByTestId("shop-case-told")).toHaveTextContent(tp("cases.contest.sent"));
    expect(screen.getByText(/^Votre recours ·/u)).toBeTruthy();
    expect(screen.getByText(WHY)).toBeTruthy();
    expect(screen.getByTestId("shop-case-status")).toHaveTextContent("Mon Bro relit votre recours.");
    expect(screen.getByTestId("shop-case-meanwhile")).toHaveTextContent("La décision s’applique en attendant.");
    // What was decided stands, and it can't be contested twice; something can still be added.
    expect(screen.getByTestId("shop-case-title")).toHaveTextContent("L’argent sera rendu au client");
    expect(screen.getByTestId("shop-case-message")).toHaveTextContent(DECISION);
    expect(screen.queryByTestId("case-contest")).toBeNull();
    expect(screen.getByTestId("case-add")).toBeTruthy();
  });

  test("the answer to it is read under the decision, which nothing changes", async () => {
    awa([dispute(decided())]);
    Object.assign(mine(), contested());
    Object.assign(mine(), {
      state: "resolved",
      can_add: false,
      history: [
        ...mine().history,
        { kind: "appeal_answered", at: world.intentTime, text: "La décision est maintenue." },
      ],
    });
    await open(PAGE);
    expect(screen.getByText(/^Réponse à votre recours ·/u)).toBeTruthy();
    expect(screen.getByText("La décision est maintenue.")).toBeTruthy();
    expect(screen.getByTestId("shop-case-title")).toHaveTextContent("L’argent sera rendu au client");
    for (const one of ["shop-case-status", "shop-case-meanwhile", "case-contest", "case-add"])
      expect([one, screen.queryByTestId(one)]).toEqual([one, null]);
  });

  test("a decision for the shop has nothing to contest, nor one contested already", async () => {
    awa([dispute(decided({ can_appeal: false }))]);
    await open(PAGE);
    expect(screen.queryByTestId("case-contest")).toBeNull();
    expect(screen.queryByText(tp("cases.contest.note"))).toBeNull();
  });

  test("a kind this version doesn't know, open to Finance: it reads the decision and isn't offered to contest it (T20)", async () => {
    awa([dispute({ ...decided(), kind: "payout" })], FINANCE);
    await open(PAGE);
    expect(screen.getByTestId("shop-case-title")).toHaveTextContent("L’argent sera rendu au client");
    expect(screen.queryByTestId("case-contest")).toBeNull();
  });

  test("a lost answer goes again under the same key, once (T54), and is never mixed with a precision's", async () => {
    awa([dispute(decided({ can_add: true, debt: OWING }))]);
    await open(PAGE);
    await press("case-contest");
    await write(WHY);
    reply(`POST ${APPEAL}`, lostOnTheWay);
    await press("case-send");
    expect(screen.getByTestId("case-notice")).toHaveTextContent(tp("cases.unconfirmed"));
    // Held as it was, and never closed until its fate is known.
    expect(screen.queryByTestId("case-cancel")).toBeNull();
    await write("Autre chose.");
    expect(screen.getByTestId("case-text").props.value).toBe(WHY);
    await press("case-send");
    const tries = sent("POST", APPEAL);
    expect([tries.length, new Set(tries.map(({ key }) => key)).size]).toEqual([2, 1]);
    expect(mine().history.filter(({ kind }) => kind === "appealed")).toHaveLength(1);
    expect(sent("POST", SEND)).toHaveLength(0);
    // The precision's field opens empty.
    await press("case-add");
    expect(screen.getByTestId("case-text").props.value).toBe("");
  });

  test("the page left while it's on its way: what was written is there again, and goes once (T54)", async () => {
    awa([dispute(decided())]);
    await open("/pro/boutique/assistance");
    await press("case-row-cas_1");
    await press("case-contest");
    await write(WHY);
    reply(`POST ${APPEAL}`, down);
    await press("case-send");
    await goBack();
    await press("case-row-cas_1");
    expect(screen.getByTestId("case-text").props.value).toBe(WHY);
    expect(screen.getByTestId("case-send")).toHaveTextContent("Envoyer mon recours");
    await press("case-send");
    const tries = sent("POST", APPEAL);
    expect([tries.length, new Set(tries.map(({ key }) => key)).size]).toEqual([2, 1]);
  });

  test("an answer and an appeal each keep their own words, the page left in between", async () => {
    awa([dispute({ ...decided({ can_add: true, debt: OWING }), question: dispute().question as never })]);
    await open("/pro/boutique/assistance");
    await press("case-row-cas_1");
    await write(ANSWER);
    await goBack();
    await press("case-row-cas_1");
    await press("case-contest");
    expect(screen.getByTestId("case-text").props.value).toBe("");
    await write(WHY);
    await goBack();
    await press("case-row-cas_1");
    expect(screen.getByTestId("case-text").props.value).toBe(ANSWER);
    await press("case-contest");
    expect(screen.getByTestId("case-text").props.value).toBe(WHY);
  });

  test("contested by someone else meanwhile: nothing is sent, the page says so and shows it", async () => {
    awa([dispute(decided())]);
    await open(PAGE);
    await press("case-contest");
    await write("Autre raison.");
    Object.assign(mine(), contested());
    await press("case-send");
    expect(screen.getByTestId("shop-case-told")).toHaveTextContent(tp("cases.moved"));
    expect(screen.getByText(WHY)).toBeTruthy();
    expect(screen.queryByTestId("case-text")).toBeNull();
    expect(mine().history.filter(({ kind }) => kind === "appealed")).toHaveLength(1);
    // The words of an appeal that can't go any more don't wait anywhere.
    expect(queryClient.getQueryData(keys.branch(BRANCH, "case-draft", "cas_1:appeal"))).toBeUndefined();
  });

  test("« Annuler » and Android's Back close it and keep its words; the precision has its own", async () => {
    awa([dispute(decided({ can_add: true, debt: OWING }))]);
    await open(PAGE);
    await press("case-contest");
    await write(WHY);
    await press("case-cancel");
    expect(screen.queryByTestId("case-text")).toBeNull();
    await press("case-add");
    expect(screen.getByTestId("case-text").props.value).toBe("");
    expect(screen.queryByTestId("case-contest")).toBeNull();
    expect(await pressBack()).toBe(true);
    await settle();
    expect(screen).toHavePathname("/pro/boutique/assistance/dossier");
    await press("case-contest");
    expect(screen.getByTestId("case-text").props.value).toBe(WHY);
  });

  test("sent while the other field is open: only its own closes, and what's typed in the other stays", async () => {
    awa([dispute(decided({ can_add: true, debt: OWING }))]);
    await open(PAGE);
    await press("case-add");
    await write(ANSWER);
    const slow = held();
    reply(`POST ${SEND}`, slow.reply);
    await press("case-send");
    // On its way, nothing closes it: neither « Annuler » nor Android's Back.
    expect(disabled("case-cancel")).toBe(true);
    expect(await pressBack()).toBe(true);
    await settle();
    expect(screen).toHavePathname("/pro/boutique/assistance/dossier");
    expect(screen.getByTestId("case-text").props.value).toBe(ANSWER);
    await slow.release();
    await settle();
    expect(screen.queryByTestId("case-text")).toBeNull();
    expect(screen.getByTestId("shop-case-told")).toHaveTextContent(tp("cases.add.sent"));
  });

  test("an answer that lands while the appeal is being written leaves its field as it is", async () => {
    awa([dispute({ ...decided({ can_add: true, debt: OWING }), question: dispute().question as never })]);
    await open(PAGE);
    await write(ANSWER);
    const slow = held();
    reply(`POST ${SEND}`, slow.reply);
    await press("case-send");
    await press("case-contest");
    // Mon Bro's question isn't read as the appeal's.
    expect(screen.queryByTestId("shop-case-question")).toBeNull();
    await write(WHY);
    await slow.release();
    await settle();
    expect(screen.getByTestId("shop-case-told")).toHaveTextContent(tp("cases.answer.sent"));
    expect(screen.getByTestId("case-text").props.value).toBe(WHY);
    await press("case-send");
    expect(sent("POST", APPEAL).map(({ body }) => body)).toEqual([{ statement: WHY }]);
  });

  test("contested with a question still waiting: both are said, the appeal first", async () => {
    awa([dispute({ ...decided({ can_add: true, debt: OWING }), question: dispute().question as never })]);
    await open(PAGE);
    await press("case-contest");
    await write(WHY);
    await press("case-send");
    expect(screen.getByTestId("shop-case-status")).toHaveTextContent("Mon Bro relit votre recours.");
    expect(screen.getByTestId("shop-case-meanwhile")).toBeTruthy();
    expect(screen.getByTestId("shop-case-question")).toHaveTextContent(QUESTION);
    expect(screen.getByTestId("case-send")).toHaveTextContent("Envoyer ma réponse");
  });

  test("the focus goes to the field that opens, and back to « Contester cette décision »; a refusal leaves with the field", async () => {
    awa([dispute(decided())]);
    await open(PAGE);
    const focused = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    focused.mockClear();
    await press("case-contest");
    expect(focused.mock.calls.map(([, event]) => event)).toEqual(["focus"]);
    await write(WHY);
    reply(`POST ${APPEAL}`, refusing(422, "INVALID_REQUEST"));
    await press("case-send");
    expect(screen.getByTestId("case-notice")).toHaveTextContent(tp("cases.notSent"));
    const before = focused.mock.calls.length;
    await press("case-cancel");
    expect(focused.mock.calls.slice(before).map(([, event]) => event)).toEqual(["focus"]);
    await press("case-contest");
    expect(screen.queryByTestId("case-notice")).toBeNull();
    expect(screen.getByTestId("case-text").props.value).toBe(WHY);
  });

  test("Mon Bro asks about a decided case that may still be contested: one field at a time", async () => {
    awa([dispute({ ...decided({ can_add: true, debt: OWING }), question: dispute().question as never })]);
    await open(PAGE);
    expect(screen.getByTestId("case-send")).toHaveTextContent("Envoyer ma réponse");
    await write(ANSWER);
    await press("case-contest");
    expect(screen.getAllByTestId("case-text")).toHaveLength(1);
    expect(screen.getByTestId("case-text").props.value).toBe("");
    await press("case-cancel");
    expect(screen.getByTestId("case-text").props.value).toBe(ANSWER);
  });

  test("the list says it's being read again", async () => {
    awa([dispute(decided())]);
    Object.assign(mine(), contested());
    await open("/pro/boutique/assistance");
    expect(screen.getByTestId("case-row-cas_1")).toHaveTextContent(/Mon Bro relit votre recours\.$/u);
  });
});

const BLOCKED = "/pro/boutique/argent/bloque";
const PHOTO_SALE = { id: "ord_2", reference: "H6WN-2PQD", title: FAN, amount: 10_000 };
function blocked(more: object = {}, role?: Role) {
  awa([], role);
  world.money.set(BRANCH, {
    sums: { at_partner_xof: 20_000, blocked_xof: 10_000 },
    sales: [{ ...PHOTO_SALE, reasons: ["partner_difference"], ...more }],
  });
}
const opened = () => world.shopCases.get(BRANCH) ?? [];
/** The business restricted by Mon Bro, its owner on Boutique. */
function restricted(cases: FakeShopCase[] = []) {
  awa(cases);
  const merchant = [...world.merchants.values()][0];
  if (!merchant) throw new Error("no merchant");
  merchant.verification = { ...merchant.verification, status: "restricted", reason: "Une vérification est en cours." };
}
const ASK = "Pourquoi cette vente est-elle bloquée ?";

describe("opening a case", () => {
  test("from a blocked sale: its name, the message and a photo go once, then the case is there, over « Bloqué »", async () => {
    blocked();
    await open("/pro/boutique/argent");
    await press("money-blocked");
    expect(label("blocked-ask-ord_2")).toBe("Contacter l’assistance, Vente H 6 W N, 2 P Q D");
    await press("blocked-ask-ord_2");
    expect(screen).toHavePathname("/pro/boutique/argent/nouveau-dossier");
    expect(screen.getByTestId("new-case-about")).toHaveTextContent(FAN);
    // Words are needed: a photo alone doesn't say what's asked.
    nextPhoto({ name: "recu.jpg" });
    await press("case-photo-add");
    expect(disabled("case-send")).toBe(true);
    await write(ASK);
    await press("case-send");
    const posts = sent("POST", LIST);
    expect(posts).toHaveLength(1);
    expect(posts[0]?.body).toEqual({
      about: { type: "sale", sale_id: "ord_2" },
      statement: ASK,
      photo_upload_ids: [expect.any(String)],
    });
    expect(filesLeft()).toEqual([]);
    expect(screen).toHavePathname("/pro/boutique/argent/dossier");
    expect(screen.getByTestId("shop-case-told")).toHaveTextContent(tp("cases.new.sent"));
    expect(screen.getByTestId("shop-case-title")).toHaveTextContent("Votre question sur une vente");
    expect(screen.getByText(ASK)).toBeTruthy();
    expect(screen.getByText("1 photo jointe")).toBeTruthy();
    // Back leads to « Bloqué », where the sale now has its case.
    await goBack();
    expect(screen).toHavePathname(BLOCKED);
    expect(screen.queryByTestId("blocked-ask-ord_2")).toBeNull();
    expect(screen.getByTestId("blocked-case-ord_2")).toBeTruthy();
  });

  test("who may: neither the finance role on « Bloqué », nor by its address; nor anyone who can't read the money (T20)", async () => {
    blocked({}, FINANCE);
    await open(BLOCKED);
    expect(screen.getByTestId("blocked-ord_2")).toBeTruthy();
    expect(screen.queryByTestId("blocked-ask-ord_2")).toBeNull();
    await act(() => {
      router.push("/pro/boutique/argent/nouveau-dossier?id=ord_2");
    });
    await settle();
    expect(screen.queryByTestId("case-text")).toBeNull();
    expect(screen.getByText("Accès à l’assistance refusé")).toBeTruthy();
    await become(MANAGER);
    expect(screen.queryByTestId("case-text")).toBeNull();
    await become(CASHIER);
    expect(screen.queryByTestId("case-text")).toBeNull();
  });

  test("a sale held only by what holds them all has no way of its own", async () => {
    blocked({ reasons: ["account_not_verified"] });
    world.money.set(BRANCH, { ...world.money.get(BRANCH), wide: ["account_not_verified"] });
    await open(BLOCKED);
    expect(screen.getByTestId("blocked-ord_2")).toBeTruthy();
    expect(screen.queryByTestId("blocked-ask-ord_2")).toBeNull();
  });

  test("a sale that isn't blocked, or another branch's: said, and nothing to send (T7)", async () => {
    blocked();
    await open("/pro/boutique/argent/nouveau-dossier?id=ord_9");
    expect(screen.getByTestId("new-case-gone")).toHaveTextContent("Cette vente n’est plus bloquée.");
    expect(screen.queryByTestId("case-text")).toBeNull();
    expect(screen.queryByTestId("case-send")).toBeNull();
  });

  test("the sale no longer blocked while it's written about: it stays named, and the message goes", async () => {
    blocked();
    await open("/pro/boutique/argent/nouveau-dossier?id=ord_2");
    await write(ASK);
    const all = world.money.get(BRANCH);
    world.money.set(BRANCH, { ...all, sales: [] });
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: keys.branch(BRANCH, "blocked"), exact: true });
    });
    await settle();
    expect(screen.getByTestId("new-case-about")).toHaveTextContent(FAN);
    expect(screen.getByTestId("case-text").props.value).toBe(ASK);
    world.money.set(BRANCH, all ?? {});
    await press("case-send");
    expect(opened()).toHaveLength(1);
  });

  /** A case open about the same sale, a customer's or the shop's, found out by the server's refusal. */
  const about = (one: { id: string; reference: string }) => ({
    ...dispute().sale,
    sale_id: one.id,
    reference: one.reference,
  });
  async function askThen(cases: FakeShopCase[]) {
    blocked();
    await open(BLOCKED);
    await press("blocked-ask-ord_2");
    await write(ASK);
    world.shopCases.set(BRANCH, cases);
    await press("case-send");
  }

  test("a case was open already: the page leads there, says the message didn't go, and has the words to send", async () => {
    const one = dispute({ kind: "sale", sale: about(PHOTO_SALE) });
    delete one.question;
    await askThen([dispute({ id: "cas_9" }), one]);
    expect(screen).toHavePathname("/pro/boutique/argent/dossier");
    expect(screen.getByTestId("shop-case-line")).toHaveTextContent(/2PQD$/);
    expect(screen.getByTestId("shop-case-told")).toHaveTextContent(tp("cases.new.already"));
    expect(screen.getByTestId("case-send")).toHaveTextContent("Envoyer ma précision");
    expect(screen.getByTestId("case-text").props.value).toBe(ASK);
    await press("case-send");
    expect(sent("POST", SEND).map(({ body }) => body)).toEqual([{ text: ASK }]);
    await goBack();
    expect(screen).toHavePathname(BLOCKED);
  });

  test("Mon Bro's question waits on that case: it's answered first, and the message is never sent as its answer", async () => {
    await askThen([dispute({ sale: about(PHOTO_SALE) })]);
    expect(screen.getByTestId("shop-case-told")).toHaveTextContent(tp("cases.new.asked"));
    expect(screen.getByTestId("case-send")).toHaveTextContent("Envoyer ma réponse");
    expect(screen.getByTestId("case-text").props.value).toBe("");
    await write(ANSWER);
    await press("case-send");
    // Then the message, in its own field.
    expect(screen.getByTestId("case-send")).toHaveTextContent("Envoyer ma précision");
    expect(screen.getByTestId("case-text").props.value).toBe(ASK);
    await press("case-send");
    expect(sent("POST", SEND).map(({ body }) => body)).toEqual([{ text: ANSWER }, { text: ASK }]);
  });

  test("the case found is already contested: it says that the message didn't go too", async () => {
    const one = dispute({ ...decided(), sale: about(PHOTO_SALE) });
    world.shopCases.set(BRANCH, [one]);
    Object.assign(one, { state: "appealed", can_appeal: false, can_add: true });
    await askThen([one]);
    expect(screen.getByTestId("shop-case-told")).toHaveTextContent(tp("cases.new.already"));
    expect(screen.getByTestId("case-text").props.value).toBe(ASK);
  });

  test("something already written to add there: the message goes under it", async () => {
    blocked();
    await open(BLOCKED);
    await press("blocked-ask-ord_2");
    await write(ASK);
    const one = dispute({ sale: about(PHOTO_SALE) });
    delete one.question;
    world.shopCases.set(BRANCH, [one]);
    queryClient.setQueryData(keys.branch(BRANCH, "case-draft", "cas_1:add"), {
      text: ANSWER,
      uploadId: null,
      lost: null,
    });
    await press("case-send");
    expect(screen.getByTestId("case-text").props.value).toBe(`${ANSWER}\n\n${ASK}`);
  });

  test("both can't go together: the page stays, says that nothing was sent, and keeps the words", async () => {
    blocked();
    await open(BLOCKED);
    await press("blocked-ask-ord_2");
    await write(ASK);
    world.shopCases.set(BRANCH, [dispute({ sale: about(PHOTO_SALE) })]);
    queryClient.setQueryData(keys.branch(BRANCH, "case-draft", "cas_1:add"), {
      text: "a".repeat(990),
      uploadId: null,
      lost: null,
    });
    await press("case-send");
    expect(screen).toHavePathname("/pro/boutique/argent/nouveau-dossier");
    expect(screen.getByTestId("shop-case-told")).toHaveTextContent(tp("cases.new.moved"));
    expect(screen.getByTestId("case-text").props.value).toBe(ASK);
  });

  test("the open case is about something else, and this sale's is over: nobody is led to either, nor the words", async () => {
    blocked();
    await open(BLOCKED);
    await press("blocked-ask-ord_2");
    await write(ASK);
    reply(`POST ${LIST}`, refusing(409, "STATE_CONFLICT"));
    world.shopCases.set(BRANCH, [dispute(), dispute({ ...decided(), id: "cas_2", sale: about(PHOTO_SALE) })]);
    await press("case-send");
    expect(screen).toHavePathname("/pro/boutique/argent/nouveau-dossier");
    expect(queryClient.getQueryData(keys.branch(BRANCH, "case-draft", "cas_1:add"))).toBeUndefined();
  });

  test("the page left before a refusal: nobody is led anywhere, and nothing is written on the open case", async () => {
    blocked();
    await open(BLOCKED);
    await press("blocked-ask-ord_2");
    await write(ASK);
    const slow = held();
    reply(`POST ${LIST}`, slow.reply);
    await press("case-send");
    world.shopCases.set(BRANCH, [dispute({ sale: about(PHOTO_SALE) })]);
    await goBack();
    await slow.release();
    await settle();
    expect(screen).toHavePathname(BLOCKED);
    expect(queryClient.getQueryData(keys.branch(BRANCH, "case-draft", "cas_1:add"))).toBeUndefined();
  });

  test("on another tab when the answer comes: nobody is pulled out of it; back there, the case is there, and Back leads to « Bloqué »", async () => {
    blocked();
    await open(BLOCKED);
    await press("blocked-ask-ord_2");
    await write(ASK);
    const slow = held();
    reply(`POST ${LIST}`, slow.reply);
    await press("case-send");
    await press("tab-accueil");
    expect(screen).toHavePathname("/pro/accueil");
    await slow.release();
    await settle();
    expect(screen).toHavePathname("/pro/accueil");
    await press("tab-boutique");
    expect(screen).toHavePathname("/pro/boutique/argent/dossier");
    expect(screen.getByTestId("shop-case-told")).toHaveTextContent(tp("cases.new.sent"));
    await goBack();
    expect(screen).toHavePathname(BLOCKED);
  });

  test("« Votre message est envoyé. » is said once, and never by an address", async () => {
    blocked();
    await open("/pro/boutique/argent/nouveau-dossier?id=ord_2");
    await write(ASK);
    await press("case-send");
    expect(screen.getByTestId("shop-case-told")).toHaveTextContent(tp("cases.new.sent"));
    await act(() => {
      router.push("/pro/boutique/argent/dossier?id=cas_new_1&from=sent");
    });
    await settle();
    expect(screen.getByTestId("shop-case-title")).toBeTruthy();
    expect(screen.queryByTestId("shop-case-told")).toBeNull();
  });

  test("another sale at the same page starts from its own name and an empty field", async () => {
    blocked();
    const other = { ...PHOTO_SALE, id: "ord_3", reference: "K7TM-4WXC", title: "Mixeur", reasons: ["refund_open"] };
    const all = world.money.get(BRANCH);
    world.money.set(BRANCH, { ...all, sales: [...(all?.sales ?? []), other] });
    await open("/pro/boutique/argent/nouveau-dossier?id=ord_2");
    await write(ASK);
    await act(() => {
      router.setParams({ id: "ord_3" });
    });
    await settle();
    expect(screen.getByTestId("new-case-about")).toHaveTextContent("Mixeur");
    expect(screen.getByTestId("case-text").props.value).toBe("");
  });

  test("refused with nothing to lead to: it says so, and the words stay", async () => {
    blocked();
    await open("/pro/boutique/argent/nouveau-dossier?id=ord_2");
    await write(ASK);
    reply(`POST ${LIST}`, refusing(409, "STATE_CONFLICT"));
    const announced = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    announced.mockClear();
    await press("case-send");
    expect(screen).toHavePathname("/pro/boutique/argent/nouveau-dossier");
    expect(screen.getByTestId("shop-case-told")).toHaveTextContent(tp("cases.new.moved"));
    expect(announced.mock.calls.flat().filter((words) => words === tp("cases.new.moved"))).toHaveLength(1);
    expect(screen.getByTestId("case-text").props.value).toBe(ASK);
    // Tried again, what the page said of the last try leaves with it.
    reply(`POST ${LIST}`, refusing(422, "INVALID_REQUEST"));
    await press("case-send");
    expect(screen.queryByTestId("shop-case-told")).toBeNull();
    expect(screen.getByTestId("case-notice")).toHaveTextContent(tp("cases.notSent"));
    await press("case-send");
    expect(opened()).toHaveLength(1);
  });

  test("a lost answer goes again under the same key: one case (T54)", async () => {
    blocked();
    await open("/pro/boutique/argent/nouveau-dossier?id=ord_2");
    await write(ASK);
    reply(`POST ${LIST}`, down);
    await press("case-send");
    expect(screen.getByTestId("case-notice")).toHaveTextContent(tp("cases.unconfirmed"));
    await press("case-send");
    const tries = sent("POST", LIST);
    expect([tries.length, new Set(tries.map(({ key }) => key)).size]).toEqual([2, 1]);
    expect(opened()).toHaveLength(1);
    expect(screen).toHavePathname("/pro/boutique/argent/dossier");
  });

  test("the page left while it's on its way: nobody is taken anywhere, and « Bloqué » has the case", async () => {
    blocked();
    await open(BLOCKED);
    await press("blocked-ask-ord_2");
    await write(ASK);
    const slow = held();
    reply(`POST ${LIST}`, slow.reply);
    await press("case-send");
    await goBack();
    await slow.release();
    await settle();
    expect(screen).toHavePathname(BLOCKED);
    expect(screen.queryByTestId("blocked-ask-ord_2")).toBeNull();
    // Opened later, the case shows the message itself: nothing was kept to say of a send.
    await press("blocked-case-ord_2");
    expect(screen.getByTestId("shop-case-title")).toBeTruthy();
    expect(screen.queryByTestId("shop-case-told")).toBeNull();
  });

  test("offline: the button is off and says why; the words stay (T52)", async () => {
    blocked();
    await open("/pro/boutique/argent/nouveau-dossier?id=ord_2");
    await write(ASK);
    await act(() => {
      onlineManager.setOnline(false);
    });
    await settle();
    expect(disabled("case-send")).toBe(true);
    expect(screen.getByTestId("case-text").props.value).toBe(ASK);
    expect(persisted()).not.toContain(ASK);
  });

  test("never read: the panel and « Réessayer »", async () => {
    blocked();
    reply(`GET /v1/branches/${BRANCH}/blocked-sales`, down, down, down);
    await open("/pro/boutique/argent/nouveau-dossier?id=ord_2");
    expect(screen.queryByTestId("case-send")).toBeNull();
    await settle(20_000);
    expect(screen.getByTestId("new-case-failed")).toHaveTextContent(/Impossible d’afficher cette vente/u);
    await press("new-case-retry");
    expect(screen.getByTestId("new-case-about")).toHaveTextContent(FAN);
  });

  test("from the restriction: the case is about it, never another one that's open, and answered in « Assistance »", async () => {
    restricted([dispute()]);
    await open("/pro/boutique");
    await press("verification-support");
    expect(screen).toHavePathname("/pro/boutique/assistance/nouveau");
    expect(screen.getByTestId("new-case-about")).toHaveTextContent("Restriction de la boutique");
    expect(screen.getByText(tp("cases.new.note"))).toBeTruthy();
    await write("La restriction est-elle toujours en place ?");
    await press("case-send");
    expect(sent("POST", LIST).map(({ body }) => body)).toEqual([
      { about: { type: "restriction" }, statement: "La restriction est-elle toujours en place ?" },
    ]);
    expect(screen).toHavePathname("/pro/boutique/assistance/dossier");
    expect(screen.getByTestId("shop-case-title")).toHaveTextContent("Votre question sur la restriction");
    await goBack();
    expect(screen).toHavePathname("/pro/boutique");
    // One at a time: the same way now leads to it, and Boutique has « Assistance ».
    expect(screen.getByTestId("shop-way-cases")).toBeTruthy();
    await press("verification-support");
    expect(screen).toHavePathname("/pro/boutique/assistance/dossier");
  });

  test("the restriction's page by its address: neither Finance nor a cashier (T20)", async () => {
    restricted();
    const access = world.pro.branches[0];
    if (access) world.pro.branches[0] = { ...access, ...FINANCE };
    await open("/pro/boutique/assistance/nouveau");
    expect(screen.getByText("Accès à l’assistance refusé")).toBeTruthy();
    await become(CASHIER);
    expect(screen.queryByTestId("case-text")).toBeNull();
    expect(screen.queryByTestId("case-send")).toBeNull();
  });

  test("tapped before the cases are read: the page opens, and an open case about it is found by sending", async () => {
    const mine = dispute({ kind: "restriction" });
    for (const field of ["sale", "question", "problem", "held_xof"] as const) Reflect.deleteProperty(mine, field);
    restricted([mine]);
    const slow = held();
    reply(`GET ${LIST}`, slow.reply);
    await open("/pro/boutique");
    await press("verification-support");
    expect(screen).toHavePathname("/pro/boutique/assistance/nouveau");
    await slow.release();
    await settle();
    await write("Est-ce bientôt fini ?");
    await press("case-send");
    expect(screen).toHavePathname("/pro/boutique/assistance/dossier");
    expect(screen.getByTestId("shop-case-told")).toHaveTextContent(tp("cases.new.already"));
  });

  test("an earlier case about the restriction, decided: a new one may be opened", async () => {
    const old = dispute({ ...decided(), kind: "restriction" });
    delete old.sale;
    restricted([old]);
    await open("/pro/boutique");
    await press("verification-support");
    expect(screen).toHavePathname("/pro/boutique/assistance/nouveau");
  });

  test("a server without the cases yet: « Contacter l'assistance » still leads to the site's help", async () => {
    restricted();
    reply(`GET ${LIST}`, refusing(404, "NOT_FOUND"), refusing(404, "NOT_FOUND"), refusing(404, "NOT_FOUND"));
    const site = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    await open("/pro/boutique");
    await press("verification-support");
    expect(screen).toHavePathname("/pro/boutique");
    expect(site).toHaveBeenCalledTimes(1);
    site.mockRestore();
  });

  test("a shop still being checked: « Contacter l'assistance » is the site's help, not a case about a restriction", async () => {
    restricted();
    const merchant = [...world.merchants.values()][0];
    if (merchant) merchant.verification = { ...merchant.verification, status: "submitted" };
    const site = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    await open("/pro/boutique");
    await press("verification-support");
    expect(screen).toHavePathname("/pro/boutique");
    expect(site).toHaveBeenCalledTimes(1);
    site.mockRestore();
  });

  test("a server without the cases yet: « Bloqué » offers no way to open one", async () => {
    blocked();
    reply(`GET ${LIST}`, refusing(404, "NOT_FOUND"), refusing(404, "NOT_FOUND"));
    await open(BLOCKED);
    expect(screen.getByTestId("blocked-ord_2")).toBeTruthy();
    expect(screen.queryByTestId("blocked-ask-ord_2")).toBeNull();
  });

  test("signed out while it's on its way: nothing of the case comes back into the memory (T14)", async () => {
    blocked();
    await open("/pro/boutique/argent/nouveau-dossier?id=ord_2");
    await write(ASK);
    const slow = held();
    reply(`POST ${LIST}`, slow.reply);
    await press("case-send");
    await act(() => {
      router.replace("/moi");
      queryClient.clear();
    });
    await slow.release();
    await settle();
    expect(
      JSON.stringify(
        queryClient
          .getQueryCache()
          .getAll()
          .map(({ state }) => state.data),
      ),
    ).not.toContain(ASK);
  });
});

describe("a weak connection, and what's kept", () => {
  test("a server without the list yet: no way there, and the branch's other copies stay (T52)", async () => {
    awa();
    await open("/pro/accueil");
    const before404 = queryClient.getQueryData(keys.branch(BRANCH, "dashboard"));
    expect(before404).toBeDefined();
    reply(`GET ${LIST}`, refusing(404, "NOT_FOUND"), refusing(404, "NOT_FOUND"));
    await act(() => {
      router.navigate("/pro/boutique");
    });
    await settle();
    expect(screen.queryByTestId("shop-way-cases")).toBeNull();
    expect(queryClient.getQueryData(keys.branch(BRANCH, "dashboard"))).toEqual(before404);
    // Its own page says it can't be shown, never that there's none.
    await act(() => {
      router.navigate("/pro/boutique/assistance");
    });
    await settle();
    expect(screen.getByTestId("cases-failed")).toBeTruthy();
    expect(screen.queryByTestId("cases-none")).toBeNull();
    await press("cases-retry");
    expect(screen.getByTestId("case-row-cas_1")).toBeTruthy();
  });

  test("« Votre réponse est envoyée. » leaves when the case is decided", async () => {
    awa();
    await open(PAGE);
    await write(ANSWER);
    await press("case-send");
    expect(screen.getByTestId("shop-case-told")).toBeTruthy();
    Object.assign(mine(), decided());
    await readAgain();
    expect(screen.getByTestId("shop-case-message")).toHaveTextContent(DECISION);
    expect(screen.queryByTestId("shop-case-told")).toBeNull();
  });

  test("offline: the case as last read, with its hour, and the button off; the words stay (T52)", async () => {
    awa();
    await open(PAGE);
    await write(ANSWER);
    await act(() => {
      onlineManager.setOnline(false);
    });
    await settle();
    expect(screen.getByTestId("shop-case-stale")).toBeTruthy();
    expect(screen.getByTestId("shop-case-question")).toBeTruthy();
    expect(disabled("case-send")).toBe(true);
    expect(screen.getByTestId("case-text").props.value).toBe(ANSWER);
    await act(() => {
      onlineManager.setOnline(true);
    });
    await settle();
    await press("case-send");
    expect(mine().history.at(-1)).toMatchObject({ kind: "answer", text: ANSWER });
  });

  test("never read: the panel and « Réessayer », for the list as for a case", async () => {
    awa();
    reply(`GET ${LIST}`, down, down, down, down, down, down);
    await open("/pro/boutique/assistance");
    await settle(20_000);
    expect(screen.getByTestId("cases-failed")).toHaveTextContent(new RegExp(tp("cases.failed"), "u"));
    expect(screen.queryByTestId("cases-none")).toBeNull();
    world.replies.clear();
    await press("cases-retry");
    await settle(5_000);
    expect(screen.getByTestId("case-row-cas_1")).toBeTruthy();
    reply(`GET ${READ}`, down, down, down, down, down, down);
    await press("case-row-cas_1");
    await settle(20_000);
    expect(screen.getByTestId("shop-case-failed")).toHaveTextContent(new RegExp(tp("cases.oneFailed"), "u"));
    expect(screen.queryByTestId("shop-case-gone")).toBeNull();
  });

  test("no case: one sentence, said only once it's read", async () => {
    awa([]);
    const slow = held();
    reply(`GET ${LIST}`, slow.reply);
    await open("/pro/boutique/assistance");
    expect(screen.queryByTestId("cases-none")).toBeNull();
    await slow.release();
    await settle();
    expect(screen.getByTestId("cases-none")).toHaveTextContent(tp("cases.none"));
    // Nothing simulated to label.
    expect(screen.queryByText(tb("payments.simulated"))).toBeNull();
  });

  test("the simulation is said by the answer alone (T44)", async () => {
    awa([dispute({ simulated: false })]);
    await open(PAGE);
    expect(screen.queryByText(tb("payments.simulated"))).toBeNull();
    mine().simulated = true;
    await readAgain();
    expect(screen.getByText(tb("payments.simulated"))).toBeTruthy();
  });

  test("nothing of a case is on the phone, and nothing of the customer's, nor a photo's address, anywhere (T9, T14)", async () => {
    awa();
    mine().evidence = ["upl_old"];
    await open("/pro/boutique/assistance");
    await press("case-row-cas_1");
    nextPhoto({ name: "grille.jpg" });
    await press("case-photo-add");
    await write(ANSWER);
    await press("case-send");
    const phone = [
      persisted(),
      JSON.stringify(await AsyncStorage.multiGet(await AsyncStorage.getAllKeys())),
      JSON.stringify([...SecureStore.__items.values()]),
    ].join("\n");
    for (const one of ["W4RT", "V5KD", ANSWER, QUESTION, "upl_1"])
      expect([one, phone.includes(one)]).toEqual([one, false]);
    const memory = JSON.stringify([
      queryClient
        .getQueryCache()
        .getAll()
        .map(({ queryKey, state }) => [queryKey, state.data]),
      queryClient
        .getMutationCache()
        .getAll()
        .map(({ state }) => state),
    ]);
    expect(memory).toContain("W4RT");
    const planted = [
      SHOP_CASE_SENTINELS.customer_statement,
      "sentinel-m19-photo",
      SHOP_CASE_SENTINELS.customer_phone,
      SHOP_CASE_SENTINELS.refund_reference,
      SHOP_CASE_SENTINELS.internal_note,
      EVIDENCE_SENTINEL,
      "upl_old",
    ];
    for (const one of planted) {
      expect([one, memory.includes(one)]).toEqual([one, false]);
      expect([one, JSON.stringify(screen.toJSON()).includes(one)]).toEqual([one, false]);
    }
  });
});
