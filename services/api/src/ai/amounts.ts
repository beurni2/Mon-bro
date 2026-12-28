// How people write numbers and amounts, read in one place (Stage 2A; T8, T47, T67, T68;
// docs/plans/stage-2a-evaluation.md section 7): "185 000", "185.000", "150 mille", "15 mil", "60k",
// "1,5 million". The validation reads the numbers a user said (`numbersIn`, and `wholeNumbersIn` for a shop's
// offer), and the search by meaning loses every amount (`withoutAmounts`). ./amounts.test.ts ties the two:
// each way of writing an amount, in each place it lists, is taken out by the last.

/** The words in one normal form, every space one plain space. */
const spaced = (words: string) => words.normalize("NFKC").replace(/\s+/gu, " ");

/** Not followed by a letter or a figure: a word's end, or a number's. */
const END = String.raw`(?![\p{L}\p{N}])`;
/** What joins an amount's groups of three: "185 000", "185.000", "185'000"; and "185-000" or "185, 000". */
const JOIN = String.raw`(?:[ .,'’]|(?:[-/_]|[.,] )(?=000))`;
const CURRENCY = String.raw`(?:f ?cfa|fcfa|cfa|xof|francs?|frs?|f)${END}`;
/** A number's or its magnitude's end, a currency glued to it aside: "60kfcfa", "7 mille 500F". */
const STOP = String.raw`(?:${END}|(?=${CURRENCY}))`;
/** What a number is multiplied by: "60k", "60 kf", "15 mil", "150 mille", "2 millions". */
const MAGNITUDE = String.raw`(?:kf?|mil(?:les?|lions?|liards?)?)${STOP}`;
/**
 * The units a size of 1 000 or more is written in, after its number, spaced or not: none a price shares, and
 * never the « l » of « l'unité », « l unité » or « l pièce », nor « va » and « ma », two words of everyday French
 * unless they're glued to the number or in capitals.
 */
const UNIT = String.raw`(?:(?:w|watts?|wh|(?<! )(?:va|ma)|(?-i:VA|mA)|v|btu|m?ah|go|gb|giga|mo|mb|litres?|ml|kg|g|mm|mhz|lm|lumens?|tours?|tr|rpm|cc)${END}|l(?!['’‘ʼ\x60]| ?\p{M}*(?:un|pi))${END})`;

/** What else a number of three figures just after a price may count: « 35 mille 140 cm », « 2 500 144 Hz ». */
const SMALLER = String.raw`(?:cm|cl|hz|gr|grammes?|pouces?|pi[èe]ces?|jours?|heures?|mois|personnes?)${END}`;

/** A number and its magnitude: its whole part, its decimals, the magnitude. */
const SCALED = String.raw`(\d+)(?:[.,](\d+))? ?(${MAGNITUDE})`;
/** An amount in groups of three, never a number and the one a magnitude multiplies ("43 150 mille"). */
const GROUPED = String.raw`\d{1,3}(?:${JOIN}\d{3})+(?!\d)(?! ?${MAGNITUDE})`;
/** A word that sets an amount. */
const CEILING = String.raw`(?:maximum|max|budget|moins de|pas plus de|au plus|jusqu['’]? ?[àa]|environ|prix|autour de|vers)`;
/** « 4K » and « 8K » are screens' resolutions, but after a word that sets an amount or before a currency. */
const RESOLUTION = /^[48]k$/iu;
const SET_BEFORE = new RegExp(String.raw`(?<![\p{L}\p{N}])${CEILING}[ :-]*$`, "iu");
const PAID_AFTER = new RegExp(String.raw`^[ -]*${CURRENCY}`, "iu");
const isResolution = (match: RegExpExecArray): boolean =>
  RESOLUTION.test(match[0]) &&
  !SET_BEFORE.test(match.input.slice(0, match.index)) &&
  !PAID_AFTER.test(match.input.slice(match.index + match[0].length));
