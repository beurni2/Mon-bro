// The terms of a Plan d'offre in a shop's own words (M13; ai §10.1; spec §10; T1, T31, T67;
// docs/plans/stage-6-guided-terms.md sections 1 and 2): « 30 pièces, 15 000 au début, 12 000 à partir de 10 acheteurs,
// acompte 3 000, ça finit vendredi à 18 h ». A model says which words are about what; every number, price and day is
// read here, from those words and the ones beside them. A price's words must all be understood, since one of them
// changes what it is (« moins 2 000 », « le sac de 25 kg », « au lieu de 20 000 »). What isn't said is absent; what's
// said in two ways, or in a way that names no one value, is left out and named, so the shop writes it itself. Nothing is
// corrected: a value no plan may have is given as it was said, and the page's own check says so under its field
// (../campaign-terms.ts).

import { REMOVED } from "@monbro/domain/text";
import { inPlainFigures, numbersHeard } from "./amounts.ts";
import { collectedIn, daysIn, endsFrom, saysDay, timeIn } from "./days.ts";
import { ABOUT, factsIn, NEGATIONS, spanOf, writtenAt, type Fact } from "./facts.ts";
import type { Checked } from "./validate.ts";

/** What a fact may be about in this mode (./facts.ts). */
const ABOUT_TERMS = ABOUT.merchant_offering_plan_creation;
type About = (typeof ABOUT_TERMS)[number];
const isAbout = (what: string): what is About => (ABOUT_TERMS as readonly string[]).includes(what);

/** The page's fields a sentence can give, in the page's order (the contract's CampaignTermsHeard). */
export const HEARD = [
  "places",
  "minimum",
  "warranty_months",
  "tiers",
  "upfront",
  "deposit_xof",
  "closes_on",
  "closes_time",
  "pickup_from",
  "pickup_until",
] as const;
export type HeardField = (typeof HEARD)[number];

export interface HeardTerms {
  readonly places?: number;
  readonly minimum?: number;
  readonly warranty_months?: number;
  /** From the fewest buyers to the most. */
  readonly tiers?: readonly { readonly from: number; readonly unit_xof: number }[];
  readonly upfront?: "deposit" | "full";
  readonly deposit_xof?: number;
  /** « 2026-12-04 », in branch time. */
  readonly closes_on?: string;
  /** « 18:00 ». */
  readonly closes_time?: string;
  readonly pickup_from?: string;
  readonly pickup_until?: string;
}

export interface Reading {
  readonly heard: HeardTerms;
  /** The fields the words are about without saying one value of. */
  readonly unsure: readonly HeardField[];
}

/** The most a page's field takes, whatever a plan may be (the contract's CampaignTerms). */
const MOST = { count: 100_000, months: 1_000, xof: 1_000_000_000, tiers: 10 } as const;

/** One value, or none when the words give two, or give one that isn't a value. */
type Said<T> = { readonly value: T } | "unsure" | undefined;

/** What a model said of the words: what each place of them is about, and the number it gave, if any. */
export interface TermsSaid {
  readonly facts: readonly { readonly what: string; readonly value: number | null; readonly at: readonly number[] }[];
}

/**
 * A fact, and its stretch of the shop's words: the ones it quotes and, on each side, those no fact quotes up to a sign.
 * A model may cut a quote short, so a value is read in the whole stretch, and is none unless all of it allows it.
 */
interface Quote {
  readonly value: number | null;
  readonly stretch: string;
  /** The stretch, to read (`spoken`). */
  readonly said: string;
  /** Its whole numbers, in their order. */
  readonly numbers: readonly number[];
  /** Whether a price's quote says some of its words too. */
  readonly isPriced: boolean;
}

/** « 25 kg », « 43 pouces »: what one piece weighs or measures, which counts nothing. */
const MEASURE =
  /\b(?:de )?\d+(?:[.,]\d+)? (?:kg|kilos?|g|grammes?|litres?|cl|ml|pouces?|go|w|watts?|cm|mm|hz|mah)(?!\p{L})/gu;

/**
 * `words` in lower case, without accents, measures left out, each whole number as its digits alone, « -2 000 » as
 * « moins 2000 », « 10e » as « 10 », and « % » the one sign left.
 */
