// M09's words (Stage 3, slice 6; docs/plans/stage-3-answer-price.md): who waits, whose answer holds and whose
// turn it is, by the server's time alone (T1, T2); a buyer is a place and an hour, never anything else (T8).
import { labAsked } from "../fixtures/lab.ts";
import type { AskedPack, GivenAnswer } from "../src/api/branch-inquiries.ts";
import {
  answeredOf,
  askedRowsOf,
  askerLineOf,
  endsOf,
  heldBy,
  minesOf,
  placeOf,
  retailOf,
  sentLineOf,
  waitingOf,
} from "../src/pro/askedWords.ts";

const plain = (text: string | null | undefined) => (text ?? "").replace(/\s+/gu, " ");
const now = Date.parse(labAsked.now);
const sentAt = Date.parse(labAsked.sentAt);
const [first, second] = labAsked.two.askers;
if (!first || !second) throw new Error("two buyers");
const ids = (askers: readonly { id: string }[]) => askers.map((one) => one.id);

test("one row a pack however many ask (A07): how many wait, and until when the first of them does", () => {
  const [row, ...more] = askedRowsOf([labAsked.two], now);
  expect(more).toEqual([]);
  expect(plain(row?.line)).toBe("2 clients demandent votre prix");
  expect(plain(row?.until)).toBe("Répondre avant le 4 décembre à 10 h");
  expect(plain(row?.spoken)).toBe(
    "Riz parfumé · Marque du Marché · sac de 25 kg. 2 clients demandent votre prix. Répondre avant le vendredi 4 décembre 2026 à 10 h",
  );
  expect(plain(askedRowsOf([labAsked.one], now)[0]?.line)).toBe("1 client demande votre prix");
});

test("a row past its first fifty buyers counts the others who wait, and no one answered", () => {
  const askers = Array.from({ length: 50 }, (_, index) => ({ ...first, id: `inq_${String(index)}` }));
  const many: AskedPack = { ...labAsked.two, askers, count: 57, moreWaiting: 4 };
  expect(plain(askedRowsOf([many], now)[0]?.line)).toBe("54 clients demandent votre prix");
  expect(placeOf(many, "inq_0", now)).toEqual({ number: 1, count: 57 });
});

test("once each is answered, the row says so; once nobody waits and no answer holds, it's gone (T2)", () => {
  const both = labAsked.answered;
  const [row] = askedRowsOf([both], sentAt);
  expect(row).toMatchObject({ line: "2 réponses envoyées", until: null });
  expect(askedRowsOf([labAsked.oil], sentAt)[0]?.line).toBe("Réponse envoyée");
  // The last instant of the first answer, then of the second.
  expect(askedRowsOf([both], Date.parse("2026-12-04T10:30:00.000Z"))[0]?.line).toBe("Réponse envoyée");
  expect(askedRowsOf([both], Date.parse("2026-12-04T10:33:00.000Z"))).toEqual([]);
});

test("two packs of one title are told apart by what their card says (T4)", () => {
  const twin = {
    ...labAsked.two,
    variant: {
      ...labAsked.two.variant,
      id: "var_twin",
      attributes: [{ type: "choice" as const, label: "Qualité", display: "Long grain", on_card: true }],
    },
  };
  const rows = askedRowsOf([labAsked.two, twin, labAsked.oil], now);
  expect(rows.map((one) => one.detail)).toEqual([null, "Long grain", null]);
});

test("the first who asked is the first answered, and keeps their place once they are", () => {
  // The server's order puts those answered last: the place is by the hour they asked.
  expect(ids(waitingOf(labAsked.two, now))).toEqual([first.id, second.id]);
  expect(plain(askerLineOf(labAsked.two, first, now).text)).toBe("Client 1 sur 2 · demandé aujourd’hui à 10 h");
  expect(plain(askerLineOf(labAsked.two, first, now).spoken)).toBe(
    "Client 1 sur 2, demandé le jeudi 3 décembre 2026 à 10 h",
  );
  expect(ids(waitingOf(labAsked.sent, sentAt))).toEqual([second.id]);
  expect(ids(answeredOf(labAsked.sent, sentAt))).toEqual([first.id]);
  expect(plain(askerLineOf(labAsked.sent, second, sentAt).text)).toBe("Client 2 sur 2 · demandé aujourd’hui à 10:12");
  expect(plain(askerLineOf(labAsked.one, first, now).text)).toBe("Demandé aujourd’hui à 10 h");
  // The next day, by its date.
  expect(plain(askerLineOf(labAsked.one, first, Date.parse("2026-12-04T09:00:00.000Z")).text)).toBe(
    "Demandé le 3 décembre à 10 h",
  );
});