/** « 1,5M », « 2M »: a capital M glued to its number, or after decimals; and « 2 m FCFA », beside its currency. */
const MEGA = new RegExp(
  String.raw`(?<!\d)(?:(\d+)[.,](\d+) ?M${END}|(\d+)M${END}|(\d+)(?:[.,](\d+))? ?[Mm](?= ?(?i:${CURRENCY})))`,
  "gu",
);

const timesOf = (magnitude: string): number => {
  const word = magnitude.toLowerCase();
  return word.startsWith("milliard") ? 1_000_000_000 : word.startsWith("million") ? 1_000_000 : 1_000;
};
/** A decimal's value times `by`, in whole numbers, so 1,1 million is 1 100 000 and not a neighbour of it. */
const scaled = (whole: string, decimals: string, by: number): number =>
  Math.round((Number(`${whole}${decimals}`) * by) / 10 ** decimals.length);

/** What goes on with an amount said in millions or thousands: « 1 million 200 mille », « 145 mille 500 F ». */
const THOUSANDS_AFTER = new RegExp(String.raw`^ (\d{1,3}) ?(?:kf?|mil(?:les?)?)${STOP}`, "iu");
const HUNDREDS_AFTER = new RegExp(String.raw`^ (\d{3})(?!\d)(?! ?(?:${UNIT}|${SMALLER}))${STOP}`, "iu");

/**
 * The amount a magnitude's match gives with what goes on after it, and where it ends. « 1 million 500 » is
 * 1 500 000, as people say it; `literal` is the same to the letter, 1 000 500.
 */
function whole(match: RegExpExecArray): {
  readonly alone: number;
  readonly value: number;
  readonly literal: number;
  readonly end: number;
} {
  const by = timesOf(match[3] ?? "");
  const alone = scaled(match[1] ?? "", match[2] ?? "", by);
  let value = alone;
  let literal = alone;
  let end = match.index + match[0].length;
  const thousands = by > 1_000 ? THOUSANDS_AFTER.exec(match.input.slice(end)) : null;
  if (thousands !== null) {
    value += Number(thousands[1]) * 1_000;
    literal = value;
    end += thousands[0].length;
  }
  // Nobody says « 60k 500 »: a number after "k" is another one.
  const hundreds =
    match[3]?.toLowerCase().startsWith("k") === true ? null : HUNDREDS_AFTER.exec(match.input.slice(end));
  if (hundreds !== null) {
    value += Number(hundreds[1]) * (thousands === null ? by / 1_000 : 1);
    literal += Number(hundreds[1]);
    end += hundreds[0].length;
  }
  return { alone, value, literal, end };
}

/** Every amount the words say in thousands or millions. */
function* scaledIn(text: string) {
  const pattern = new RegExp(SCALED, "giu");
  for (let match = pattern.exec(text); match !== null; match = pattern.exec(text)) {
    if (isResolution(match)) continue;
    const amount = whole(match);
    pattern.lastIndex = amount.end;
    yield { ...amount, at: match.index };
  }
}

/** Every amount the words say in millions by an « M ». */
function* megasIn(text: string) {
  for (const [match, ...groups] of text.matchAll(MEGA)) {
    const [whole1, decimals1, whole2, whole3, decimals3] = groups;
    const decimals = decimals1 ?? decimals3 ?? "";
    yield { match, decimal: decimals !== "", value: scaled(whole1 ?? whole2 ?? whole3 ?? "", decimals, 1_000_000) };
  }
}

/**
 * The numbers the words hold, as people may write them: each run of digits, each in groups of three, and what a
 * run may be cut into, so both numbers of "TV 43 165 000" are found; each with a decimal comma or point; and each
 * in thousands or millions. Generous where a run can be read two ways, never beyond: "150 000" holds no 150,
 * since nothing starts with the zeros it would leave, nor does "60k" hold a 60, or "1,5" a 5.
 */