const spoken = (words: string): string =>
  inPlainFigures(words.replaceAll(/(?<![\p{L}\p{N}] ?)[-–−](?=\d)/gu, " moins "))
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll(/(?<=\d)(?=\p{L})/gu, " ")
    .replaceAll("%", " % ")
    // « 1,5 » stays one number, which is no whole one.
    .replaceAll(/(?<!\d)[.,]|[.,](?!\d)|[^\p{L}\p{N}%.,]/gu, " ")
    .replaceAll(/ +/gu, " ")
    // As they're often typed.
    .replaceAll(/\bo (?=debut|depart)/gu, "au ")
    .replaceAll(/\b(?:accomptes?|acconte)\b/gu, "acompte")
    .replaceAll(/\bavans\b/gu, "avance")
    .replaceAll(/\bpersone(s?)\b/gu, "personne$1")
    .replaceAll(/\bgarenti/gu, "garanti")
    .replaceAll(/\b(?:(d|a)u )?(\d+) (?:e|eme|ieme)\b/gu, (_all, small: string | undefined, number: string) =>
      small === undefined ? number : `${small === "d" ? "de" : "a"} ${number}`,
    )
    .replaceAll(MEASURE, " ")
    .replaceAll(/ +/gu, " ")
    .trim();

const isNumber = (word: string): boolean => /^\d+$/u.test(word);
const numbersOf = (said: string): number[] => said.split(" ").filter(isNumber).map(Number);
const isRefused = (said: string): boolean => said.split(" ").some((word) => NEGATIONS.has(word));
const same = (one: unknown, other: unknown): boolean => JSON.stringify(one) === JSON.stringify(other);

/** What several quotes about one field say: one value, when they all say it. */
function agreed<T>(each: readonly Said<T>[]): Said<T> {
  const said = each.filter((one) => one !== undefined);
  const [first] = said;
  return said.every((one) => same(one, first)) ? first : "unsure";
}

/** The one number of a quote's stretch, the model picking no other, unless a word there makes it something else. */
function numberOf({ value, said, numbers }: Quote, most: number, never: RegExp): Said<number> {
  const [only] = numbers;
  if (only === undefined || numbers.length > 1 || only > most || (value !== null && value !== only)) return "unsure";
  return isRefused(said) || never.test(said) ? "unsure" : { value: only };
}

const NO_COUNT = String.raw`%|\b(?:ou|environ|presque|vers|plus|par|entre|deja|jours?|semaines?|mois|f|fcfa|cfa|francs?|avance|acompte)\b`;
const placesOf = (quote: Quote): Said<number> =>
  quote.isPriced
    ? "unsure"
    : numberOf(
        quote,
        MOST.count,
        new RegExp(
          String.raw`${NO_COUNT}|\b(?:moins|mini(?:mum)?|acheteurs?|personnes?|clients?|chacune?|vendue?s?|pointures?|tailles?)\b`,
          "u",
        ),
      );

/** The fewest buyers, where the words say it's the least: « au moins 5 acheteurs », « il faut être 12 ». */
function minimumOf(quote: Quote): Said<number> {
  const isLeast = /\b(?:mini(?:mum)?|min|au moins|faut|lanc\p{L}*)\b/u.test(quote.said);
  if (quote.isPriced || !isLeast) return "unsure";
  return numberOf(quote, MOST.count, new RegExp(String.raw`${NO_COUNT}|\bmax\p{L}*|(?<!\bau )\bmoins\b`, "u"));
}

