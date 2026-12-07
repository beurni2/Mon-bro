// The copy lint's rules (docs/MILESTONES.md, Stage 0, "The copy lint"; docs/INVARIANTS.md T47, T48,
// T62). Each rule reads one value of a string file, knowing its audience and its dotted key.
// People's own words (names, notes, a shop's message) never pass through here. The findings' shape
// follows Tadayo's copy lint (beurni2/tadayo at 9e4fda0, packages/domain/src/copy/rules.ts; ADR-018).

import type { Audience, StringEntry } from "./strings.ts";

export type CopyRule = "product-name" | "register" | "status-key" | "punctuation" | "amount" | "outside-v1";

export interface CopyFinding {
  readonly rule: CopyRule;
  /** The text that broke the rule, as it appears in the value. */
  readonly match: string;
  readonly message: string;
}

// Letters and digits in any script: the edges of a word, since \b only knows ASCII.
const NOT_AFTER_WORD = String.raw`(?<![\p{L}\p{N}])`;
const NOT_BEFORE_WORD = String.raw`(?![\p{L}\p{N}])`;
// Any space a string can hold between two words: plain, no-break, narrow no-break.
const GAP = String.raw`[\s\u00A0\u202F]`;
// Any hyphen or dash (the no-break hyphen, the en and em dashes and the minus sign included), or a
// space, between the parts of a name.
const JOIN = String.raw`[\s\u00A0\u202F\-\u2010\u2011\u2013\u2014\u2212]`;
// Any apostrophe a keyboard or a converter writes.
const APOSTROPHE = "['’‘ʼ`´]";

function words(body: string, flags = "giu"): RegExp {
  return new RegExp(NOT_AFTER_WORD + body + NOT_BEFORE_WORD, flags);
}

// T47: the product names exactly. Each loose pattern finds the name however it's spelled; a match
// that isn't one of its exact forms is a finding. "Plan d’achat" and "Plan d’offre" may be plural
// and take either apostrophe (the UI/UX spec writes ’); "Mon Bro" may hold a no-break space.
// FQ27's default: the UI/UX spec's own strings write "plan d’offre", "plans d’achat" and "prix du
// jour" in lower case mid-sentence ("Créer un plan d’offre", B15's "Les plans d’offre", M04's
// "Confirmer mes prix du jour"), so those names may also be all lower case, but only mid-sentence:
// at the start of a string, a line or a sentence, a name takes its capital. Any other form fails.
const PRODUCT_NAMES: readonly { name: string; loose: RegExp; exact: RegExp }[] = [
  {
    name: "Trouve-moi ça",
    loose: words(`trouves?${JOIN}*moi${JOIN}*[cç]a`),
    exact: /^Trouve-moi ça$/u,
  },
  { name: "Le Prix du Jour", loose: words(`prix${JOIN}+du${JOIN}+jour`), exact: /^(?:Prix du Jour|prix du jour)$/u },
  // The singular, "un bon plan", is plain French for a good deal, not the name.
  { name: "Les bons plans", loose: words(`bons${JOIN}+plans`), exact: /^[Bb]ons plans$/u },
  {
    name: "Plan d’achat",
    loose: words(`plans?${JOIN}*d${GAP}*${APOSTROPHE}?${GAP}*achats?`),
    exact: /^(?:Plans? d['’]achat|plans? d['’]achat)$/u,
  },
  {
    name: "Plan d’offre",
    loose: words(`plans?${JOIN}*d${GAP}*${APOSTROPHE}?${GAP}*offres?`),
    exact: /^(?:Plans? d['’]offre|plans? d['’]offre)$/u,
  },
  { name: "Espace Pro", loose: words(`espaces?${JOIN}*pros?`), exact: /^Espace Pro$/u },
  { name: "Founder Studio", loose: words(`founders?${JOIN}*studios?`), exact: /^Founder Studio$/u },
  { name: "Mon Bro", loose: words(`mon${JOIN}*[._]?${GAP}*bros?`), exact: /^Mon[ \u00A0]Bro$/u },
];