export function numbersIn(words: string): Set<number> {
  const found = new Set<number>();
  const text = spaced(words);
  const scaledAt = [...scaledIn(text)];
  for (const { alone, value, literal } of scaledAt) found.add(alone).add(value).add(literal);
  for (const { value } of megasIn(text)) found.add(value);
  for (const match of text.matchAll(new RegExp(String.raw`\d+(?:${JOIN}\d+)*`, "gu"))) {
    const [run] = match;
    const [, integer, decimals] = /^(\d+)[.,](\d{1,2}|\d{4,})$/u.exec(run) ?? [];
    // Its last group is a magnitude's (« 43 150 mille »), but not « 12 mille-feuilles »'s.
    const multiplied = scaledAt.some(
      ({ at, end }) => at >= match.index && at < match.index + run.length && text[end] !== "-",
    );
    if (integer !== undefined && decimals !== undefined) {
      if (!multiplied) found.add(Number(`${integer}.${decimals}`));
      continue;
    }
    const groups = run.split(/\D+/u);
    if (multiplied) groups.pop();
    const starts = (at: number) => at === 0 || groups[at] === "0" || groups[at]?.startsWith("0") !== true;
    for (const [from, first] of groups.entries()) {
      if (!starts(from)) continue;
      let amount = first;
      if (starts(from + 1)) found.add(Number(amount));
      if (first.length > 3) continue;
      for (const [after, group] of groups.slice(from + 1).entries()) {
        if (group.length !== 3) break;
        amount += group;
        if (starts(from + after + 2)) found.add(Number(amount));
      }
    }
  }
  for (const match of text.matchAll(/(\d+)[.,](\d{3})(?!\d)/gu))
    found.add(Number(`${match[1] ?? ""}.${match[2] ?? ""}`));
  return found;
}

/**
 * The whole numbers `words` hold, each as written: a grouped amount ("145 000") is one number, never its groups
 * (145, 0), and an amount in thousands ("145 mille", "145 mille 500") that amount alone, so no number the shop
 * didn't state passes as said (the private offer's, T67). "12, 145 000" is 12 and 145 000. « 2M » may be two
 * metres as well as two millions: both.
 */
export function wholeNumbersIn(words: string): Set<number> {
  const found = new Set<number>();
  const text = spaced(words);
  let rest = "";
  let from = 0;
  for (const { value, at, end } of scaledIn(text)) {
    found.add(value);
    rest += `${text.slice(from, at)} ; `;
    from = end;
  }
  rest += text.slice(from);
  for (const { match, decimal, value } of [...megasIn(rest)]) {
    found.add(value);
    if (decimal) rest = rest.replace(match, " ; ");
  }
  for (const [number] of rest.matchAll(new RegExp(String.raw`${GROUPED}|\d+`, "giu"))) {
    found.add(Number(number.replaceAll(/\D/gu, "")));
  }
  return found;
}

/** Numbers in words, by what each adds; « douzaine », « cent », « mille » and « million » multiply. */
const ADDS: Readonly<Record<string, number>> = {
  ...Object.fromEntries(
    ["un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze"].map(
      (word, place) => [word, place + 1],
    ),
  ),
  ...{ une: 1, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, vingts: 20 },
  ...{ trente: 30, quarante: 40, cinquante: 50, soixante: 60 },
};
const TIMES: Readonly<Record<string, number>> = {
  ...{ dizaine: 10, dizaines: 10, douzaine: 12, douzaines: 12, quinzaine: 15, vingtaine: 20, trentaine: 30 },
  ...{ cinquantaine: 50, centaine: 100, centaines: 100 },
  ...{ cent: 100, cents: 100, mille: 1_000, million: 1_000_000, millions: 1_000_000 },
};
const NUMERAL = Object.keys({ ...ADDS, ...TIMES }).join("|");
/**
 * Words that make one number: « quatre-vingt-dix mille », « vingt et un », « soixante et onze »; never two that
 * another « et » joins, nor one that goes on with digits.
 */