/** « Garantie 1 an », « 6 mois de garantie », « sans garantie », in months. */
function monthsOf({ said, numbers }: Quote): Said<number> {
  const spans = [...said.matchAll(/(?<!\S)(\d+|une?) (ans?|annees?|mois)(?!\S)/gu)].map(
    ([, count = "", unit = ""]) => (count.startsWith("un") ? 1 : Number(count)) * (unit === "mois" ? 1 : 12),
  );
  if (spans.length === 0) {
    const isNone = /\b(?:pas|pa|sans|ss|aucune|ni)(?: (?:de|la))* garantie?s?$/u.test(said) && numbers.length === 0;
    return isNone ? { value: 0 } : "unsure";
  }
  const [only] = spans;
  if (spans.length > 1 || numbers.length > 1 || only === undefined || only > MOST.months) return "unsure";
  const isLeftOpen =
    isRefused(said) || /[.,]|\b(?:ou|demie?|environ|payable|paye|moins|plus|fini\p{L}*|il y a)\b/u.test(said);
  return !isLeftOpen && /\bgaranti/u.test(said) ? { value: only } : "unsure";
}

const words = (list: string): ReadonlySet<string> => new Set(list.split(" "));
/** Every word a price may be said with, but for the piece's own name. Any other (« pendant », « lieu ») may change it. */
const PRICE_WORDS = words(
  "a au aux avec c ca ce chaque chacun chacune d de des du en est et fait fais faire il ils j je l la le les lorsque " +
    "lorsqu on nous vous ne pour par puis alors apres ensuite quand qu que s sera si sinon sont sommes etes serez soit sur " +
    "y f fcfa cfa xof franc francs prix tarif cout coute coutera vaut vends vend vendu vendue vendus vendues propose " +
    "paie paient paye payent payer seulement unitaire piece pieces unite unites un une " +
    "acheteur acheteurs personne personnes pers client clients gens participant participants membre membres inscrits " +
    "partir jusqu avant moins plus entre atteint atteignent atteindre arrive arrivent rejoignent participent achetent " +
    "prennent commandent commande commandes debut depart commence commencer initial premier premiers premiere premieres",
);
/** What a price with an article before it is of, when it isn't a piece's: a fee, a part, another's price, a time. */
const NO_PIECE = words(
  "livraison transport frais pose installation montage garantie taxe commission service acompte avance reste solde total " +
    "remise reduction rabais ristourne baisse bonus cadeau promo promotion economie difference gain moitie tiers quart " +
    "caution depot arrhes versement tranche inscription assurance emballage reservation supplement valeur achat marge " +
    "benefice voisin voisine grossiste fournisseur bon avantage cashback double concurrent concurrence autre autres ancien ancienne marche boutique magasin gros detail lot douzaine " +
    "base origine normal normale habituel habituelle demarrage lancement " +
    "dernier derniere derniers dernieres final finale fin second seconde deuxieme troisieme suivant suivante palier " +
    "jour jours semaine week mois annee an matin soir midi veille lendemain prochain prochaine heure heures caisse " +
    "lundi mardi mercredi jeudi vendredi samedi dimanche",
);
const ARTICLES = words("l la le les un une chaque par");
/** « La chaise », « la télé Samsung »: at most two words after an article, and neither says it's something else. */
function isPiece(said: readonly string[], place: number): boolean {
  if (said.slice(Math.max(0, place - 1), place + 2).some((word) => NO_PIECE.has(word))) return false;
  const [before = "", twoBefore = ""] = [said[place - 1], said[place - 2]];
  return ARTICLES.has(before) || (ARTICLES.has(twoBefore) && !PRICE_WORDS.has(before) && !isNumber(before));
}

