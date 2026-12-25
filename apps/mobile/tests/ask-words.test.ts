// « Demander le prix » in a buyer's words (src/daily/askWords.ts; Stage 3, slice 5): what asking would do in
// the zones shown, and where a request stands at the server's time (T2, A07).
import type { Asked, AskedDetail, AskedSummary, PrivateAnswer } from "../src/api/inquiries.ts";
import type { DayPrice } from "../src/api/daily.ts";
import type { BuyerEntry } from "../src/api/requests.ts";
import { askedNews, askedRowOf, askedViewOf, askWordsOf, isOpen, zonesToAsk } from "../src/daily/askWords.ts";

const NOW = Date.parse("2026-12-03T10:35:00.000Z");
const MINUTE = 60_000;
const at = (ms: number) => new Date(ms).toISOString();
const plain = (text: string | null | undefined) => (text ?? "").replace(/\s+/gu, " ");

const RIZ: BuyerEntry = {
  id: "var_riz",
  kind: "variant",
  title: "Riz parfumé · sac de 25 kg",
  attributes: [],
  required: [],
};
const gounghin = { id: "zon_1", name: "Gounghin" };
const pissy = { id: "zon_2", name: "Pissy" };
const asked = (more: Partial<Asked> = {}): Asked => ({
  id: "inq_1",
  entry: RIZ,
  state: "open",
  expiresAt: "2026-12-04T10:00:00.000Z",
  answered: false,
  zones: [gounghin],
  shops: 0,
  shopsUntil: null,
  ...more,
});
const row = (more: Partial<AskedSummary> = {}) =>
  askedRowOf({ ...asked(), answers: 0, answersUntil: null, ...more }, NOW);
const answer = (shop: string, amount: number, expiresAt = "2026-12-04T10:30:00.000Z"): PrivateAnswer => ({
  id: `ans_${shop}`,
  version: 1,
  shop: { publicId: shop.toLowerCase(), name: shop, zone: "Gounghin" },
  amount,
  answeredAt: at(Date.parse(expiresAt) - 24 * 60 * MINUTE),
  expiresAt,
  reservable: false,
});
const lowest: DayPrice = {
  id: "qte_1",
  version: 1,
  shop: { publicId: "sto_1", name: "Boutique A", zoneId: "zon_pissy", zone: "Pissy" },
  amount: 14_200,
  confirmedAt: "2026-12-03T10:32:00.000Z",
  expiresAt: "2026-12-04T10:32:00.000Z",
  reservable: false,
};
const view = (more: Partial<AskedDetail> = {}, now = NOW) =>
  askedViewOf({ ...asked(), answers: [], lowest: null, serverTime: at(now), ...more }, now);
const expired = { state: "expired" as const, expiresAt: "2026-12-03T10:00:00.000Z" };

test("a request is open to its last instant, and not at it (T2)", () => {
  const until = Date.parse("2026-12-04T10:00:00.000Z");
  expect(isOpen(asked(), until - 1)).toBe(true);
  expect(isOpen(asked(), until)).toBe(false);
  expect(isOpen(asked({ state: "expired" }), NOW)).toBe(false);
  expect(isOpen(asked({ state: "not_followed" }), NOW)).toBe(false);
});

test("only the zones an open request doesn't have are left to ask; all of them once it's over (D7)", () => {
  expect(zonesToAsk([gounghin, pissy], null, NOW)).toEqual([gounghin, pissy]);
  expect(zonesToAsk([gounghin, pissy], asked(), NOW)).toEqual([pissy]);
  expect(zonesToAsk([gounghin], asked(), NOW)).toEqual([]);
  expect(zonesToAsk([gounghin, pissy], asked(expired), NOW)).toEqual([gounghin, pissy]);
});

test("the button's words: how many shops will read it, without a number when it isn't known, and none when nobody would", () => {
  const says = (shops: number | null, of: Asked | null = null) => {
    const { button, nobody, sent } = askWordsOf([gounghin, pissy], of, shops, NOW);
    return { label: button?.label, line: button?.line, nobody, sent: plain(sent?.text) };
  };
  const kept = "sans ton nom ni ton numéro.";
  expect(says(4)).toEqual({
    label: "Demander le prix",
    line: `4 boutiques recevront ta demande, ${kept}`,
    nobody: null,
    sent: "",
  });
  expect(says(1).line).toBe(`1 boutique recevra ta demande, ${kept}`);
  expect(says(null).line).toBe(`Les boutiques qui vendent ce produit recevront ta demande, ${kept}`);
  expect(says(0)).toEqual({
    label: undefined,
    line: undefined,
    nobody: "Aucune boutique de ces zones ne vend ce produit sur Mon Bro pour le moment.",
    sent: "",
  });
  const open = asked();
  expect(says(2, open)).toEqual({
    label: "Demander aussi à Pissy",
    line: `2 boutiques recevront ta demande, ${kept}`,
    nobody: null,
    sent: "Elles peuvent répondre jusqu’au 4 décembre à 10 h.",
  });
  expect(says(0, open).nobody).toBe("Aucune boutique ne vend ce produit sur Mon Bro à Pissy pour le moment.");
  // Still being counted: the button waits, and no number is said.
  expect(askWordsOf([gounghin], null, undefined, NOW)).toMatchObject({
    button: { label: "Demander le prix", line: null },
    nobody: null,
  });
  // Several zones left, each with its « à ».
  const ouaga2000 = { id: "zon_3", name: "Ouaga 2000" };
  expect(askWordsOf([gounghin, pissy, ouaga2000], open, 2, NOW).button?.label).toBe(
    "Demander aussi à Pissy et à Ouaga 2000",
  );
  // Every zone shown already asked: nothing more to press, and nothing said of shops.
  expect(askWordsOf([gounghin], open, 0, NOW)).toMatchObject({ button: null, nobody: null, zones: [] });
});