const IN_WORDS = new RegExp(
  String.raw`(?<![\p{L}\p{N}]|\d[ -])(?:${NUMERAL})(?:[ -](?:et[ -](?=une?|onze))?(?:${NUMERAL}))*(?![\p{L}\p{N}])`,
  "giu",
);

function valueOf(words: readonly string[]): number {
  let total = 0;
  let below = 0;
  for (const word of words) {
    const times = TIMES[word];
    if (times === undefined) {
      // « quatre-vingt » is four twenties.
      const add = ADDS[word] ?? 0;
      below = add === 20 && below % 100 === 4 ? below + 76 : below + add;
    } else if (times <= 100) {
      below = Math.max(1, below) * times;
    } else {
      total += Math.max(1, below) * times;
      below = 0;
    }
  }
  return total + below;
}

/**
 * `words`, their numbers in letters put in figures: « neuf » alone is a new product, and « un » and « une »
 * alone an article, so none of the three is a number by itself.
 */
export const inFigures = (words: string): string =>
  words.normalize("NFKC").replaceAll(IN_WORDS, (run) => {
    const parts = run.toLowerCase().split(/[ -]/u);
    return parts.length === 1 && /^(?:neuf|une?)$/u.test(parts[0] ?? "") ? run : String(valueOf(parts));
  });

/** `words`, each whole number as its digits alone: « 15 000 », « 15 mille » and « quinze mille » are « 15000 ». */
export function inPlainFigures(words: string): string {
  const text = spaced(inFigures(words));
  let read = "";
  let from = 0;
  for (const { value, at, end } of scaledIn(text)) {
    read += `${text.slice(from, at)}${String(value)} `;
    from = end;
  }
  return `${read}${text.slice(from)}`.replaceAll(new RegExp(GROUPED, "giu"), (number) => number.replaceAll(/\D/gu, ""));
}

/** The whole numbers `words` hold, in digits, in words or both (« 150 mille »). */
export const numbersHeard = (words: string): Set<number> => wholeNumbersIn(inFigures(words));

/**
 * `words` with a model's name and a storage kept from the number beside them: « A5 128 Go » is no 5 128, nor is
 * « Spark 20 128 Go » 20 128.
 */
export const modelsApart = (words: string): string =>
  spaced(words)
    .replaceAll(/(?<![\p{L}\p{N}])\p{L}+\d+/gu, " ; ")
    .replaceAll(/(?<=\d) (?=(?:64|128|256|512) ?(?:go|gb|gigas?)(?!\p{L}))/giu, " ; ");

/** What stands where an amount was taken out. */
const GONE = " ";
/** Any number, as an amount next to its currency or a ceiling may be written. */
const NUMBER = String.raw`(?:${GROUPED}(?:[.,]\d{1,2}(?!\d))?|\d+(?:[.,]\d+)?(?: ?${MAGNITUDE})?)`;
const BEFORE_CURRENCY = new RegExp(String.raw`${NUMBER}[ -]*${CURRENCY}`, "giu");
const AFTER_CEILING = new RegExp(String.raw`(?<![\p{L}\p{N}])(${CEILING})[ :-]*${NUMBER}${END}`, "giu");
/** A screen's two numbers, « 1920x1080 », kept whole. */
const SCREEN = String.raw`(?<!\d)(?:1280[x×]720|1366[x×]768|1600[x×]900|1920[x×](?:1080|1200)|2560[x×]1440|3840[x×]2160)(?!\d)`;
/** A number of four digits or more. */
const LARGE = new RegExp(String.raw`${SCREEN}|(?<!\d)(?:${GROUPED}|\d{4,})`, "giu");
const SIZE = new RegExp(String.raw`^ ?${UNIT}`, "iu");
const SMALL_SIZE = new RegExp(String.raw`^ ?${SMALLER}`, "iu");
/** « 9 000 500 ml »: a price and a size of three figures, one run of groups; the size is its last. */
const PRICE_THEN = /^\d+(?:\D+\d{3})+(\D+\d{3})$/u;
/** A screen's lines: « 1080p ». */
const LINES = new RegExp(String.raw`^(?:1080|1440|2160)p${END}`, "iu");
/**
 * A model's number of four digits: joined to a code of two or three capitals that no word or brand is
 * (« RT-2000 », never « Riz-5000 », « TV-5000 », « LG-5000 » or « 5 KG-5000 »), or with one capital after it
 * (« 2000D », « 2000-X »).
 */
