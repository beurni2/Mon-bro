// The catalog's text (spec §6, §26; docs/plans/stage-1-catalog.md): the folded forms the database
// stores and compares, a variant's equivalence key, its label and its search text. Pure, so the seed's
// stored forms can be checked against them (tests/src/catalog/seed.test.ts).

/** A pack's size as the contract has it (PackSize): 25 in "25 kg". */
export interface PackSize {
  readonly value: number;
  readonly unit: "g" | "kg" | "ml" | "l";
}

/** What one saleable unit holds (the contract's Pack). */
export interface Pack {
  readonly count: number;
  readonly container?: string;
  readonly size?: PackSize;
}

/** One specification (the contract's Spec). */
export interface Spec {
  readonly key: string;
  readonly label: string;
  readonly value: string;
}

/** What makes a variant (a proposal's fields, or a variant's own). */
export interface VariantFacts {
  readonly productName: string;
  readonly brand?: string | undefined;
  readonly grade?: string | undefined;
  readonly pack: Pack;
  readonly specs: readonly Spec[];
}

// Letters NFD doesn't take apart, each as the letters it's read as.
const LIGATURES: Readonly<Record<string, string>> = { œ: "oe", æ: "ae", ß: "ss", ø: "o", đ: "d", ł: "l" };

/**
 * Text as the catalog compares it: no accents and no case, every run of anything but a letter or a
 * digit one space, none at either end ("Patte d’Oie" is "patte d oie", "Riz parfumé" "riz parfume").
 */
export function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/[œæßøđł]/gu, (letter) => LIGATURES[letter] ?? letter)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/gu, " ")
    .trim();
}

/** A number's plain decimal writing, with no exponent: 0.0000001 is "0.0000001", 1e21 "1000000000000000000000". */
export function decimalText(value: number): string {
  if (!Number.isFinite(value) || value < 0) throw new Error("catalog-text: a size is a positive number");
  const plain = String(value);
  if (!/e/iu.test(plain)) return plain;
  const [mantissa = "", exponentText = "0"] = plain.toLowerCase().split("e");
  const exponent = Number(exponentText);
  const [whole = "", fraction = ""] = mantissa.split(".");
  const digits = whole + fraction;
  const point = whole.length + exponent;
  if (point <= 0) return `0.${"0".repeat(-point)}${digits}`.replace(/\.?0+$/u, "");
  if (point >= digits.length) return digits + "0".repeat(point - digits.length);
  return `${digits.slice(0, point)}.${digits.slice(point)}`;
}

/** `text` (a plain decimal) times 1000, as a plain decimal with no leading or trailing zero. */
function thousandTimes(text: string): string {
  const [whole = "", fraction = ""] = text.split(".");
  const padded = fraction.padEnd(3, "0");
  const moved = `${whole}${padded.slice(0, 3)}${padded.length > 3 ? `.${padded.slice(3)}` : ""}`;
  return trimmed(moved);
}

/** A plain decimal without leading zeros before its point or trailing zeros after it. */
function trimmed(text: string): string {
  const [whole = "", fraction = ""] = text.split(".");
  const integer = whole.replace(/^0+(?=\d)/u, "");
  const decimals = fraction.replace(/0+$/u, "");
  return decimals === "" ? integer : `${integer}.${decimals}`;
}

/** A size in its base unit, grams or millilitres, as the key compares it: 0.75 l is "ml:750". */
export function baseSize(size: PackSize): string {
  const plain = trimmed(decimalText(size.value));
  if (size.unit === "kg") return `g:${thousandTimes(plain)}`;
  if (size.unit === "l") return `ml:${thousandTimes(plain)}`;
  return `${size.unit}:${plain}`;
}

/**
 * The variant's equivalence key (spec §26): the folded product name, brand and grade, the pack's
 * count, its size in base units, and the specs' keys with their folded values, in key order. The
 * container's name isn't in it (a "sac" and a "carton" of 25 kg are one pack), nor the category; a
 * 25 kg bag and five 5 kg bags are two (spec §6).
 */
export function equivalenceKey(facts: VariantFacts): string {
  const specs = [...facts.specs]
    .map((spec) => [spec.key, fold(spec.value)] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return JSON.stringify([
    fold(facts.productName),
    fold(facts.brand ?? ""),
    fold(facts.grade ?? ""),
    facts.pack.count,
    facts.pack.size === undefined ? "" : baseSize(facts.pack.size),
    specs,
  ]);
}

const NARROW = " ";
const UNITS: Readonly<Record<PackSize["unit"], string>> = { g: "g", kg: "kg", ml: "ml", l: "L" };

/** A size as French writes it: "25 kg", "0,75 L", "1 000 g" (a narrow no-break space between thousands). */
export function sizeText(size: PackSize): string {
  const [whole = "", fraction = ""] = trimmed(decimalText(size.value)).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/gu, NARROW);
  return `${grouped}${fraction === "" ? "" : `,${fraction}`} ${UNITS[size.unit]}`;
}

/** The pack as the label writes it, or nothing for a single unit with no name and no size. */
export function packText(pack: Pack): string | undefined {
  const amount = pack.size === undefined ? undefined : sizeText(pack.size);
  const counted =
    pack.count > 1 ? (amount === undefined ? String(pack.count) : `${String(pack.count)} × ${amount}`) : amount;
  if (pack.container !== undefined) return counted === undefined ? pack.container : `${pack.container} de ${counted}`;
  if (counted === undefined) return undefined;
  return pack.count > 1 && amount === undefined ? `lot de ${counted}` : counted;
}

/** A spec as the label writes it: its label with a small first letter, then its value ("taille M"). */
function specText(spec: Spec): string {
  return `${spec.label.charAt(0).toLocaleLowerCase("fr")}${spec.label.slice(1)} ${spec.value}`;
}

/**
 * The label every price shows (the contract's Variant.label): the product, its brand or grade, its
 * pack, then each spec, joined by " · " ("Riz parfumé · Marque du Marché · sac de 25 kg").
 */
export function variantLabel(facts: VariantFacts): string {
  const parts = [facts.productName, facts.brand ?? facts.grade, packText(facts.pack), ...facts.specs.map(specText)];
  return parts.filter((part): part is string => part !== undefined && part !== "").join(" · ");
}

/**
 * What a search reads (searchVariants): the folded label, product, brand, grade, container and
 * specs, with the size written also without its space ("25kg"), each word once, in order.
 */
export function searchText(facts: VariantFacts, label: string): string {
  const size = facts.pack.size;
  const compact = size === undefined ? "" : `${decimalText(size.value)}${size.unit}`;
  const words = fold(
    [
      label,
      facts.productName,
      facts.brand ?? "",
      facts.grade ?? "",
      facts.pack.container ?? "",
      ...facts.specs.flatMap((spec) => [spec.label, spec.value]),
      compact,
    ].join(" "),
  ).split(" ");
  return [...new Set(words.filter((word) => word !== ""))].join(" ");
}

/** The words of a search (searchVariants' `q`), folded, each once. */
export function searchWords(query: string): string[] {
  return [
    ...new Set(
      fold(query)
        .split(" ")
        .filter((word) => word !== ""),
    ),
  ];
}