/** « Le prix descend à 10 000 »: a price for more buyers than another's. */
const LOWERED = /\b(?:baiss|descend|tomb|diminu|reduit|pass)\p{L}* a(?!\p{L})/u;
const PEOPLE = String.raw`(?:acheteurs?|personnes?|pers|clients?|gens|participants?|membres?|inscrits)`;
/** What a plan's prices count (ADR-095): « à 10 pièces » and « à 10 acheteurs » say one threshold. */
const PIECES = "(?:pieces?|unites?)";
const PRICE_NAMED = String.raw`\b(?:prix|tarif|montant)(?: unitaire| de vente)? (?:(?:d[eu]?|(?:de|a) la|a l) )?`;
const FIRST_NAME = "(?:depart|debut|initia(?:le?s?|ux))";
/** « Prix de départ », « prix initial »: the plan's own first price (ADR-107); « stock de départ » says nothing of one. */
const FIRST_NAMED = new RegExp(String.raw`${PRICE_NAMED}${FIRST_NAME}\b`, "u");
/** « Au début », « prix de départ 15 000 », « 15 000 F de départ »: the price from one piece. */
const FIRST = new RegExp(
  String.raw`\b(?:au (?:debut|depart)|commencer?|premiere?s?|sinon)\b|${FIRST_NAMED.source}|\bP(?: (?:f|fcfa|cfa|xof|francs?))* (?:de )?${FIRST_NAME}\b`,
  "u",
);
/** « Une mise de départ », « après le départ »: those words of something else than a price. */
const STARTING = /(?<!\b(?:au|des le|pour le) )\bdepart\b|\bde debut\b|\binitia(?:le?s?|ux)\b/u;
/** « Le vrai prix »: what one costs without the plan, which a plan doesn't say. */
const WITHOUT = /\b(?:vrai|plein) (?:prix|tarif)\b/u;
/** That price's name, wherever the words say it, between two signs. */
const WITHOUT_NAMED = new RegExp(
  String.raw`${PRICE_NAMED}(?:base|origine|normale?|habituel(?:le)?|(?<=\bd )avant)\b`,
  "u",
);
/** The words between two signs, « 18.000 » staying one number. */
const partsOf = (text: string): readonly string[] => text.split(/(?<!\d)[,.]|[,.](?!\d)|[;:!?()\n]/u).map(spoken);
/**
 * Whether `text` names a first price that isn't `first`: the number after its name, there or past one sign, and nothing
 * between them that makes it another's (« prix de départ sans le plan, 18 000 »).
 */
function namesAnother(text: string, first: number | undefined): boolean {
  const parts = partsOf(text);
  return parts.some((part, place) => {
    const named = FIRST_NAMED.exec(part);
    if (named === null) return false;
    const after = `${part.slice(named.index + named[0].length)} ${parts[place + 1] ?? ""}`.split(" ").filter(Boolean);
    const number = after.findIndex(isNumber);
    return Number(after[number]) !== first || !after.slice(0, number).every((word) => PRICE_WORDS.has(word));
  });
}
const FIRST_FEW = /\b(?:N premiere?s?|premiere?s? N|(?:jusqu a|avant|moins de) N)\b/u;
const BETWEEN = /\b(?:entre N et N|N (?:a|jusqu a) N)\b/u;
const FROM = new RegExp(
  String.raw`\b(?:(?:a partir (?:de|d)|des) N|(?:a|quand|lorsque|lorsqu|si)(?: (?:on|nous|vous|il|ils|y|a|en|est|sont|sommes|etes|serez|atteint|arrive|les|qu|que))* N|N ${PEOPLE}|N(?: ${PIECES})? (?:et|ou) plus)\b`,
  "u",
);
/**
 * « 12 000 à 3 pièces chacun », « le client qui prend 3 pièces et plus »: a price for whoever takes several, which no plan
 * has, or the plan's own from that many pieces: only the shop knows. So pieces, with a word for a person, a purchase, or
 * the sum of several.
 */
const EACH_TAKES = new RegExp(
  String.raw`(?=.*\bN ${PIECES}(?!\p{L}))(?=.*\b(?:${PEOPLE}|chacune?|chaque|commandes?|commandent|prennent|achetent)(?!\p{L}))`,
  "u",
);
/** « 12 000 pour 10 », « 15 000 avant »: a price for some buyers, when others are said too; alone, it may be anything. */
const LOOSE = new RegExp(
  String.raw`\bpour N$|\bpour N (?:c est |a )?P\b|\bpour N ${PEOPLE}\b|^P avant$|^avant P$`,
  "u",
);

/** A price, and from how many buyers when its words say so; `isLoose`, when only another price tells it's one of a plan's. */
interface Tier {
  readonly from: number | null;
  readonly unit_xof: number;
  readonly isLoose: boolean;
}