const MODEL_BEFORE = /(?<![\p{L}\p{N}]|\d )(?!TV|PC|KG|SVP|TCL|JBL|LG|HP|HTC|FR)[B-DF-HJ-NP-TV-XZ]{2,3}-?$/u;
const MODEL_AFTER = /^-?[B-Z](?![\p{L}\p{N}'’])/u;
/** « X2 128 », « a15 128 »: a model and its storage, not 2 128, since a price in F CFA is a multiple of 5. */
const CODE_BEFORE = /(?<![\p{L}\p{N}])\p{L}{1,3}$/u;
const TWO_GROUPS = /^\d+\D\d{3}$/u;
/** The same with the model's figures apart: « iPhone 13 128 », « Note 13 256 ». */
const STORAGE = /^\d{1,2} (?:128|256|512)$/u;
/** What an amount spelled out leaves: its magnitude and its currency; « mil » alone is the cereal. */
const SPELLED = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:mil(?:les?|lions?|liards?)${END}|mil(?= ${CURRENCY})|(?<=(?:deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?) )mil${END}|(?:f ?cfa|fcfa|cfa|xof|francs?)${END})`,
  "giu",
);

/**
 * `words` without their amounts, whoever wrote them and for whatever: a number next to F CFA, francs or a word
 * that sets a ceiling (« maximum », « budget », « moins de »…), one in thousands or millions, and any of 1 000 or
 * more. An amount spelled out loses its thousands and its currency (« cinquante mille francs » leaves
 * « cinquante »). A size stays (« 2000W », « 10 000 mAh »), and so do smaller numbers, a resolution and a
 * model's number (« 55 pouces », « 4K », « 1080p », « iPhone 13 », « RT-2000 »): products are found by them.
 * Where a number could be either, it goes: « iPhone 13 128 000 F » leaves « iPhone », « Golf 2000 » « Golf ».
 */
export function withoutAmounts(words: string): string {
  let text = spaced(words)
    .replace(BEFORE_CURRENCY, GONE)
    .replace(AFTER_CEILING, (_match, ceiling: string) => `${ceiling} `);
  let kept = "";
  let from = 0;
  for (const { at, end } of scaledIn(text)) {
    kept += `${text.slice(from, at)}${GONE}`;
    from = end;
  }
  text = `${kept}${text.slice(from)}`;
  return spaced(
    text
      .replace(MEGA, GONE)
      .replace(LARGE, (number, at: number, all: string) => {
        const before = all.slice(0, at);
        const after = all.slice(at + number.length);
        const last = PRICE_THEN.exec(number)?.[1];
        if (last !== undefined && (SIZE.test(after) || SMALL_SIZE.test(after))) {
          return last.endsWith("000") ? GONE : last;
        }
        if (SIZE.test(after)) return number;
        const model =
          (number.length === 4 && (MODEL_BEFORE.test(before) || MODEL_AFTER.test(after))) ||
          (TWO_GROUPS.test(number) && CODE_BEFORE.test(before) && Number(number.slice(-1)) % 5 !== 0) ||
          STORAGE.test(number) ||
          /[x×]/u.test(number);
        return model || LINES.test(`${number}${after}`) ? number : GONE;
      })
      .replace(SPELLED, GONE),
  ).trim();
}
