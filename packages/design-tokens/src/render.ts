// Renders the founder's tokens (design/reference/brand/tokens/mon_bro.json, brand V1) as
// TypeScript for the app and CSS variables for the web apps. scripts/generate.ts writes both into
// generated/, and tokens.test.ts checks that every value there equals the founder's JSON.
// A brand revision with a key this file doesn't know fails here, so it's mapped on purpose.

export const SOURCE = "design/reference/brand/tokens/mon_bro.json";

const COMMAND = "pnpm --filter @monbro/design-tokens tokens:generate";

export interface BrandTokens {
  readonly name: string;
  readonly edition: string;
  readonly color: Readonly<Record<string, string>>;
  readonly font: { readonly ui: string; readonly prices: string };
  readonly type_px: Readonly<Record<string, readonly [number, number]>>;
  readonly space_px: readonly number[];
  readonly radius_px: Readonly<Record<string, number>>;
  readonly touch_target_px: number;
}

const TOP_KEYS = ["name", "edition", "color", "font", "type_px", "space_px", "radius_px", "touch_target_px"];
const HEX = /^#[0-9A-F]{6}$/u;
const NAME = /^[a-z]+(?:[-_][a-z]+)*$/u;

/** The founder's JSON, checked for the shape this renderer knows. */
export function parseBrand(content: string): BrandTokens {
  const data: unknown = JSON.parse(content);
  if (!isRecord(data)) throw new Error(`${SOURCE}: not a JSON object`);
  const keys = Object.keys(data);
  if (keys.join() !== TOP_KEYS.join()) {
    throw new Error(`${SOURCE}: expected the keys ${TOP_KEYS.join(", ")}, found ${keys.join(", ")}`);
  }
  const { color, font, type_px, space_px, radius_px } = data;
  if (!isRecord(color) || !Object.entries(color).every(([name, value]) => NAME.test(name) && isHex(value))) {
    throw new Error(`${SOURCE}: color holds named #RRGGBB colours`);
  }
  if (!isRecord(font) || Object.keys(font).join() !== "ui,prices" || !Object.values(font).every(isText)) {
    throw new Error(`${SOURCE}: font holds ui and prices, as text`);
  }
  const isPair = (pair: unknown) => Array.isArray(pair) && pair.length === 2 && pair.every(isPixels);
  if (!isRecord(type_px) || !Object.entries(type_px).every(([name, pair]) => NAME.test(name) && isPair(pair))) {
    throw new Error(`${SOURCE}: type_px holds [size, line height] pairs in pixels`);
  }
  if (!Array.isArray(space_px) || space_px.length === 0 || !space_px.every(isPixels)) {
    throw new Error(`${SOURCE}: space_px is a list of pixels`);
  }
  if (!isRecord(radius_px) || !Object.entries(radius_px).every(([name, value]) => NAME.test(name) && isPixels(value))) {
    throw new Error(`${SOURCE}: radius_px holds named pixels`);
  }
  if (!isPixels(data["touch_target_px"]) || !isText(data["name"]) || !isText(data["edition"])) {
    throw new Error(`${SOURCE}: name, edition or touch_target_px has the wrong type`);
  }
  return data as unknown as BrandTokens;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isHex(value: unknown): boolean {
  return typeof value === "string" && HEX.test(value);
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value !== "";
}

function isPixels(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0;
}

/** "sunshine-soft" → "sunshineSoft". */
export function camel(name: string): string {
  return name.replace(/[-_]([a-z])/gu, (_, c: string) => c.toUpperCase());
}

/** "sunshine-soft" → "--mon_bro-sunshine-soft", as the founder's mon_bro.css names it. */
export function cssVariable(...parts: string[]): string {
  return `--mon_bro-${parts.join("-").replaceAll("_", "-")}`;
}

/** A font list for CSS: each family holding a space is quoted, as mon_bro.css writes it. */
export function cssFontList(list: string): string {
  return list
    .split(",")
    .map((family) => family.trim())
    .map((family) => (/\s/u.test(family) ? `"${family}"` : family))
    .join(", ");
}

function header(comment: string): string {
  return `${comment} Generated from ${SOURCE} by packages/design-tokens/scripts/generate.ts.\n${comment} Don't edit: change the founder's file (only a brand revision the founder delivers), then run ${COMMAND}.\n`;
}

export function renderTypeScript(brand: BrandTokens): string {
  const q = (text: string) => JSON.stringify(text);
  const lines = [
    header("//"),
    "export const tokens = {",
    `  name: ${q(brand.name)},`,
    `  edition: ${q(brand.edition)},`,
    "  color: {",
    ...Object.entries(brand.color).map(([name, value]) => `    ${camel(name)}: ${q(value)},`),
    "  },",
    "  font: {",
    `    ui: ${q(brand.font.ui)},`,
    `    prices: ${q(brand.font.prices)},`,
    "  },",
    "  type: {",
    ...Object.entries(brand.type_px).map(
      ([name, [size, line]]) => `    ${camel(name)}: { fontSize: ${String(size)}, lineHeight: ${String(line)} },`,
    ),
    "  },",
    `  space: [${brand.space_px.join(", ")}],`,
    "  radius: {",
    ...Object.entries(brand.radius_px).map(([name, value]) => `    ${camel(name)}: ${String(value)},`),
    "  },",
    `  touchTarget: ${String(brand.touch_target_px)},`,
    "} as const;",
    "",
  ];
  return lines.join("\n");
}

export function renderCss(brand: BrandTokens): string {
  const px = (value: number) => `${String(value)}px`;
  const lines = [
    header("/*").replace(/^\/\* (.*)$/gmu, "/* $1 */"),
    `/* ${brand.name}, brand ${brand.edition}. */`,
    ":root {",
    ...Object.entries(brand.color).map(([name, value]) => `  ${cssVariable(name)}: ${value};`),
    `  ${cssVariable("font", "ui")}: ${cssFontList(brand.font.ui)};`,
    `  ${cssVariable("font", "prices")}: ${brand.font.prices};`,
    ...Object.entries(brand.type_px).flatMap(([name, [size, line]]) => [
      `  ${cssVariable("type", name, "size")}: ${px(size)};`,
      `  ${cssVariable("type", name, "line-height")}: ${px(line)};`,
    ]),
    ...brand.space_px.map((value, i) => `  ${cssVariable("space", String(i + 1))}: ${px(value)};`),
    ...Object.entries(brand.radius_px).map(([name, value]) => `  ${cssVariable("radius", name)}: ${px(value)};`),
    `  ${cssVariable("touch-target")}: ${px(brand.touch_target_px)};`,
    "}",
    `.mon_bro-price { font-variant-numeric: ${brand.font.prices}; }`,
    "",
  ];
  return lines.join("\n");
}
