// The copy lint's rules (docs/MILESTONES.md, Stage 0, "The copy lint"; docs/INVARIANTS.md T47, T48,
// T62). Each rule reads one value of a string file, knowing its audience and its dotted key.
// People's own words (names, notes, a shop's message) never pass through here.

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

function words(body: string, flags = "giu"): RegExp {
  return new RegExp(NOT_AFTER_WORD + body + NOT_BEFORE_WORD, flags);
}

// T47: the product names exactly. Each loose pattern finds the name however it's spelled; a match
// that isn't exactly the name is a finding. "Plan d'achat" and "Plan d'offre" may be plural and
// take either apostrophe (the UI/UX spec writes ’); "Mon Bro" may hold a no-break space.
const PRODUCT_NAMES: readonly { name: string; loose: RegExp; exact: RegExp }[] = [
  {
    name: "Trouve-moi ça",
    loose: words(`trouve${GAP}*-?${GAP}*moi${GAP}+[cç]a`),
    exact: /^Trouve-moi ça$/u,
  },
  { name: "Le Prix du Jour", loose: words(`prix${GAP}+du${GAP}+jour`), exact: /^Prix du Jour$/u },
  { name: "Les bons plans", loose: words(`bons${GAP}+plans`), exact: /^[Bb]ons plans$/u },
  {
    name: "Plan d’achat",
    loose: words(`plans?${GAP}*d${GAP}*['’\`´]?${GAP}*achats?`),
    exact: /^Plans? d['’]achat$/u,
  },
  {
    name: "Plan d’offre",
    loose: words(`plans?${GAP}*d${GAP}*['’\`´]?${GAP}*offres?`),
    exact: /^Plans? d['’]offre$/u,
  },
  { name: "Espace Pro", loose: words(`espace${GAP}*-?${GAP}*pro`), exact: /^Espace Pro$/u },
  { name: "Founder Studio", loose: words(`founder${GAP}*-?${GAP}*studio`), exact: /^Founder Studio$/u },
  { name: "Mon Bro", loose: words(`mon${GAP}*[-._]?${GAP}*bro`), exact: /^Mon[ \u00A0]Bro$/u },
];

// T47: tu for buyers; vous or a neutral verb for shops and Studio. Shared copy uses neither.
const VOUS = words("(?:vous|votre|vos)");
const TU = words("(?:tu|te|toi|ton|ta|tes)");
const T_ELIDED = new RegExp(NOT_AFTER_WORD + "t['’](?=\\p{L})", "giu");

// T34, T37, T41: each status's words only under its own keys. A key qualifies when its dotted path
// holds the status's segments in order ("campaign.participation.confirmed.title").
const STATUS_WORDS: readonly { words: RegExp; key: string; status: string }[] = [
  // Case-sensitive: "Tu participes", the confirmation, not "si tu participes".
  { words: /Tu participes/gu, key: "participation.confirmed", status: "a confirmed place" },
  { words: words("ton acompte est confirmé"), key: "participation.confirmed", status: "a confirmed place" },
  { words: words("rembours(?:é|ée|és|ées)"), key: "refund.confirmed", status: "a confirmed refund" },
  { words: words("remboursement confirmé"), key: "refund.confirmed", status: "a confirmed refund" },
  { words: words("prix final"), key: "price.final", status: "a finalized price" },
];

// T48: amounts and their currency come from packages/domain's formatter, never typed into copy.
const AMOUNT: readonly RegExp[] = [
  /CFA|XOF/giu,
  words("francs?"),
  new RegExp(String.raw`\d[\d\s\u00A0\u202F.,]*F` + NOT_BEFORE_WORD, "gu"),
];

// T62: nothing from outside V1.
const OUTSIDE_V1: readonly { words: RegExp; name: string }[] = [
  { words: words(`force${GAP}+du${GAP}+nombre`), name: "La Force du Nombre" },
  { words: words(`bons${GAP}+plans${GAP}+du${GAP}+jour`), name: "Bons plans du jour" },
  { words: words("d[ée]stockages?"), name: "Déstockage" },
];

// A template's simple placeholders ("{branch}") are names, not copy; each reads as one character.
const PLACEHOLDER = /\{[A-Za-z][A-Za-z0-9_]*\}/gu;
// A web address, with its scheme or bare ("monbro.bf/p"), isn't copy: its "?" and ":" aren't French
// punctuation, and "monbro" in it isn't the product's name.
const ADDRESSES: readonly RegExp[] = [
  /[a-z][a-z0-9+.-]*:\/\/\S*/giu,
  new RegExp(NOT_AFTER_WORD + String.raw`[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?:\/\S*)?` + NOT_BEFORE_WORD, "giu"),
];
// What a placeholder or an address reads as: one character that is no letter, space or mark.
const STAND_IN = "\uFFFC";
const NO_BREAK = new Set(["\u00A0", "\u202F"]);

export function lintEntry(audience: Audience, entry: StringEntry): CopyFinding[] {
  const text = ADDRESSES.reduce(
    (t, address) => t.replace(address, STAND_IN),
    entry.text.replace(PLACEHOLDER, STAND_IN),
  );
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
      if (exact.test(m[0])) continue;
      out.push({ rule: "product-name", match: m[0], message: `write the product's name exactly: "${name}" (T47)` });
    }
  }
  return out;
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
    for (const pattern of [TU, T_ELIDED]) {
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