test("a buyer stops waiting at their last instant, and an answer holds until its own (T2)", () => {
  const last = Date.parse("2026-12-04T10:00:00.000Z");
  expect(ids(waitingOf(labAsked.two, last - 1))).toEqual([first.id, second.id]);
  expect(ids(waitingOf(labAsked.two, last))).toEqual([second.id]);
  expect(placeOf(labAsked.two, second.id, last)).toEqual({ number: 1, count: 1 });
  const [answered] = answeredOf(labAsked.sent, last);
  expect(answered && heldBy(answered, last)?.amount).toBe(13_800);
  expect(answered && heldBy(answered, Date.parse("2026-12-04T10:30:00.000Z"))).toBeNull();
  // One taken back waits again.
  const back = { ...first, answer: { ...firstGiven(), version: 2, held: false } };
  expect(ids(waitingOf({ ...labAsked.one, askers: [back] }, now))).toEqual([first.id]);
  // Each end moves the page on.
  expect(endsOf([labAsked.sent])).toEqual([
    second.expiresAt,
    first.expiresAt,
    "2026-12-04T10:30:00.000Z",
    "2026-12-03T09:05:00.000Z",
  ]);
});
function firstGiven(): GivenAnswer {
  const pack: AskedPack = labAsked.sent;
  const given = pack.askers.find((one) => one.id === first?.id)?.answer;
  if (!given) throw new Error("the first is answered");
  return given;
}

test("what was sent is said with its amount, and the other answers with their client's place", () => {
  expect(plain(sentLineOf(firstGiven()).text)).toBe("Réponse envoyée à ce client · 13 800 F CFA");
  expect(plain(sentLineOf(firstGiven()).spoken)).toBe("Réponse envoyée à ce client · 13800 francs CFA");
  const mine = minesOf(labAsked.answered, second.id, sentAt);
  expect(mine).toHaveLength(1);
  expect(mine[0]?.title).toBe("Client 1");
  expect(plain(mine[0]?.line)).toBe("13 800 F CFA · visible jusqu’à demain à 10:30");
  expect(plain(mine[0]?.takeBack)).toBe("Retirer la réponse au client 1, 13800 francs CFA");
  expect(minesOf(labAsked.answered, null, sentAt)).toHaveLength(2);
  expect(minesOf(labAsked.two, null, now)).toEqual([]);
});

test("publishing for everyone is offered only while it would show buyers a price they don't see; one hidden says why", () => {
  const { variant, version, last } = labAsked.two.price;
  const shown = { variant, version, last: { ...last, expiresAt: "2026-12-04T10:35:00.000Z" } };
  expect(retailOf(labAsked.two.price, now)).toBe("publish");
  expect(retailOf(labAsked.oil.price, now)).toBe("publish");
  const hidden = (reason: "product_unavailable" | "no_free_unit") => {
    const line = retailOf({ ...shown, reason }, now);
    return typeof line === "object" && plain(line?.shown.text);
  };
  expect(hidden("product_unavailable")).toBe(
    "Prix en boutique : 14 500 F CFA. Les acheteurs ne le voient pas : stock épuisé.",
  );
  expect(hidden("no_free_unit")).toBe(
    "Prix en boutique : 14 500 F CFA. Les acheteurs ne le voient pas : aucune unité libre dans votre stock.",
  );
  // With no price that would hold, there's nothing to say of it here, and nothing to publish.
  expect(retailOf({ ...labAsked.two.price, reason: "product_unavailable" }, now)).toBeNull();
  expect(retailOf({ variant, version, reason: "product_unavailable" }, now)).toBeNull();
  const seen = retailOf(shown, now);
  expect(typeof seen === "object" && plain(seen?.shown.text)).toBe(
    "Prix en boutique : 14 500 F CFA, visible jusqu’à demain à 10:35.",
  );
  // Past its last instant, whatever was read.
  expect(retailOf(shown, Date.parse("2026-12-04T10:35:00.000Z"))).toBe("publish");
});
