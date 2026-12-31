// A plan the buyer takes part in, as a person goes through it (Stage 6, slice 5; B20, B04 / Plan en cours; ux §11;
// spec §11; F06, F08; docs/plans/stage-6-app-participation.md), over Expo Router's testing library and the fake API:
// - what comes back is said before the question, and the server's clock ends it (T1);
// - leaving is sent once, whatever is lost on the way (T54), and what was read before it isn't believed any more;
// - the plans they take part in come first, whatever their zones, and « Tu participes » is the partner's word (T34).
import { onlineManager } from "@tanstack/react-query";
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { AccessibilityInfo, BackHandler } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { forgetPlace } from "../src/plans/moved.ts";
import { saveGuestChoices } from "../src/prefs/guest.ts";
import {
  app,
  ben,
  gounghin,
  held,
  installFakeApi,
  json,
  offered,
  ouaga,
  pissy,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  world,
  type FakePlan,
} from "./fake-api.ts";
import { forgetLayout, laidOut } from "./laid-out.ts";
import { phoneCopy } from "./persisted.ts";

let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

beforeEach(installFakeApi);
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
/** The time that passes with the page open, the server's too. */
async function pass(ms: number) {
  for (let left = ms; left > 0; left -= 10_000) {
    const step = Math.min(left, 10_000);
    world.priceTime = new Date(Date.parse(world.priceTime) + step).toISOString();
    await settle(step);
  }
}
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
const plain = (text: unknown) => String(text).replace(/\s+/gu, " ").trim();
const words = (testID: string) => new RegExp(testID, "u");
const page = (plan: FakePlan) => `/plans-d-offre/${plan.id}` as const;
const leaves = (plan: FakePlan) => sent("POST", `/v1/participations/par_${plan.id}/cancellation`);
const lost = () => Promise.reject(new TypeError("Network request failed"));
/** The server answers nothing while `down`. */
let down = false;
const whileDown = (next: () => Response) => (down ? lost() : Promise.resolve(next()));

/** The fan, which Ben takes part in: his payment stands as `paid` says. */
function joined(more: Partial<FakePlan> = {}, paid: "pending" | "to_verify" | "confirmed" = "confirmed") {
  const plan = offered({ confirmed: 18, ...more });
  const payment = `pay_${plan.id}`;
  world.payments.push({
    id: payment,
    reference: "P7QM-4TXD",
    kind: plan.upfront.kind,
    state: paid,
    simulated: true,
    entry: plan.entry,
    shop: plan.shop,
    zone: plan.zone,
    amount: plan.upfront.amount,
    ...(plan.fees ? { fees: plan.fees } : {}),
    startedAt: world.priceTime,
    ...(paid === "confirmed" ? { confirmedAt: world.priceTime } : {}),
    plan: plan.id,
  });
  plan.place = { state: paid === "confirmed" ? "confirmed" : paid === "pending" ? "paying" : "checking", payment };
  return plan;
}
/** The last instant to leave has passed at the server. */
const tooLate = (plan: FakePlan) => {
  plan.cancelBefore = world.priceTime;
};
const later = (ms: number) => new Date(Date.parse(world.priceTime) + ms).toISOString();
/** The plan can't be read: each read is tried three times. */
const unread = (plan: FakePlan) => {
  reply(`GET /v1/me/campaigns/${plan.id}`, ...Array.from({ length: 6 }, () => lost));
};
async function readAgain() {
  await act(() => {
    void queryClient.invalidateQueries();
  });
  await settle();
}
async function open(path: string) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = { ...ben(), zones: [gounghin] };
  await renderRouter(app, { initialUrl: path });
  await settle();
}