/** « 12 000 à partir de 10 acheteurs », « 15 000 au début », « 15 000 pour les 9 premiers », « de 10 à 19 : 12 000 ». */
function tierOf({ value: price, said: all }: Quote): Tier | "unsure" {
  const said = all.replace(LOWERED, " ").split(" ").filter(Boolean);
  const isLowered = LOWERED.test(all);
  const numbers = said.filter(isNumber).map(Number);
  const others = numbers.filter((number) => number !== price);
  if (price === null || price > MOST.xof || numbers.length !== others.length + 1) return "unsure";
  if (!said.every((word, place) => isNumber(word) || PRICE_WORDS.has(word) || isPiece(said, place))) return "unsure";
  const shape = said.map((word) => (isNumber(word) ? (Number(word) === price ? "P" : "N") : word)).join(" ");
  if (WITHOUT.test(shape) || EACH_TAKES.test(shape)) return "unsure";
  const isFirst = FIRST.test(shape);
  // « Prix de départ à partir de 12 000 » is the lowest of several.
  if (STARTING.test(shape) && (!isFirst || /\ba partir d[eu]? P\b/u.test(shape))) return "unsure";
  // « moins 2 000 », « plus de 10 », « jusqu'à 10 000 », « 2 par personne » say another thing than a price or a number.
  if (/\bmoins\b(?! de N)|(?<!N (?:(?:pieces?|unites?) )?(?:et|ou) )\bplus\b|\bjusqu a P\b|\bN\b.*\bpar\b/u.test(shape))
    return "unsure";
  const isFew = FIRST_FEW.test(shape);
  const isLoose = LOOSE.test(shape);
  const at = (from: number | null) => ({ from, unit_xof: price, isLoose });
  const [one, two] = others;
  if (one === undefined) return isLowered ? "unsure" : at(isFirst || isLoose ? 1 : null);
  if (two !== undefined) {
    const isRange = others.length === 2 && one < two && two < price && BETWEEN.test(shape) && !isFirst;
    return isRange ? at(Math.max(1, one)) : "unsure";
  }
  if (one > MOST.count || one >= price) return "unsure";
  // « Un matelas 2 personnes », « le Samsung A 14 », « le carton 12 000 à 10 pièces »: a piece's own number, unless its
  // words say from when.
  const isNamed = said.some((word) => !isNumber(word) && !PRICE_WORDS.has(word));
  const isTold =
    /\b(?:a partir d[eu]?|des|quand|lorsque|lorsqu|si)\b.* N\b|\bP a N\b(?! (?:pieces?|unites?)\b)|\bN (?:acheteurs?|(?:(?:pieces?|unites?) )?(?:et|ou) plus)\b/u;
  if (isNamed && !isTold.test(shape)) return "unsure";
  if (isFew) return /\b(?:partir|des)\b/u.test(shape) ? "unsure" : at(1);
  // « Prix de départ 18 000 à partir de 1 pièce » says it twice.
  return (!isFirst || one === 1) && (isLoose || FROM.test(shape)) ? at(Math.max(1, one)) : "unsure";
}

/** « Moins 2 000 », « une remise de 500 », « 10 % »: something taken off a price. */
const CHANGED = /%|(?<!\bau )\b(?:moins|baisse|remise|reduction|rabais|ristourne|retire)\b(?: \p{L}+){0,2} \d/u;

/**
 * Every price said, each from its number of buyers; the first one said without a number is the first buyer's. None when
 * `left`, what no fact about a sum quotes, holds one or a reduction: one price left out changes what the others are. Nor
 * when `text`, all the words, names the price without the plan, or gives as « prix de départ » another than the first.
 */
