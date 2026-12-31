// The founder's share template for a Plan d'offre (design/reference/brand/templates/Mon_Bro_Share_Offering_Plan.svg),
// 1 200 by 630, filled from src/plan-image.ts: its cream, its forest panel, its one amount on sunshine. next/og
// lays it out from these inline styles alone: flex boxes, no class, no variable.
import type { CSSProperties } from "react";

import { tokens } from "@monbro/design-tokens";

import type { PlanImage } from "../../../../src/plan-image.ts";
import { FONTS, LINE, SIZE, wide } from "../../../../src/share-image.ts";
import { t } from "../../../../src/strings.ts";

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

/** The words over and under the amount: closer to it where there are both, which the panel's height just holds. */
const small = (panel: PlanImage["panel"]): CSSProperties =>
  panel.struck === null ? { fontSize: 29 } : { fontSize: 28, lineHeight: 1.15 };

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
        fontFamily: FONTS,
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
          {/* As on the page: the first price struck out over the price, and which price it is under it. */}
          {panel.struck === null ? (
            panel.label === null ? null : (
              <div style={small(panel)}>{panel.label}</div>
            )
          ) : (
            <div style={{ display: "flex", ...small(panel) }}>
              <div style={{ whiteSpace: "pre" }}>{`${t("plan.starting")} `}</div>
              <div style={{ textDecoration: "line-through" }}>{panel.struck}</div>
            </div>
          )}
          <div
            style={{
              whiteSpace: "nowrap",
              fontSize: mainSize(panel),
              fontWeight: 700,
              lineHeight: panel.struck === null ? 1.1 : 1.05,
              color: sunshine,
            }}
          >
            {panel.main}
          </div>
          {panel.struck === null || panel.label === null ? null : <div style={small(panel)}>{panel.label}</div>}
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
