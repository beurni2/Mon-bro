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
import { AccessibilityInfo } from "react-native";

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
    await open("/pro/ventes/argent");
    await press("money-blocked");
    expect(screen.queryByTestId("blocked-case-ord_2")).toBeNull();
    expect(label("blocked-case-ord_1")).toBe("Voir le dossier, Vente V 5 K D, 8 H W N");
    await press("blocked-case-ord_1");
    expect(screen).toHavePathname("/pro/ventes/dossier");
    expect(screen.getByTestId("shop-case-question")).toBeTruthy();
    await goBack();
    expect(screen).toHavePathname("/pro/ventes/bloque");
  });

  test("Boutique: « Assistance » is there once the shop has a case, and leaves nothing to read without one", async () => {
    awa([]);
    await open("/pro/boutique");
    expect(screen.queryByTestId("verification-cases")).toBeNull();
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
    await press("verification-cases");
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
    await open("/pro/ventes/bloque");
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
    expect(screen.getByTestId("verification-cases")).toBeTruthy();
    // The list kept in memory holds the sale's case alone: nothing there for the finance role, before it's read again.
    const slow = held();
    reply(`GET ${LIST}`, slow.reply, slow.reply);
    await become({ roles: ["finance"], capabilities: ["view_settlements"] });
    expect(JSON.stringify(queryClient.getQueryData(keys.branch(BRANCH, "cases")))).toContain("cas_1");
    for (const one of ["verification-cases", "role-cases"])
      expect([one, screen.queryByTestId(one)]).toEqual([one, null]);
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
    expect(screen.queryByTestId("role-cases")).toBeNull();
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

  test("a case the shop can't add to has neither a field nor a way to one", async () => {
    awa([dispute(decided())]);
    await open(PAGE);
    expect(screen.getByTestId("shop-case-decided")).toHaveTextContent(/^Décision du/u);
    for (const one of ["case-text", "case-add", "case-send", "shop-case-question", "shop-case-reason"])
      expect([one, screen.queryByTestId(one)]).toEqual([one, null]);
  });

  test("money to give back: the sum and its reference, then the day the partner had it (T34, FQ128)", async () => {
    const debt = { reference: "R6YB-2KVN", sale_reference: "V5KD-8HWN", owed_xof: 10_000 };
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
    mine().debt = { ...debt, returned_at: before(0) };
    await readAgain();
    expect(screen.getByTestId("shop-case-money")).toHaveTextContent(/rendus au prestataire le/u);
    expect(screen.queryByTestId("shop-case-to-return")).toBeNull();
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
    expect(screen.queryByTestId("verification-cases")).toBeNull();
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
