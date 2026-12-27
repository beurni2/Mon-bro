// The founder's share template for a Plan d'offre (design/reference/brand/templates/Mon_Bro_Share_Offering_Plan.svg),
// 1 200 by 630, filled from src/plan-image.ts: its cream, its forest panel, its one amount on sunshine. next/og
// lays it out from these inline styles alone: flex boxes, no class, no variable.
import type { CSSProperties } from "react";

import { tokens } from "@monbro/design-tokens";

import type { PlanImage } from "../../../../src/plan-image.ts";

export const SIZE = { width: 1200, height: 630 } as const;
export const FONT = "Source Sans 3";
/** The same font's other letters, each group a file apart. */
export const FONT_MORE = ["Source Sans 3 Ext", "Source Sans 3 Accents"] as const;

const { forest, cream, ink, sunshine } = tokens.color;
const MARGIN = 68;
const WIDTH = SIZE.width - 2 * MARGIN;

const at = (top: number, height: number): CSSProperties => ({
  position: "absolute",
  left: MARGIN,
  top,
  width: WIDTH,
  height,
  display: "flex",
});
/** One line, cut with "…" where it's longer than its place. */
const LINE: CSSProperties = { display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };

/** Roughly how wide a name is at a size of one: a capital takes more than a small letter. */
const wide = (name: string): number => name.length * 0.5 + (name.match(/[\p{Lu}\p{N}]/gu)?.length ?? 0) * 0.12;

/** A name whole, on as few lines as it can be: the catalog's longest, 120 characters, takes three. */
export function nameSize(name: string): { readonly fontSize: number; readonly lineClamp: number } {
  const [size] = [
    { fontSize: 60, lineClamp: 1, holds: 17 },
    { fontSize: 46, lineClamp: 2, holds: 40 },
  ].filter(({ holds }) => wide(name) <= holds);
  return size === undefined ? { fontSize: 34, lineClamp: 3 } : { fontSize: size.fontSize, lineClamp: size.lineClamp };
}

/** The panel's large words, smaller where they're long, so that its lines keep their place. */
function mainSize({ main, amount }: PlanImage["panel"]): number {
  if (amount) return main.length > 13 ? 60 : 72;
  return main.length > 22 ? 40 : 52;
}

export function Card({ image, wordmark }: { readonly image: PlanImage; readonly wordmark: string }) {
  const { head, product, facts, shop, zone, panel, foot } = image;
  return (
    <div
      style={{
        ...SIZE,
        display: "flex",
        position: "relative",
        background: cream,
        color: ink,
        fontFamily: [FONT, ...FONT_MORE].join(", "),
      }}
    >
      {/* next/og draws it: no browser ever loads this address. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={wordmark} alt="" width={280} height={56} style={{ position: "absolute", left: MARGIN, top: 48 }} />
      <div style={{ ...at(116, 232), flexDirection: "column", justifyContent: "flex-end" }}>
        <div style={{ fontSize: 32, fontWeight: 700, color: forest }}>{head}</div>
        <div style={{ display: "block", ...nameSize(product), fontWeight: 700, lineHeight: 1.14 }}>{product}</div>
        {facts === null ? null : <div style={{ fontSize: 30, fontWeight: 700 }}>{facts}</div>}
        {/* A long name gives way to its zone. */}
        <div style={{ display: "flex", width: WIDTH, fontSize: 32 }}>
          <div style={LINE}>{shop}</div>
          <div style={{ ...LINE, flexShrink: 0, maxWidth: 640, whiteSpace: "pre" }}>{` · ${zone}`}</div>
        </div>
      </div>
      <div
        style={{
          ...at(372, 170),
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 32px",
          borderRadius: 24,
          background: forest,
          color: cream,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column" }}>
          {panel.label === null ? null : <div style={{ fontSize: 29 }}>{panel.label}</div>}
          <div
            style={{
              whiteSpace: "nowrap",
              fontSize: mainSize(panel),
              fontWeight: 700,
              lineHeight: 1.1,
              color: sunshine,
            }}
          >
            {panel.main}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 30, fontWeight: 700, lineHeight: 1.45 }}>
          {panel.lines.map((line) => (
            <div key={line} style={{ whiteSpace: "nowrap" }}>
              {line}
            </div>
          ))}
        </div>
      </div>
      <div style={{ ...at(560, 40), fontSize: 27, whiteSpace: "nowrap" }}>{foot}</div>
    </div>
  );
}