// T47: tu for buyers; vous or a neutral verb for shops and Studio. Shared copy uses neither.
const VOUS = words("(?:vous|votre|vos|vôtres?)");
const TU = words("(?:tu|te|toi|ton|ta|tes)");
// The possessive only after its article: a bare "tienne" or "tiens" is also the verb tenir
// ("que votre prix tienne", "je tiens à vous remercier").
const TIEN = words(`(?:le|la|les)${GAP}+tien(?:ne)?s?`);
const T_ELIDED = new RegExp(NOT_AFTER_WORD + `t${APOSTROPHE}(?=\\p{L})`, "giu");

// T34, T37, T41: each status's words only under its own keys. A key qualifies when its dotted path
// holds the status's segments in order ("campaign.participation.confirmed.title").
const STATUS_WORDS: readonly { words: RegExp; key: string; status: string }[] = [
  // The confirmation, in any case, but not a condition: "Si tu participes, …", with "si", "quand"
  // or "lorsque" as a whole word just before it ("Ainsi tu participes" is a confirmation).
  {
    words: words(`(?<!${NOT_AFTER_WORD}(?:si|quand|lorsque)${GAP}+)tu${GAP}+participes`),
    key: "participation.confirmed",
    status: "a confirmed place",
  },
  {
    words: words(`(?:ton|ta)${GAP}+(?:acompte|participation|place)${GAP}+(?:est|a${GAP}+été)${GAP}+confirmée?`),
    key: "participation.confirmed",
    status: "a confirmed place",
  },
  { words: words("rembours(?:é|ée|és|ées)"), key: "refund.confirmed", status: "a confirmed refund" },
  {
    words: words(`remboursements?${GAP}+(?:confirmés?|effectués?)`),
    key: "refund.confirmed",
    status: "a confirmed refund",
  },
  {
    words: words(`(?:ton|ta|tes|le|la|les)${GAP}+remboursements?${GAP}+(?:a|ont)${GAP}+été${GAP}+confirmés?`),
    key: "refund.confirmed",
    status: "a confirmed refund",
  },
  { words: words(`prix${GAP}+final`), key: "price.final", status: "a finalized price" },
];

// T48: amounts and their currency come from packages/domain's formatter, never typed into copy:
// no currency, and no figure or placeholder followed by a franc sign ("{amount} F" too, since
// the formatter's output already carries it). The edges are letters only, so "15000FCFA" counts.
const NOT_AFTER_LETTER = String.raw`(?<!\p{L})`;
const NOT_BEFORE_LETTER = String.raw`(?!\p{L})`;
const AMOUNT: readonly RegExp[] = [
  new RegExp(NOT_AFTER_LETTER + "(?:f?cfa|xof)" + NOT_BEFORE_LETTER, "giu"),
  words("francs"),
  new RegExp(String.raw`(?:\d|\uFFFC)[\d\s\u00A0\u202F.,]*(?:f|fr|frs|francs?)\.?` + NOT_BEFORE_LETTER, "giu"),
];

// T62: nothing from outside V1.
const OUTSIDE_V1: readonly { words: RegExp; name: string }[] = [
  { words: words(`force${JOIN}+du${JOIN}+nombre`), name: "La Force du Nombre" },
  { words: words(`bons?${JOIN}+plans?${JOIN}+du${JOIN}+jour`), name: "Bons plans du jour" },
  { words: words("d[ée]stockages?"), name: "Déstockage" },
];