function tiersOf(quotes: readonly Quote[], left: string, text: string): Said<NonNullable<HeardTerms["tiers"]>> {
  if (quotes.length === 0) return undefined;
  // « À partir de 10 acheteurs, 12 000 »: a sign may stand between a price and its number of buyers.
  const isConditioned = /\b(?:a partir d[eu]?|des|quand|lorsque|si)\b(?: \p{L}+){0,3} \d/u.test(left);
  const isWithout = partsOf(text).some((part) => WITHOUT_NAMED.test(part));
  if (CHANGED.test(left) || numbersOf(left).some((number) => number >= 500) || isWithout) return "unsure";
  const tiers = new Map<number, number>();
  for (const [place, its] of quotes.map(tierOf).entries()) {
    if (its === "unsure" || (its.isLoose && quotes.length === 1)) return "unsure";
    const { from, unit_xof: price } = its;
    const starts = from ?? 1;
    if ((from === null && (place > 0 || isConditioned)) || (tiers.has(starts) && tiers.get(starts) !== price))
      return "unsure";
    tiers.set(starts, price);
  }
  if (tiers.size > MOST.tiers) return "unsure";
  if (!quotes.some(({ said }) => FIRST_NAMED.test(said)) && namesAnother(text, tiers.get(1))) return "unsure";
  const each = [...tiers].toSorted(([a], [b]) => a - b).map(([from, unit_xof]) => ({ from, unit_xof }));
  // « 15 000 au début, un bon de 2 000 dès 10 »: under half the price before it, a sum is what's taken off. Prices that
  // rise are given as they were said, and the page refuses them.
  return each.every(({ unit_xof: price }, place) => price * 2 >= (each[place - 1]?.unit_xof ?? 0))
    ? { value: each }
    : "unsure";
}

/** A deposit in francs; a share of the price (« 20 % », « la moitié de 15 000 ») is no sum. */
function depositOf(quote: Quote): Said<number> {
  const its = numberOf(
    { ...quote, said: quote.said.replace("non remboursable", " ") },
    MOST.xof,
    /%|\b(?:moitie|tiers|quart|demie?|sur|ou|minimum|moins|plus|environ|entre|prix|compris|deduit|acheteurs?|jours?)\b|\b(?:reste|solde)\b[^\d]*\d/u,
  );
  return typeof its === "object" && its.value === 0 ? "unsure" : its;
}

/** Whether buyers pay the whole price first: the words must say all of it, and before anything is collected. */
function isPaidFirst({ said, numbers }: Quote): boolean {
  const isAll = /\b(?:tout|totalite|total|entier|entiere|complet|complete|integral\p{L}*|comptant)\b/u.test(said);
  const isBefore =
    /\b(?:avance|avant|en ligne|commandes?|commandant|d abord|reserv\p{L}*|mobile money|orange money|moov|wave)\b/u.test(
      said,
    );
  const isLater =
    /\b(?:ou|peut|possible|si|stock|retrait|livraison|comptoir|sur place|boutique|magasin|apres|reste|solde|reception|fois)\b/u.test(
      said,
    );
  return isAll && isBefore && !isLater && !isRefused(said) && numbers.length === 0;
}

/** What buyers pay first, from what's said of a deposit and of the whole price: « pas d'acompte, tout en ligne ». */
function upfrontOf(deposits: readonly Quote[], wholes: readonly Quote[]): Said<"deposit" | "full"> {
  const refused = deposits.filter(({ said }) => isRefused(said.replace("non remboursable", " ")));
  const isDeposit = deposits.every(
    ({ said }) =>
      /\b(?:acompte|avance\p{L}*|arrhes|avant|d abord|reserv\p{L}*|bloque\p{L}*|vers\p{L}*|commande\p{L}*)\b/u.test(
        said,
      ) && !/\b(?:tout|totalite)\b/u.test(said),
  );
  if (deposits.length === 0 && wholes.length === 0) return undefined;
  if (wholes.length === 0) return isDeposit && refused.length === 0 ? { value: "deposit" } : "unsure";
  return refused.length === deposits.length && wholes.every(isPaidFirst) ? { value: "full" } : "unsure";
}

/** The words said about days, all together: each quote with what stands beside it. */
const stretched = (quotes: readonly Quote[]): string => quotes.map((quote) => quote.stretch).join(" ; ");

