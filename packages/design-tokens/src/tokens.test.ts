import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { tokens } from "../generated/tokens.ts";
import { camel, cssFontList, cssVariable, parseBrand, renderCss, renderTypeScript, SOURCE } from "./render.ts";

const pkg = join(dirname(fileURLToPath(import.meta.url)), "..");
const root = join(pkg, "..", "..");
const json = readFileSync(join(root, SOURCE), "utf8");
const raw = JSON.parse(json) as Record<string, unknown>;
const brand = parseBrand(json);
const css = readFileSync(join(pkg, "generated", "tokens.css"), "utf8");

/** Every `--name: value;` in a stylesheet. */
function declarations(sheet: string): Map<string, string> {
  return new Map([...sheet.matchAll(/(--[\w-]+):\s*([^;]+);/gu)].map((m) => [m[1] ?? "", (m[2] ?? "").trim()]));
}

const ours = declarations(css);

describe("the committed files are what the generator writes now", () => {
  it("generated/tokens.ts", () => {
    expect(readFileSync(join(pkg, "generated", "tokens.ts"), "utf8")).toBe(renderTypeScript(brand));
  });
  it("generated/tokens.css", () => {
    expect(css).toBe(renderCss(brand));
  });
});

describe("every value equals the founder's JSON (brand V1)", () => {
  const color = raw["color"] as Record<string, string>;
  const type = raw["type_px"] as Record<string, [number, number]>;
  const radius = raw["radius_px"] as Record<string, number>;
  const font = raw["font"] as { ui: string; prices: string };
  const space = raw["space_px"] as number[];

  it("holds exactly the founder's colours", () => {
    expect(Object.keys(tokens.color)).toEqual(Object.keys(color).map(camel));
    for (const [name, value] of Object.entries(color)) {
      expect(tokens.color[camel(name) as keyof typeof tokens.color]).toBe(value);
      expect(ours.get(cssVariable(name))).toBe(value);
    }
  });

  it("holds the type scale, sizes and line heights in pixels", () => {
    expect(Object.keys(tokens.type)).toEqual(Object.keys(type).map(camel));
    for (const [name, [size, line]] of Object.entries(type)) {
      expect(tokens.type[camel(name) as keyof typeof tokens.type]).toEqual({ fontSize: size, lineHeight: line });
      expect(ours.get(cssVariable("type", name, "size"))).toBe(`${String(size)}px`);
      expect(ours.get(cssVariable("type", name, "line-height"))).toBe(`${String(line)}px`);
    }
  });

  it("holds the spacing scale, the radii and the touch target", () => {
    expect(tokens.space).toEqual(space);
    space.forEach((value, i) => {
      expect(ours.get(cssVariable("space", String(i + 1)))).toBe(`${String(value)}px`);
    });
    expect(ours.has(cssVariable("space", String(space.length + 1)))).toBe(false);
    expect(Object.keys(tokens.radius)).toEqual(Object.keys(radius).map(camel));
    for (const [name, value] of Object.entries(radius)) {
      expect(tokens.radius[camel(name) as keyof typeof tokens.radius]).toBe(value);
      expect(ours.get(cssVariable("radius", name))).toBe(`${String(value)}px`);
    }
    expect(tokens.touchTarget).toBe(raw["touch_target_px"]);
    expect(ours.get(cssVariable("touch-target"))).toBe(`${String(raw["touch_target_px"])}px`);
  });

  it("holds the fonts, the name and the edition", () => {
    expect(tokens.font).toEqual(font);
    expect(ours.get(cssVariable("font", "ui"))).toBe(cssFontList(font.ui));
    expect(cssFontList(font.ui).replaceAll('"', "")).toBe(font.ui);
    expect(ours.get(cssVariable("font", "prices"))).toBe(font.prices);
    expect(css).toContain(`.mon_bro-price { font-variant-numeric: ${font.prices}; }`);
    expect([tokens.name, tokens.edition]).toEqual([raw["name"], raw["edition"]]);
  });

  it("has no CSS variable the JSON doesn't give", () => {
    const expected =
      Object.keys(color).length + 2 + 2 * Object.keys(type).length + space.length + Object.keys(radius).length + 1;
    expect(ours.size).toBe(expected);
  });

  it("agrees with every declaration in the founder's own mon_bro.css", () => {
    const founders = declarations(readFileSync(join(root, "design/reference/brand/tokens/mon_bro.css"), "utf8"));
    expect(founders.size).toBeGreaterThan(0);
    for (const [name, value] of founders) expect([name, ours.get(name)]).toEqual([name, value]);
  });
});

describe("a brand file this renderer doesn't know fails", () => {
  const changed = (edit: (data: Record<string, unknown>) => void) => {
    const data = JSON.parse(json) as Record<string, unknown>;
    edit(data);
    return () => parseBrand(JSON.stringify(data));
  };

  it.each([
    ["a new top-level key", (d: Record<string, unknown>) => (d["shadow"] = {})],
    ["a missing key", (d: Record<string, unknown>) => delete d["radius_px"]],
    [
      "a colour that isn't #RRGGBB",
      (d: Record<string, unknown>) => ((d["color"] as Record<string, string>)["ink"] = "red"),
    ],
    [
      "a type size that isn't a pair",
      (d: Record<string, unknown>) => ((d["type_px"] as Record<string, unknown>)["body"] = [16]),
    ],
    ["a space that isn't whole pixels", (d: Record<string, unknown>) => (d["space_px"] = [4, 8.5])],
    ["a new font key", (d: Record<string, unknown>) => ((d["font"] as Record<string, string>)["mono"] = "x")],
  ])("%s", (_, edit) => {
    expect(changed(edit)).toThrow(SOURCE);
  });
});