// A template's simple placeholders ("{branch}") are names, not copy; each reads as one character.
const PLACEHOLDER = /\{[A-Za-z][A-Za-z0-9_]*\}/gu;
// A link with its scheme isn't copy: its "?" and ":" aren't French punctuation, and "monbro" in it
// isn't the product's name. Only a scheme marks one, so a missing space after a full stop
// ("Prix final.Merci") can't hide words from the rules.
const ADDRESS = /(?<![\p{L}\p{N}])(?:(?:https?|whatsapp|monbro):\/\/|(?:mailto|tel):)\S*/giu;
// Where a sentence starts: the start of the text or of a line, or after ".", "!", "?" or "…",
// with any spaces and opening quotes between.
const SENTENCE_START = /(?:^|[.!?…\n])[\s\u00A0\u202F«“"]*$/u;
// What a placeholder or a link reads as: one character that is no letter, space or mark.
const STAND_IN = "\uFFFC";
const NO_BREAK = new Set(["\u00A0", "\u202F"]);

export function lintEntry(audience: Audience, entry: StringEntry): CopyFinding[] {
  // One Unicode form, so a decomposed "é" reads as the composed one every pattern holds.
  const text = entry.text.normalize("NFC").replace(ADDRESS, STAND_IN).replace(PLACEHOLDER, STAND_IN);
  return [
    ...productNames(text),
    ...register(audience, text),
    ...statusKeys(entry.key, text),
    ...punctuation(text),
    ...amounts(text),
    ...outsideV1(text),
  ];
}

function productNames(text: string): CopyFinding[] {
  const out: CopyFinding[] = [];
  for (const { name, loose, exact } of PRODUCT_NAMES) {
    for (const m of text.matchAll(loose)) {
      if (!exact.test(m[0])) {
        out.push({ rule: "product-name", match: m[0], message: `write the product's name exactly: "${name}" (T47)` });
      } else if (startsLower(m[0]) && SENTENCE_START.test(text.slice(0, m.index))) {
        out.push({
          rule: "product-name",
          match: m[0],
          message: `"${m[0]}" starts a sentence, so it takes its capital: "${name}" (T47, FQ27)`,
        });
      }
    }
  }
  return out;
}

function startsLower(word: string): boolean {
  const first = word.charAt(0);
  return first !== first.toUpperCase();
}

function register(audience: Audience, text: string): CopyFinding[] {
  const out: CopyFinding[] = [];
  if (audience === "buyer" || audience === "shared") {
    for (const m of text.matchAll(VOUS)) {
      out.push({
        rule: "register",
        match: m[0],
        message: `"${m[0]}" in ${audience} copy: buyers are addressed with tu (T47)`,
      });
    }
  }
  if (audience !== "buyer") {
    for (const pattern of [TU, TIEN, T_ELIDED]) {
      for (const m of text.matchAll(pattern)) {
        out.push({
          rule: "register",
          match: m[0],
          message: `"${m[0]}" in ${audience} copy: shops and Studio get vous or a neutral verb (T47)`,
        });
      }
    }
  }
  return out;
}

function statusKeys(key: string, text: string): CopyFinding[] {
  const path = `.${key}.`;
  const out: CopyFinding[] = [];
  for (const status of STATUS_WORDS) {
    if (path.includes(`.${status.key}.`)) continue;
    for (const m of text.matchAll(status.words)) {
      out.push({
        rule: "status-key",
        match: m[0],
        message: `"${m[0]}" is only for ${status.status}, under a key holding "${status.key}" (T34, T37, T41)`,
      });
    }
  }
  return out;
}

function punctuation(text: string): CopyFinding[] {
  // By code point: a no-break space or a mark is one code point, whatever the script around it.
  const chars = Array.from(text);
  const out: CopyFinding[] = [];
  chars.forEach((c, i) => {
    if (!"!?:;".includes(c) || i === 0) return;
    const before = chars[i - 1] ?? "";
    if (NO_BREAK.has(before)) return;
    // Only the first of "?!" takes the space.
    if ("!?".includes(c) && "!?".includes(before)) return;
    // A time of day, "09:05" (T48).
    if (c === ":" && /\d/u.test(before) && /\d/u.test(chars[i + 1] ?? "")) return;
    out.push({
      rule: "punctuation",
      match: before + c,
      message: `"${c}" takes a no-break space before it (U+00A0, or U+202F), not ${describeBefore(before)} (T48)`,
    });
  });
  return out;
}

function describeBefore(c: string): string {
  if (/\s/u.test(c)) return "a breaking space";
  return c === STAND_IN ? "a placeholder directly" : `"${c}" directly`;
}

function amounts(text: string): CopyFinding[] {
  const out: CopyFinding[] = [];
  for (const pattern of AMOUNT) {
    for (const m of text.matchAll(pattern)) {
      out.push({
        rule: "amount",
        match: m[0],
        message: `"${m[0]}": amounts and their currency come from the formatter, as a placeholder (T48)`,
      });
    }
  }
  return out;
}

function outsideV1(text: string): CopyFinding[] {
  const out: CopyFinding[] = [];
  for (const { words: pattern, name } of OUTSIDE_V1) {
    for (const m of text.matchAll(pattern)) {
      out.push({ rule: "outside-v1", match: m[0], message: `"${name}" is outside V1 (T62)` });
    }
  }
  return out;
}