/** The end, from every quote about it: its day and its hour, each by itself. « Pendant 5 jours » counts from today. */
function endOf(quotes: readonly Quote[], now: bigint): { readonly day: Said<string>; readonly time: Said<string> } {
  if (quotes.length === 0) return { day: undefined, time: undefined };
  const all = stretched(quotes);
  const time = timeIn(all);
  // « Avant vendredi 18 h » ends then; « avant vendredi » may leave the day out.
  const words = time === null ? all : all.replaceAll(/(?<!(?:pas|jamais|jour) )\bavant\b/giu, " ");
  const from = endsFrom(words, now);
  const read = (text: string) => [...new Set(daysIn(text, { now, from }))];
  const named = read(words);
  const days =
    named.length > 0 ? named : read(words.replaceAll(/(\S+ (?:jours?|semaines?))(?![\p{L}\p{N}])/giu, "dans $1"));
  const [day] = days;
  const isHour = /\d ?(?:h|:)|heures?|minuit/iu.test(words);
  // « Dès lundi » says when it starts.
  if (/\b(?:a partir|des|depuis)\b/u.test(spoken(words))) return { day: "unsure", time: isHour ? "unsure" : undefined };
  return {
    day:
      days.length === 1 && day !== undefined ? { value: day } : time === null || saysDay(words) ? "unsure" : undefined,
    time: time === null ? (isHour ? "unsure" : undefined) : { value: time },
  };
}

/** The days to collect, from every quote about them: the first named and the last. */
function pickupOf(
  quotes: readonly Quote[],
  ends: Said<string>,
  now: bigint,
): { readonly first: Said<string>; readonly last: Said<string> } {
  if (quotes.length === 0) return { first: undefined, last: undefined };
  const words = stretched(quotes);
  const said = spoken(words);
  const days = collectedIn(words, typeof ends === "object" ? ends.value : ends === "unsure" ? null : undefined, now);
  const [first, last] = [days.at(0), days.at(-1)];
  // « Jusqu'au 20 à partir du 15 » says the last day first.
  const isTurned = /\bjusqu.*\b(?:partir|des)\b/u.test(said);
  if (first === undefined || last === undefined || (days.length > 1 && isTurned)) {
    return { first: "unsure", last: "unsure" };
  }
  if (days.length > 1) return { first: { value: first }, last: { value: last } };
  const isLast = /\b(?:jusqu|au plus tard)\b/u.test(said);
  return isLast ? { first: undefined, last: { value: last } } : { first: { value: first }, last: undefined };
}

/**
 * `text`, the model's raw answer, against `context`, the JSON text it was given (./prompts.ts `termsContextOf`): facts
 * about a plan's terms alone, each quoting the shop's words. Kept without the quotes: the places say where to read.
 */
export function validatedTerms(text: string, context: string): Checked<TermsSaid> {
  const { words } = JSON.parse(context) as { readonly words: string };
  const answer = factsIn(text, words);
  if ("broken" in answer) return { problems: [answer.broken] };
  const facts = answer.facts.filter((fact) => isAbout(fact.what));
  const problems = [...answer.problems];
  if (facts.length < answer.facts.length) problems.push("about");
  // A price that isn't in its quote says nothing: which of the quote's numbers it is, the model alone tells.
  const isRead = ({ what, value, at }: Fact) =>
    what !== "PRICE" || (typeof value === "number" && numbersHeard(writtenAt(words, at)).has(value));
  if (!facts.every(isRead)) problems.push("number_not_said");
  const ok = {
    facts: facts.map(({ what, value, at }) => ({ what, value: typeof value === "number" ? value : null, at })),
  };
  const left = answer.invented === 0 ? {} : { invented: answer.invented };
  if (problems.length === 0) return { ok, ...left };
  return { ...(facts.length === 0 ? {} : { ok }), problems: [...new Set(problems)].sort(), ...left };
}

/** What the shop says next, after a sign, when it takes back or doubles what it just said: « 30, non, 40 ». */
const CORRECTED = /^[,;.\s]*(?:non|pardon|plut[oô]t|ou|enfin)(?!\p{L})/iu;

/**
 * What stands before a price, but for a sentence that introduces it: « le prix baisse quand on est nombreux : 15 000 au
 * début ». Only when the price itself says from how many buyers it is, and the sentence takes nothing off it.
 */
function introduced(before: string, price: string): string {
  const colon = before.lastIndexOf(":");
  const isAlone = colon >= 0 && /\b(?:au (?:debut|depart)|a partir|des)\b/u.test(spoken(price));
  const isOff = /\d|\b(?:remise|reduction|rabais|ristourne|moins|bon|avantage)\b/u.test(spoken(before.slice(0, colon)));
  return isAlone && !isOff ? before.slice(colon + 1) : before;
}