describe("leaving a plan (F06)", () => {
  test("it's asked first, with what comes back; then he's out, with his money on its way", async () => {
    const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    const fan = joined();
    await open(page(fan));
    await press("plan-leave");
    expect(leaves(fan)).toHaveLength(0);
    const ask = plain(screen.getByTestId("plan-leave-ask").props.children && said.mock.calls.at(-1)?.[0]);
    expect(ask).toBe(
      "Annuler ma participation ? Tu perds ta place. Tes 3000 francs CFA reviennent sur ton moyen de paiement.",
    );
    expect(screen.queryByTestId("plan-leave")).toBeNull();
    await press("plan-leave-confirm");
    expect(leaves(fan)).toHaveLength(1);
    expect(screen.getByTestId("plan-place")).toHaveTextContent(words(tb("plan.over.title")));
    const row = (testID: string) => plain(screen.getByTestId(testID).props.accessibilityLabel);
    expect(row("plan-refund")).toBe("Montant à rembourser, 3000 francs CFA");
    expect(row("plan-refund-state")).toBe("Remboursement, À venir");
    // Said by ear too, once: the press was at the foot of the page, and it's written near its top.
    const left = said.mock.calls.map(([text]) => plain(text)).filter((text) => text.includes("annulée"));
    expect(left).toEqual(["Participation annulée. Ton argent va te revenir. Montant à rembourser, 3000 francs CFA"]);
    expect(screen.queryByTestId("plan-leave")).toBeNull();
    // What was paid isn't shown as still in it. Nothing invites him back on this page: its one button follows the money.
    expect([screen.queryByTestId("plan-sums"), screen.queryByTestId("plan-join")]).toEqual([null, null]);
    expect(screen.getByTestId("plan-payment")).toHaveTextContent(words(tb("plan.participation.refund")));
    expect(screen.getAllByRole("header", { name: tb("plan.mine") })).toHaveLength(1);
  });

  test("coming back is a choice of its own: from the page of a place that's gone to the plan, then its review", async () => {
    const fan = joined();
    await open(page(fan));
    await press("plan-leave");
    await press("plan-leave-confirm");
    await press("plan-open");
    expect(screen).toHavePathname(page(fan));
    expect(screen.getByRole("header", { name: tb("plan.title") })).toBeTruthy();
    // The plan as anyone finds it: nothing says that a place of theirs still stands, or was cancelled.
    expect([screen.queryByTestId("plan-place"), screen.queryByTestId("plan-sums")]).toEqual([null, null]);
    expect(plain(screen.getByTestId("plan-join").props.accessibilityLabel)).toBe(
      "Participer de nouveau. Acompte : 3000 francs CFA",
    );
    await press("plan-join");
    expect(screen).toHavePathname(`${page(fan)}/payer`);
  });

  test("who came back, and leaves again, is told so on the same page, with the money that comes back", async () => {
    const fan = joined();
    await open(page(fan));
    await press("plan-leave");
    await press("plan-leave-confirm");
    await press("plan-open");
    expect(screen.queryByTestId("plan-place")).toBeNull();
    // Paid from there: this page is under the payment's.
    fan.place = { id: "par_second", state: "confirmed", payment: `pay_${fan.id}` };
    await readAgain();
    expect(screen.getByTestId("plan-place")).toHaveTextContent(words(tb("plan.participation.confirmed.short")));
    await press("plan-leave");
    await press("plan-leave-confirm");
    expect(sent("POST", "/v1/participations/par_second/cancellation")).toHaveLength(1);
    expect(screen.getByTestId("plan-place")).toHaveTextContent(words(tb("plan.over.title")));
    expect(screen.getByTestId("plan-refund")).toBeTruthy();
    expect(screen.queryByTestId("plan-join")).toBeNull();
  });

  test("the question has the page's one filled button, whatever the payment", async () => {
    const fan = joined({}, "to_verify");
    await open(page(fan));
    expect(screen.getByTestId("plan-payment")).toBeTruthy();
    await press("plan-leave");
    expect(screen.getByTestId("plan-leave-confirm")).toBeTruthy();
    expect(screen.queryByTestId("plan-payment")).toBeNull();
    await press("plan-leave-keep");
    expect(screen.getByTestId("plan-payment")).toBeTruthy();
  });

  test("left while the partner hadn't said: the plan's page says so, and takes no second payment (T35)", async () => {
    const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    const fan = joined({}, "pending");
    await open(page(fan));
    await press("plan-leave");
    await press("plan-leave-confirm");
    // The plan isn't on this page any more: what becomes of it isn't said here.
    said.mockClear();
    fan.suspended = true;
    await readAgain();
    expect(said.mock.calls.map(([text]) => plain(text)).join(" ")).not.toContain("nouveaux acheteurs");
    fan.suspended = false;
    await press("plan-open");
    expect(screen.getByTestId("plan-place")).toHaveTextContent(words(tb("payments.once")));
    expect(screen.queryByTestId("plan-join")).toBeNull();
    await press("plan-payment");
    expect(screen).toHavePathname(`/paiements/pay_${fan.id}`);
  });

  test("its answer is said at once, before the plan is read again", async () => {
    const fan = joined();
    await open(page(fan));
    await press("plan-leave");
    const slow = held();
    reply(`GET /v1/me/campaigns/${fan.id}`, slow.reply);
    await press("plan-leave-confirm");
    expect(screen.getByTestId("plan-place")).toHaveTextContent(words(tb("plan.over.title")));
    await slow.release();
    await settle();
  });

  test("the question comes into view as it's asked, then where it's said that they left", async () => {
    const fan = joined();
    await open(page(fan));
    const moved = laidOut("plan");
    await press("plan-leave");
    expect(moved()).toHaveLength(1);
    await press("plan-leave-confirm");
    expect(moved()).toHaveLength(2);
    forgetLayout();
  });

  test("what a press came to comes into view, each time", async () => {
    const fan = joined();
    await open(page(fan));
    const moved = laidOut("plan");
    await press("plan-leave");
    for (const seen of [1, 2]) {
      reply(`POST /v1/participations/par_${fan.id}/cancellation`, refusal(409, "STATE_CONFLICT"));
      if (seen === 2) await press("plan-leave");
      const before = moved().length;
      await press("plan-leave-confirm");
      expect(moved().length).toBeGreaterThan(before);
    }
    forgetLayout();
  });

  test("« Garder ma place » sends nothing", async () => {
    const fan = joined();
    await open(page(fan));
    await press("plan-leave");
    await press("plan-leave-keep");
    expect(screen.queryByTestId("plan-leave-ask")).toBeNull();
    expect(screen.getByTestId("plan-leave")).toBeEnabled();
    expect(leaves(fan)).toHaveLength(0);
  });

  test("with fees, it's said that they don't come back (ux §13)", async () => {
    const fan = joined({ fees: 100 });
    Object.assign(world.payments[0] as object, { fees: 100 });
    await open(page(fan));
    await press("plan-leave");
    expect(plain(screen.getByText(/^Tu perds ta place/u).props.children)).toBe(
      "Tu perds ta place. Tes 3 000 F CFA reviennent sur ton moyen de paiement. Les frais ne reviennent pas.",
    );
  });

  test("before the partner has said, no sum is promised", async () => {
    const fan = joined({}, "pending");
    await open(page(fan));
    await press("plan-leave");
    expect(screen.getByText(tb("plan.leave.bodyUnpaid"))).toBeTruthy();
    expect(screen.queryByText(/Tes /u)).toBeNull();
    await press("plan-leave-confirm");
    expect(screen.getByTestId("plan-place")).toHaveTextContent(words(tb("plan.over.title")));
    expect(screen.getByText(tb("plan.leave.unpaid"))).toBeTruthy();
    // The partner may still take it: not to be paid again meanwhile (T35), here nor on the payment's page.
    expect(screen.queryByTestId("plan-join")).toBeNull();
    await press("plan-payment");
    expect(screen).toHavePathname(`/paiements/pay_${fan.id}`);
    expect(screen.queryByText(tb("payments.unopened"))).toBeNull();
    expect(screen.queryByTestId("payment-open")).toBeNull();
  });

  test("the partner confirms while it's asked: what comes back is said again", async () => {
    const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    const fan = joined({}, "pending");
    await open(page(fan));
    await press("plan-leave");
    Object.assign(world.payments[0] as object, { state: "confirmed", confirmedAt: world.priceTime });
    fan.place = { state: "confirmed", payment: `pay_${fan.id}` };
    await pass(31_000);
    expect(plain(said.mock.calls.at(-1)?.[0])).toMatch(/Tes 3000 francs CFA reviennent/u);
  });

  test("Android's Back closes the question; over another page, it isn't the question's", async () => {
    // What still listens, the last to ask first, as Android calls them.
    const live: (() => boolean | null | undefined)[] = [];
    jest.spyOn(BackHandler, "addEventListener").mockImplementation((_name, handler) => {
      const one = () => handler({ type: "hardwareBackPress", timeStamp: 0 });
      live.push(one);
      return {
        remove: () => {
          live.splice(live.indexOf(one), 1);
        },
      };
    });
    const fan = joined();
    await open(page(fan));
    const others = live.length;
    await press("plan-leave");
    expect(live).toHaveLength(others + 1);
    await press("plan-payment");
    expect(live).toHaveLength(others);
    await act(() => {
      router.back();
    });
    await settle();
    await act(() => {
      live.at(-1)?.();
    });
    expect(screen.queryByTestId("plan-leave-ask")).toBeNull();
    expect(screen.getByTestId("plan-leave")).toBeEnabled();
  });

  test("past the last instant to leave, by the server's clock, the question goes with its button (T1)", async () => {
    const fan = joined({ cancelBefore: new Date(Date.parse(world.priceTime) + 25_000).toISOString() });
    await open(page(fan));
    await press("plan-leave");
    // The page's next read is at 30 seconds: nothing but the instant itself closes it.
    await pass(26_000);
    expect(screen.queryByTestId("plan-leave-ask")).toBeNull();
    expect(screen.queryByTestId("plan-leave")).toBeNull();
    expect(leaves(fan)).toHaveLength(0);
  });

  test("the server says it's too late: the plan is read again, then it's said", async () => {
    const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    const fan = joined();
    await open(page(fan));
    await press("plan-leave");
    reply(`POST /v1/participations/par_${fan.id}/cancellation`, () => {
      tooLate(fan);
      return Promise.resolve(refusal(409, "STATE_CONFLICT"));
    });
    await press("plan-leave-confirm");
    expect(screen.getByTestId("plan-leave-notice")).toHaveTextContent(words(tb("plan.leave.conflict")));
    expect(said.mock.calls.map(([text]) => plain(text))).toContain(plain(tb("plan.leave.conflict")));
    expect(screen.getByText(/Tu participes/u)).toBeTruthy();
  });

  test("refused for a place that had already ended: only what the plan says next is said", async () => {
    const fan = joined();
    await open(page(fan));
    await press("plan-leave");
    // They left on another phone meanwhile, and the plan can't be read again.
    fan.place = { state: "ended", ended: "buyer_cancelled", payment: `pay_${fan.id}` };
    unread(fan);
    reply(`POST /v1/participations/par_${fan.id}/cancellation`, refusal(409, "STATE_CONFLICT"));
    await press("plan-leave-confirm");
    expect(screen.getByTestId("plan-leave-notice")).toHaveTextContent(tb("plan.leave.unknown"));
    await pass(80_000);
    expect(screen.getByTestId("plan-place")).toHaveTextContent(words(tb("plan.over.title")));
    expect(screen.queryByTestId("plan-leave-notice")).toBeNull();
  });

  test("refused while they may still leave: they're told to try again, with the button (T54)", async () => {
    const fan = joined();
    await open(page(fan));
    await press("plan-leave");
    reply(`POST /v1/participations/par_${fan.id}/cancellation`, refusal(409, "STATE_CONFLICT"));
    await press("plan-leave-confirm");
    expect(screen.getByTestId("plan-leave-notice")).toHaveTextContent(tb("plan.leave.refused"));
    expect(screen.getByTestId("plan-leave")).toBeEnabled();
  });

  test("too many tries: what's left to wait counts down, and the button waits with it", async () => {
    const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    const fan = joined();
    await open(page(fan));
    await press("plan-leave");
    reply(
      `POST /v1/participations/par_${fan.id}/cancellation`,
      refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 }),
    );
    said.mockClear();
    await press("plan-leave-confirm");
    expect(screen.getByText(/00:(30|29)/u)).toBeTruthy();
    expect(screen.getByTestId("plan-leave")).toBeDisabled();
    await settle(5000);
    expect(screen.getByText(/00:2[45]/u)).toBeTruthy();
    // Said once, not at each second.
    expect(said.mock.calls.filter(([text]) => /00:/u.test(text))).toHaveLength(1);
    await settle(27_000);
    expect(screen.queryByTestId("plan-leave-notice")).toBeNull();
    expect(screen.getByTestId("plan-leave")).toBeEnabled();
  });

  test("too many tries judged nothing: the place still stands on the page, unread again", async () => {
    const fan = joined();
    await open(page(fan));
    await press("plan-leave");
    reply(`POST /v1/participations/par_${fan.id}/cancellation`, refusal(429, "RATE_LIMITED"));
    reply(`GET /v1/me/campaigns/${fan.id}`, ...Array.from({ length: 6 }, () => lost));
    await press("plan-leave-confirm");
    expect(screen.getByTestId("plan-leave-notice")).toBeTruthy();
    expect(screen.getByText(/Tu participes/u)).toBeTruthy();
    expect(screen.getByTestId("plan-leave")).toBeEnabled();
  });

  test("a lost answer: read again, and the next press is the same command (T54)", async () => {
    const fan = joined();
    await open(page(fan));
    await press("plan-leave");
    reply(`POST /v1/participations/par_${fan.id}/cancellation`, lost);
    await press("plan-leave-confirm");
    expect(screen.getByTestId("plan-leave-notice")).toHaveTextContent(words(tb("reserve.cancelUnconfirmed")));
    await press("plan-leave");
    await press("plan-leave-confirm");
    const [first, second] = leaves(fan);
    expect(second?.key).toBe(first?.key);
    expect(screen.queryByTestId("plan-leave-notice")).toBeNull();
    expect(fan.place?.state).toBe("ended");
  });

  test("its answer lost after the server took it: the plan says they left, and nothing asks for more", async () => {
    const fan = joined();
    await open(page(fan));
    await press("plan-leave");
    reply(`POST /v1/participations/par_${fan.id}/cancellation`, (next) => {
      next();
      return lost();
    });
    await press("plan-leave-confirm");
    expect(screen.getByTestId("plan-place")).toHaveTextContent(words(tb("plan.over.title")));
    expect(screen.queryByTestId("plan-leave-notice")).toBeNull();
  });

  test("they come back with a new place: nothing of the last press is said of it, nor its payment opened", async () => {
    const fan = joined();
    await open(page(fan));
    await press("plan-leave");
    reply(`POST /v1/participations/par_${fan.id}/cancellation`, (next) => {
      next();
      return lost();
    });
    await press("plan-leave-confirm");
    expect(screen.getByTestId("plan-place")).toHaveTextContent(words(tb("plan.over.title")));
    // They paid again, on this page's own way.
    const [paid] = world.payments;
    if (!paid) throw new Error("no payment");
    world.payments.push({ ...paid, id: "pay_again", confirmedAt: world.priceTime });
    fan.place = { state: "confirmed", payment: "pay_again" };
    await readAgain();
    expect(screen.getByText(/Tu participes/u)).toBeTruthy();
    expect(screen.queryByTestId("plan-leave-notice")).toBeNull();
    await act(() => {
      forgetPlace(queryClient, fan.id);
    });
    expect(screen.queryByTestId("plan-payment")).toBeNull();
  });

  test("they took another place on another phone meanwhile: nothing of the last press is said of it", async () => {
    const fan = joined();
    await open(page(fan));
    await press("plan-leave");
    reply(`POST /v1/participations/par_${fan.id}/cancellation`, lost);
    reply(`GET /v1/me/campaigns/${fan.id}`, async (next) => {
      const answer = (await next().json()) as { participation: object };
      return json(200, { ...answer, participation: { ...answer.participation, id: "par_other" } });
    });
    await press("plan-leave-confirm");
    expect(screen.getByText(/Tu participes/u)).toBeTruthy();
    expect(screen.queryByTestId("plan-leave-notice")).toBeNull();
  });

  test("they left while the partner checks a confirmed payment again: what comes back is said, as the server has it", async () => {
    const fan = joined();
    await open(page(fan));
    const [paid] = world.payments;
    if (!paid) throw new Error("no payment");
    paid.state = "to_verify";
    fan.place = {
      state: "ended",
      ended: "buyer_cancelled",
      payment: paid.id,
      refund: { state: "due", amount: 3_000 },
    };
    await readAgain();
    expect(screen.getByTestId("plan-place")).toHaveTextContent(words(tb("plan.over.refund.due.line")));
    expect(screen.queryByText(tb("plan.leave.unpaid"))).toBeNull();
  });

  test("the last instant passes while it's sent: the question stays until it's answered, then the truth", async () => {
    const fan = joined({ cancelBefore: later(60_000) });
    await open(page(fan));
    await press("plan-leave");
    let drop: () => void = () => undefined;
    reply(
      `POST /v1/participations/par_${fan.id}/cancellation`,
      () =>
        new Promise((_, refuse) => {
          drop = () => {
            refuse(new TypeError("Network request failed"));
          };
        }),
    );
    await press("plan-leave-confirm");
    await pass(70_000);
    expect(screen.getByTestId("plan-leave-ask")).toBeTruthy();
    expect(screen.getByText(tb("plan.leave.leaving"))).toBeTruthy();
    tooLate(fan);
    drop();
    await settle();
    expect(screen.queryByTestId("plan-leave-ask")).toBeNull();
    expect(screen.queryByTestId("plan-leave")).toBeNull();
    // Nothing to press: nobody is told to try again.
    expect(screen.getByTestId("plan-leave-notice")).toHaveTextContent(tb("plan.leave.conflict"));
  });

  test("they leave a full plan: that it takes buyers again is no news to them", async () => {
    const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    const fan = joined({ confirmed: 30, full: true });
    await open(page(fan));
    await press("plan-leave");
    said.mockClear();
    await press("plan-leave-confirm");
    fan.full = false;
    await readAgain();
    expect(said.mock.calls.map(([text]) => plain(text)).filter((text) => text.includes("nouveaux"))).toEqual([]);
    expect(said.mock.calls.map(([text]) => plain(text)).join(" ")).toContain(plain(tb("plan.over.title")));
  });

  test("they paid fees: the question says that these don't come back (spec §13)", async () => {
    const fan = joined({ fees: 100 });
    await open(page(fan));
    await press("plan-leave");
    expect(screen.getByTestId("plan-leave-ask")).toHaveTextContent(words(tb("plan.leave.fees")));
  });

  test("at the press, the phone's copy no longer says that they take part", async () => {
    const fan = joined();
    await open("/accueil");
    await act(() => {
      router.push(page(fan));
    });
    await settle(2000);
    expect(phoneCopy("tag-ben")).toContain("my-plans");
    await press("plan-leave");
    const slow = held();
    reply(`POST /v1/participations/par_${fan.id}/cancellation`, slow.reply);
    await press("plan-leave-confirm");
    await settle(2000);
    expect(phoneCopy("tag-ben")).not.toContain("my-plans");
    await slow.release();
    await settle();
  });

  test("while the plan can't be read again, it doesn't say they're in it", async () => {
    const fan = joined();
    await open(page(fan));
    await press("plan-leave");
    reply(`GET /v1/me/campaigns/${fan.id}`, ...Array.from({ length: 6 }, () => lost));
    reply(`POST /v1/participations/par_${fan.id}/cancellation`, lost);
    await press("plan-leave-confirm");
    expect(screen.queryByText(/Tu participes/u)).toBeNull();
    // Nothing to press: nobody is told to try again, and their payment is still one press away.
    expect(screen.getByTestId("plan-leave-notice")).toHaveTextContent(tb("plan.leave.unknown"));
    expect(screen.queryByTestId("plan-leave")).toBeNull();
    await press("plan-payment");
    expect(screen).toHavePathname(`/paiements/pay_${fan.id}`);
  });

  test("the page left while it's sent: the plan and Accueil still say the truth once back", async () => {
    const fan = joined();
    await open("/accueil");
    await press(`my-plan-${fan.id}`);
    await press("plan-leave");
    const slow = held();
    reply(`POST /v1/participations/par_${fan.id}/cancellation`, slow.reply);
    await press("plan-leave-confirm");
    await act(() => {
      router.back();
    });
    await settle();
    expect(screen.getByTestId(`my-plan-${fan.id}`)).toBeTruthy();
    await slow.release();
    await settle();
    expect(screen.queryByTestId(`my-plan-${fan.id}`)).toBeNull();
  });

  test("signed out while it's sent: nothing of its answer is written on the phone (T14)", async () => {
    const fan = joined();
    await open(page(fan));
    await press("plan-leave");
    const slow = held();
    reply(`POST /v1/participations/par_${fan.id}/cancellation`, slow.reply);
    await press("plan-leave-confirm");
    await act(() => {
      router.push("/moi");
    });
    await settle();
    await press("me-sign-out");
    await slow.release();
    await settle(3_000);
    const read = queryClient.getQueryData<{ data: { place: unknown } | null }>(["plan", fan.id]);
    expect(read?.data?.place ?? null).toBeNull();
    expect(JSON.stringify(phoneCopy("tag-ben"))).not.toContain("buyer_cancelled");
  });

  test("pressed twice, sent once; what's sent can't be put away meanwhile", async () => {
    const fan = joined();
    await open(page(fan));
    await press("plan-leave");
    const slow = held();
    reply(`POST /v1/participations/par_${fan.id}/cancellation`, slow.reply);
    await press("plan-leave-confirm");
    await press("plan-leave-confirm");
    expect(screen.getByTestId("plan-leave-keep")).toBeDisabled();
    await slow.release();
    await settle();
    expect(leaves(fan)).toHaveLength(1);
  });

  test("offline, it waits (T52)", async () => {
    const fan = joined();
    await open(page(fan));
    await press("plan-leave");
    await act(() => {
      onlineManager.setOnline(false);
    });
    await settle();
    expect(screen.getByTestId("plan-leave-confirm")).toBeDisabled();
    expect(screen.getByTestId("plan-leave-waits")).toHaveTextContent(words(tb("plan.leave.offline")));
    expect(screen.getByTestId("plan-leave-confirm")).toHaveProp("accessibilityHint", tb("plan.leave.offline"));
    await press("plan-leave-keep");
    expect(screen.getByTestId("plan-leave")).toBeDisabled();
    expect(screen.getByTestId("plan-leave")).toHaveProp("accessibilityHint", tb("plan.leave.offline"));
    await act(() => {
      onlineManager.setOnline(true);
    });
  });

  test("Accueil and « Bons plans » no longer say they take part, even offline", async () => {
    const fan = joined();
    await open("/accueil");
    expect(screen.getByTestId(`my-plan-${fan.id}`)).toBeTruthy();
    await press(`my-plan-${fan.id}`);
    expect(screen).toHavePathname(page(fan));
    await press("plan-leave");
    await press("plan-leave-confirm");
    await act(() => {
      onlineManager.setOnline(false);
    });
    await act(() => {
      router.back();
    });
    await settle();
    expect(screen).toHavePathname("/accueil");
    expect(screen.queryByTestId("home-plans")).toBeNull();
    await act(() => {
      onlineManager.setOnline(true);
    });
  });
});