test("a private answer names its shop, when it was given, until when it holds and for whom; spoken in full (F06, FQ110)", () => {
  const [one, other] = view({
    answered: true,
    answers: [answer("Maison Awa", 13_800), answer("Alimentation Wend", 14_000)],
  }).answers;
  // « d’ » before a vowel.
  expect(other?.title).toBe("Réponse privée d’Alimentation Wend");
  expect(one).toMatchObject({ title: "Réponse privée de Maison Awa", zone: "Gounghin", publicId: "maison awa" });
  expect(plain(one?.amount)).toBe("13 800 F CFA");
  expect(plain(one?.says)).toBe("Répondu aujourd’hui à 10:30. Ce prix est pour toi, jusqu’au 4 décembre à 10:30.");
  expect(plain(one?.spoken)).toMatch(
    /^Réponse privée de Maison Awa\. Gounghin\. 13 ?800 francs CFA\. Répondu .*3 décembre 2026/u,
  );
});

test("an answer holds to its last instant; past it the page has none, and what ended is read again (T2)", () => {
  const until = Date.parse("2026-12-04T10:30:00.000Z");
  const with1 = { ...expired, answered: true, answers: [answer("Awa", 13_800)] };
  expect(view(with1, until - 1)).toMatchObject({ stands: null, over: 0 });
  const after = view(with1, until);
  expect(after.answers).toEqual([]);
  expect(after).toMatchObject({ stands: "over", over: 1 });
});

test("without an answer: waiting, none in time, over, no longer followed; a public price alone needs none of them", () => {
  expect(view().stands).toBe("waiting");
  expect(plain(view().until?.text)).toBe("Elles peuvent répondre jusqu’au 4 décembre à 10 h.");
  expect(view(expired).stands).toBe("none");
  // Open when it was read: whether a shop answered in its last minutes needs a new read (T2).
  expect(view({}, Date.parse("2026-12-04T10:00:00.000Z"))).toMatchObject({ stands: "unknown", over: 1 });
  expect(view({ ...expired, answered: true }).stands).toBe("over");
  expect(view({ state: "not_followed" }).stands).toBe("notFollowed");
  expect(view({ ...expired, lowest, shops: 1 })).toMatchObject({ stands: null, until: null });
  // A public price past its hour leaves too.
  expect(view({ ...expired, lowest, shops: 1 }, Date.parse(lowest.expiresAt))).toMatchObject({
    stands: "none",
    retail: null,
  });
});

test("a line of Mes prix demandés says the most useful thing first, and asks again only once nothing is left to open", () => {
  const says = (more: Partial<AskedSummary>) => {
    const { line, again } = row(more);
    return [plain(line), again];
  };
  expect(says({})).toEqual(["En attente jusqu’au 4 décembre à 10 h", false]);
  expect(says({ answered: true, answers: 1, shops: 2 })).toEqual(["1 réponse privée", false]);
  expect(says({ answered: true, answers: 3 })).toEqual(["3 réponses privées", false]);
  expect(says({ shops: 1 })).toEqual(["Prix en boutique · 1 boutique", false]);
  expect(says({ ...expired, shops: 2 })).toEqual(["Prix en boutique · 2 boutiques", false]);
  expect(says(expired)).toEqual(["Sans réponse", true]);
  expect(says({ ...expired, answered: true })).toEqual(["La réponse n’est plus valable.", true]);
  expect(says({ state: "not_followed" })).toEqual(["Le Prix du Jour ne suit plus ce produit.", false]);
  // Open when it was read, and its time ran out since: only a new read tells whether a shop answered.
  expect(says({ expiresAt: at(NOW) })).toEqual(["", false]);
  // So does a count whose first answer, or first price, ended.
  expect(says({ answered: true, answers: 2, answersUntil: at(NOW) })).toEqual(["", false]);
  expect(says({ ...expired, answered: true, answers: 1, answersUntil: at(NOW) })).toEqual(["", false]);
  expect(says({ answered: true, answers: 2, answersUntil: at(NOW + 1) })).toEqual(["2 réponses privées", false]);
  expect(says({ ...expired, shops: 2, shopsUntil: at(NOW) })).toEqual(["", false]);
  expect(row({ expiresAt: at(NOW) }).spoken).toBe("Riz parfumé · sac de 25 kg");
});

test("what changes in front of the buyer is said: the answers that hold, the last one's end, or that nobody answered (T51)", () => {
  const two = { answered: true, answers: [answer("Awa", 13_800, "2026-12-03T10:40:00.000Z"), answer("Wend", 14_000)] };
  expect(askedNews(view(two))).toBe("2 réponses privées");
  // One ended, the other holds: never « plus valable ».
  expect(askedNews(view(two, Date.parse("2026-12-03T10:40:00.000Z")))).toBe("1 réponse privée");
  expect(askedNews(view({ ...expired, answered: true }))).toBe("La réponse n’est plus valable.");
  expect(askedNews(view(expired))).toBe("Aucune boutique n’a répondu à temps.");
  expect(askedNews(view())).toBeUndefined();
});
