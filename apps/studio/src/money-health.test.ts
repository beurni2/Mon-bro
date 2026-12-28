// What waits at the partner (src/money-health.ts; spec §33): the counts and the oldest of each picked from the
// contract's own example, nothing else (T9); an answer Studio can't read whole refused, never read as nothing waiting;
// and each page's own words, for one and for several, with the way to the oldest.
import { describe, expect, it } from "vitest";

import { contractExample } from "./contract-examples.ts";
import { pickMoneyHealth, waitingLines, waitsSimulated, type MoneyPage } from "./money-health.ts";

const some = (more: object = {}) => ({ ...structuredClone(contractExample("getStudioMoneyHealth", "some")), ...more });
const PAGES: readonly MoneyPage[] = ["payments", "refunds", "payouts"];
const words = (raw: object, page: MoneyPage) => {
  const health = pickMoneyHealth(raw);
  if (health === null) throw new Error("the answer reads");
  return waitingLines(health, page);
};
const plain = (raw: object, page: MoneyPage) =>
  words(raw, page).map((line) => [line.words.replace(/\s/gu, " "), line.link?.href ?? null, line.link?.label ?? null]);
const payout = { id: "pyo_a_1208", reference: "P4QT-8MNA", since: "2026-12-07T09:00:00Z" };

describe("what waits at the partner", () => {
  it("keeps the counts, the oldest of each and since when, and nothing else (T9)", () => {
    expect(pickMoneyHealth(some({ total_xof: 5_000, buyer: "Debby" }))).toEqual({
      payments: { n: 2, oldest: { id: "pay_unasked", since: "2026-12-05T06:00:00Z" } },
      messages: null,
      unread: { n: 1, last: "2026-12-06T16:20:00Z" },
      refunds: { n: 2, oldest: { id: "ref_ben_kit", since: "2026-12-05T07:00:00Z" } },
      payouts: null,
      held: 3,
      simulated: true,
      serverTime: "2026-12-08T10:00:00Z",
    });
  });

  it("says nothing when nothing waits", () => {
    for (const page of PAGES) expect(words(contractExample("getStudioMoneyHealth", "quiet"), page)).toEqual([]);
  });

  it.each([
    ["a count without its oldest", { oldest_unresolved_payment: undefined }],
    ["messages without the first one's time", { waiting_messages: 2 }],
    ["messages nobody understood without the last one's time", { last_unread_message_at: undefined }],
    ["payouts to check without the oldest", { payouts_to_check: 1 }],
    ["a count below 0", { held_sales: -1 }],
    ["a count that isn't whole", { open_refunds: 1.5 }],
    ["whose money it is, not said", { simulated: undefined }],
    ["a count that isn't there", { unresolved_payments: undefined }],
    ["an oldest without its time", { oldest_open_refund: { id: "ref_ben_kit", reference: "V3PC-7HYD" } }],
  ])("refuses %s, rather than say that nothing waits", (_, more) => {
    expect(pickMoneyHealth(some(more))).toBeNull();
  });

  it("reads an answer that says nothing yet of the messages nobody understood", () => {
    const health = pickMoneyHealth(some({ unread_messages: undefined, last_unread_message_at: undefined }));
    expect(health).toMatchObject({ unread: null, held: 3 });
  });

  it("is said on the page where someone acts on it, with the way to the oldest", () => {
    const raw = some({
      waiting_messages: 4,
      oldest_waiting_message_at: "2026-12-08T09:40:00Z",
      unread_messages: 2,
      unanswered_payouts: 2,
      payouts_to_check: 1,
      oldest_unsettled_payout: payout,
    });
    expect(plain(raw, "payments")).toEqual([
      [
        "2 paiements n’ont pas encore de résultat définitif, le plus ancien depuis le 5 décembre à 6 h.",
        "/finances/paiements/pay_unasked",
        "Voir le plus ancien",
      ],
      ["4 messages du partenaire ne sont pas encore traités, le premier depuis le 8 décembre à 09:40.", null, null],
      [
        "Depuis 30 jours, 2 messages du partenaire n’ont pas été compris, le dernier le 6 décembre à 16:20. Demander au partenaire ce qu’ils disaient.",
        null,
        null,
      ],
    ]);
    expect(plain(raw, "refunds")).toEqual([
      [
        "2 remboursements ne sont pas encore terminés, sans compter ceux qui attendent l’argent d’une boutique. Le plus ancien est à rendre depuis le 5 décembre à 7 h.",
        "/finances/remboursements/ref_ben_kit",
        "Voir le plus ancien",
      ],
    ]);
    // Those the partner hasn't answered and those to check wait alike: three here.
    expect(plain(raw, "payouts")).toEqual([
      [
        "3 versements envoyés n’ont pas encore de résultat définitif, le plus ancien depuis le 7 décembre à 9 h.",
        "/finances/versements/pyo_a_1208",
        "Voir le plus ancien",
      ],
      ["L’argent de 3 achats est bloqué.", null, null],
    ]);
  });

  it("says that the money is simulated where it says that something waits, and only there (T44)", () => {
    const here = (more: object) => PAGES.map((page) => waitsSimulated(pickMoneyHealth(some(more)), page));
    expect(here({})).toEqual([true, true, true]);
    expect(here({ open_refunds: 0, held_sales: 0 })).toEqual([true, false, false]);
    expect(here({ simulated: false })).toEqual([false, false, false]);
    expect(waitsSimulated(null, "payments")).toBe(false);
  });

  it("speaks of one as one", () => {
    const raw = some({
      unresolved_payments: 1,
      waiting_messages: 1,
      oldest_waiting_message_at: "2026-12-08T09:40:00Z",
      open_refunds: 1,
      payouts_to_check: 1,
      oldest_unsettled_payout: payout,
      held_sales: 1,
    });
    const said = PAGES.flatMap((page) => plain(raw, page));
    expect(said.map(([one]) => one)).toEqual([
      "1 paiement n’a pas encore de résultat définitif, depuis le 5 décembre à 6 h.",
      "1 message du partenaire n’est pas encore traité, depuis le 8 décembre à 09:40.",
      "1 message du partenaire n’a pas été compris, le 6 décembre à 16:20. Demander au partenaire ce qu’il disait.",
      "1 remboursement n’est pas encore terminé, sans compter ceux qui attendent l’argent d’une boutique. Il est à rendre depuis le 5 décembre à 7 h.",
      "1 versement envoyé n’a pas encore de résultat définitif, depuis le 7 décembre à 9 h.",
      "L’argent d’un achat est bloqué.",
    ]);
    expect(said.map(([, , label]) => label)).toEqual([
      "Voir ce paiement",
      null,
      null,
      "Voir ce remboursement",
      "Voir ce versement",
      null,
    ]);
  });
});