/** Figures taken for a phone number's (T68), where no word says they were one: they may have been a price. */
const LOST = new RegExp(
  String.raw`(?<!(?<!\p{L})(?:appel\p{L}*|contact\p{L}*|t[ée]l\p{L}*|num[ée]ro|whatsapp|au|le)[ :+]*)${REMOVED.replaceAll(/[[\]]/gu, String.raw`\$&`)}`,
  "giu",
);

/** Every fact as its quote, and the words that no fact about a sum or a day quotes. */
function quotesOf(
  { facts }: TermsSaid,
  text: string,
): { readonly of: (what: About) => Quote[]; readonly left: string } {
  const placed = facts.map((fact) => ({ fact, span: spanOf(text, fact.at) })).toSorted((a, b) => a.span[0] - b.span[0]);
  const isApart = (what: string) => ["PRICE", "DEPOSIT", "END", "PICKUP"].includes(what);
  const left: string[] = [];
  let read = 0;
  const quotes = placed.map(({ fact, span: [from, to] }, place) => {
    const previous = Math.max(0, ...placed.slice(0, place).map(({ span }) => span[1]));
    const next = placed.slice(place + 1).find(({ span }) => span[0] >= to)?.span[0] ?? text.length;
    // A sign ends what goes with a quote, except a comma or a point inside a number.
    const beside = /(?:[^,;.!?()\n]|[.,](?=\d))*$/u.exec(text.slice(Math.min(previous, from), from))?.[0] ?? "";
    const before = fact.what === "PRICE" ? introduced(beside, text.slice(from, to)) : beside;
    const after = /^(?:[^,;.!?()\n]|[.,](?=\d))*/u.exec(text.slice(to, next))?.[0] ?? "";
    const stretch = `${before}${text.slice(from, to)}${after}${CORRECTED.test(text.slice(to)) ? " ou" : ""}`;
    const said = spoken(stretch);
    if (from > read) left.push(text.slice(read, from));
    if (!isApart(fact.what) && !/\b(?:livraison|transport|installation)\b/u.test(said)) left.push(text.slice(from, to));
    read = Math.max(read, to);
    const isPriced = placed.some(({ fact: { what }, span }) => what === "PRICE" && span[0] < to && from < span[1]);
    return { what: fact.what, quote: { value: fact.value, stretch, said, numbers: numbersOf(said), isPriced } };
  });
  left.push(text.slice(read));
  return {
    of: (what) => quotes.filter((each) => each.what === what).map(({ quote }) => quote),
    left: spoken(left.join(" ; ").replaceAll(LOST, " % ")),
  };
}

/** What `said`, a model's facts about `text`, says of a plan's terms at `now`, the server's clock. */
export function readTerms(said: TermsSaid, text: string, now: bigint): Reading {
  const { of, left } = quotesOf(said, text);
  const upfront = upfrontOf(of("DEPOSIT"), of("FULL"));
  const end = endOf(of("END"), now);
  const pickup = pickupOf(of("PICKUP"), end.day, now);
  const all: { readonly [F in HeardField]: Said<NonNullable<HeardTerms[F]>> } = {
    places: agreed(of("PLACES").map(placesOf)),
    minimum: agreed(of("MINIMUM").map(minimumOf)),
    warranty_months: agreed(of("WARRANTY").map(monthsOf)),
    tiers: tiersOf(of("PRICE"), left, text),
    upfront,
    // A sum beside the whole price, or beside none, is no deposit (T32: one payment model).
    deposit_xof:
      typeof upfront === "object" && upfront.value === "deposit" ? agreed(of("DEPOSIT").map(depositOf)) : undefined,
    closes_on: end.day,
    closes_time: end.time,
    pickup_from: pickup.first,
    pickup_until: pickup.last,
  };
  const heard = Object.fromEntries(
    HEARD.flatMap((field) => {
      const its = all[field];
      return typeof its === "object" ? [[field, its.value]] : [];
    }),
  ) as HeardTerms;
  return { heard, unsure: HEARD.filter((field) => all[field] === "unsure") };
}