describe("the plans they take part in (B04, B15)", () => {
  test("Accueil has them, two at most, with the way to the rest", async () => {
    const [fan, , last] = [
      joined(),
      joined({ closesAt: "2026-12-20T18:00:00.000Z" }),
      joined({ closesAt: "2026-12-21T18:00:00.000Z" }),
    ];
    await open("/accueil");
    expect(plain(screen.getByTestId(`my-plan-${fan.id}`).props.accessibilityLabel)).toMatch(
      /^Tu participes\. Ventilateur sur pied 16 pouces.*Prix provisoire par pièce, 13500 francs CFA\..* 18 pièces réservées sur 30\. Peut encore baisser à 10000 francs CFA/u,
    );
    expect(screen.queryByTestId(`my-plan-${last.id}`)).toBeNull();
    await press("home-plans-all");
    expect(screen).toHavePathname("/bons-plans");
    expect(screen.getByTestId(`my-plan-${last.id}`)).toBeTruthy();
  });

  test("none, and none in their zones: nothing about it on Accueil", async () => {
    offered({ zone: pissy });
    await open("/accueil");
    expect(sent("GET", "/v1/me/participations")).not.toHaveLength(0);
    expect(screen.queryByTestId("home-plans")).toBeNull();
  });

  test("Accueil left open: read again while a plan is followed, and never for someone who takes part in none (T53)", async () => {
    offered({ zone: pissy });
    await open("/accueil");
    const none = sent("GET", "/v1/me/participations").length;
    await settle(120_000);
    expect(sent("GET", "/v1/me/participations")).toHaveLength(none);
    // They join, then come back to Accueil: it's asked again, and followed from then on.
    await press("tab-bons-plans");
    const fan = joined();
    await press("tab-accueil");
    await settle();
    expect(screen.getByTestId(`my-plan-${fan.id}`)).toBeTruthy();
    const some = sent("GET", "/v1/me/participations").length;
    await settle(65_000);
    expect(sent("GET", "/v1/me/participations").length).toBeGreaterThan(some);
  });

  test("nothing of anyone's is asked for a guest", async () => {
    await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
    await renderRouter(app, { initialUrl: "/accueil" });
    await settle();
    expect(screen.queryByTestId("home-plans")).toBeNull();
    expect(sent("GET", "/v1/me/participations")).toHaveLength(0);
  });

  test("first in « Bons plans », whatever the zones, and not a second time below", async () => {
    const here = joined();
    const away = joined({ zone: pissy, shop: "Boutique C" });
    const other = offered();
    await open("/bons-plans");
    expect(screen.getByTestId(`my-plan-${here.id}`)).toBeTruthy();
    expect(screen.getByTestId(`my-plan-${away.id}`)).toBeTruthy();
    expect(screen.queryByTestId(`plan-${here.id}`)).toBeNull();
    expect(screen.getByTestId(`plan-${other.id}`)).toBeTruthy();
    // One notice over them all, not one for each list.
    expect(screen.getAllByTestId("simulated")).toHaveLength(1);
  });

  test("the only plan of their zones is theirs: nobody is told that there's none", async () => {
    joined();
    await open("/bons-plans");
    expect(screen.queryByText(tb("plans.noOffers"))).toBeNull();
  });

  test("the only one there is theirs, elsewhere: « Simulation » is said of it (T44)", async () => {
    joined({ zone: pissy, shop: "Boutique C" });
    await open("/bons-plans");
    expect(screen.getAllByTestId("simulated")).toHaveLength(1);
    expect(screen.queryByText(tb("plans.noOffers"))).toBeNull();
  });

  test("until the partner has confirmed, « Paiement en vérification », never « Tu participes » (T34)", async () => {
    joined({}, "to_verify");
    await open("/accueil");
    // Accueil's payment says it, once, with « Simulation » once.
    expect(screen.getByTestId("home-payment")).toBeTruthy();
    expect(screen.getAllByText(tb("payments.states.checking"))).toHaveLength(1);
    expect(screen.queryByTestId("home-plans")).toBeNull();
    await act(() => {
      router.navigate("/bons-plans");
    });
    await settle();
    expect(screen.getByTestId("my-plan-pl_1")).toHaveTextContent(words(tb("payments.states.checking")));
    expect(screen.queryByText(/Tu participes/u)).toBeNull();
  });

  test("one confirmed and another being checked: Accueil says « Simulation » once", async () => {
    joined({}, "to_verify");
    const last = joined();
    await open("/accueil");
    expect(screen.getByTestId(`my-plan-${last.id}`)).toBeTruthy();
    expect(screen.getAllByTestId("simulated")).toHaveLength(1);
  });

  test("they can't be read again: their age is said, on Accueil and in « Bons plans » (T52)", async () => {
    joined();
    await open("/accueil");
    expect(screen.queryByTestId("home-plans-read-at")).toBeNull();
    reply("GET /v1/me/participations", ...Array.from({ length: 40 }, () => lost));
    await pass(70_000);
    expect(screen.getByTestId("home-plans-read-at")).toHaveTextContent(/^Dernière actualisation/u);
    await act(() => {
      router.navigate("/bons-plans");
    });
    await settle();
    expect(screen.getAllByText(/^Dernière actualisation/u)).toHaveLength(1);
  });

  test("neither can be read again: one panel says it, and « Réessayer » reads both", async () => {
    joined();
    offered();
    await open("/bons-plans");
    down = true;
    reply("GET /v1/me/participations", ...Array.from({ length: 40 }, () => whileDown));
    reply("GET /v1/campaigns", ...Array.from({ length: 40 }, () => whileDown));
    await pass(61_000);
    expect(screen.getAllByTestId("day-stale")).toHaveLength(1);
    down = false;
    const before = sent("GET", "/v1/me/participations").length;
    await press("day-stale-retry");
    expect(sent("GET", "/v1/me/participations").length).toBeGreaterThan(before);
    expect(screen.queryByTestId("day-stale")).toBeNull();
  });

  test("theirs were never read: it's said, the zones' plans still shown, and « Réessayer » reads them", async () => {
    const fan = joined();
    reply("GET /v1/me/participations", ...Array.from({ length: 3 }, () => lost));
    await open("/bons-plans");
    await settle(10_000);
    expect(screen.getByText(tb("plans.mineFailed"))).toBeTruthy();
    expect(screen.getByTestId(`plan-${fan.id}`)).toBeTruthy();
    await press("day-retry");
    expect(screen.queryByText(tb("plans.mineFailed"))).toBeNull();
    expect(screen.getByTestId(`my-plan-${fan.id}`)).toBeTruthy();
  });

  test("theirs aren't read yet, none in their zones: nobody is told that there's none", async () => {
    joined({ zone: pissy });
    const slow = held();
    reply("GET /v1/me/participations", slow.reply);
    await open("/bons-plans");
    expect(screen.queryByText(tb("plans.noOffers"))).toBeNull();
    expect(screen.getByTestId("day-loading")).toBeTruthy();
    await slow.release();
    await settle();
    expect(screen.queryByTestId("day-loading")).toBeNull();
  });

  test("theirs can't be read, none in their zones: that's all that's said", async () => {
    joined({ zone: pissy });
    reply("GET /v1/me/participations", ...Array.from({ length: 3 }, () => lost));
    await open("/bons-plans");
    await settle(10_000);
    expect(screen.getByText(tb("plans.mineFailed"))).toBeTruthy();
    expect(screen.queryByText(tb("plans.noOffers"))).toBeNull();
  });

  test("neither was ever read: said once, and « Réessayer » reads both", async () => {
    const fan = joined();
    reply("GET /v1/me/participations", ...Array.from({ length: 3 }, () => lost));
    reply("GET /v1/campaigns", ...Array.from({ length: 3 }, () => lost));
    await open("/bons-plans");
    await settle(10_000);
    expect(screen.getAllByTestId("day-offline")).toHaveLength(1);
    await press("day-retry");
    expect(screen.getByTestId(`my-plan-${fan.id}`)).toBeTruthy();
    expect(screen.queryByTestId("day-offline")).toBeNull();
  });

  test("two shops with a plan for the same product: each line says its shop", async () => {
    const fan = joined();
    const other = joined({ shop: "Boutique B" });
    await open("/bons-plans");
    const line = (plan: FakePlan) => plain(screen.getByTestId(`my-plan-${plan.id}`).props.accessibilityLabel);
    expect(line(fan)).toContain("Boutique A · Gounghin");
    expect(line(other)).toContain("Boutique B · Gounghin");
    expect(screen.getByText(/^Boutique A · Gounghin/u)).toBeTruthy();
    expect(screen.getByText(/^Boutique B · Gounghin/u)).toBeTruthy();
  });

  test("the list was never read: the page says why once, and theirs say their age", async () => {
    joined();
    down = true;
    reply("GET /v1/campaigns", ...Array.from({ length: 40 }, () => whileDown));
    await open("/bons-plans");
    reply("GET /v1/me/participations", ...Array.from({ length: 40 }, () => whileDown));
    await pass(61_000);
    expect(screen.queryByTestId("day-stale")).toBeNull();
    expect(screen.getAllByTestId("day-read-at")).toHaveLength(1);
    down = false;
  });

  test("past its end, it says so by itself, then what the server says (T1)", async () => {
    const fan = joined({ closesAt: new Date(Date.parse(world.priceTime) + 15_000).toISOString() });
    await open("/accueil");
    const slow = held();
    reply("GET /v1/me/participations", slow.reply);
    await pass(16_000);
    expect(screen.getByTestId(`my-plan-${fan.id}`)).toHaveTextContent(words(tb("plan.ended")));
    await slow.release();
    await settle();
    expect(screen.getByTestId(`my-plan-${fan.id}`)).toHaveTextContent(words(tb("plan.verifying.title")));
  });

  test("the phone's copy has where they stand, and no payment, sum or place's id (T14)", async () => {
    joined();
    await open("/accueil");
    await settle(3_000);
    const copy = phoneCopy("tag-ben");
    expect(copy).toContain('"my-plans"');
    for (const hidden of ["par_pl_1", "pay_pl_1", "P7QM-4TXD", '"paid":3000', '"back":3000'])
      expect(copy).not.toContain(hidden);
  });

  test("so has the copy of the plan's page: nothing to leave with, nor what would come back (T14)", async () => {
    const fan = joined();
    await open(page(fan));
    await settle(3_000);
    const copy = phoneCopy("tag-ben");
    expect(copy).toContain('"id":null,"quantity":null,"state":"confirmed"');
    expect(copy).toContain('"canLeave":false');
    for (const hidden of ["par_pl_1", "pay_pl_1", "P7QM-4TXD", '"paid":3000', '"back":3000'])
      expect(copy).not.toContain(hidden);
    fan.place = {
      state: "ended",
      ended: "buyer_cancelled",
      payment: "pay_pl_1",
      refund: { state: "due", amount: 3_000 },
    };
    await pass(31_000);
    await settle(3_000);
    expect(screen.getByText(tb("plan.over.refund.due.line"))).toBeTruthy();
    expect(phoneCopy("tag-ben")).not.toContain('"amount":3000,"state":"due"');
    expect(phoneCopy("tag-ben")).not.toContain('"state":"due"');
  });
});
