// The founder's share template for a Plan d'achat (design/reference/brand/templates/Mon_Bro_Share_Buying_Plan.svg),
// 1 200 by 630, filled from src/buying-plan-image.ts: its cream, its pale coral panel, its one amount in forest. next/og
// lays it out from these inline styles alone: flex boxes, no class, no variable.
import type { CSSProperties } from "react";

import { tokens } from "@monbro/design-tokens";

import type { BuyingPlanImage } from "../../../../src/buying-plan-image.ts";
import { FONTS, LINE, productSize, SIZE } from "../../../../src/share-image.ts";

const { forest, cream, ink, coralSoft } = tokens.color;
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

export function Card({ image, wordmark }: { readonly image: BuyingPlanImage; readonly wordmark: string }) {
  const { head, product, facts, creator, label, amount, counts, foot } = image;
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
      <div style={{ ...at(124, 254), flexDirection: "column", justifyContent: "flex-end" }}>
        <div style={{ fontSize: 32, fontWeight: 700, color: forest }}>{head}</div>
        <div style={{ display: "block", ...productSize(product), fontWeight: 700, lineHeight: 1.14 }}>{product}</div>
        {facts === null ? null : <div style={{ fontSize: 30, fontWeight: 700 }}>{facts}</div>}
        <div style={{ ...LINE, width: WIDTH, fontSize: 32 }}>{creator}</div>
      </div>
      <div
        style={{
          ...at(402, 146),
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 32px",
          borderRadius: 24,
          background: coralSoft,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 30 }}>{label}</div>
          <div
            style={{
              whiteSpace: "nowrap",
              fontSize: amount.length > 13 ? 60 : 68,
              fontWeight: 700,
              lineHeight: 1.1,
              color: forest,
            }}
          >
            {amount}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 32, fontWeight: 700, lineHeight: 1.45 }}>
          {counts.map((line) => (
            <div key={line} style={{ whiteSpace: "nowrap" }}>
              {line}
            </div>
          ))}
        </div>
      </div>
      <div style={{ ...at(566, 40), fontSize: 27, whiteSpace: "nowrap" }}>{foot}</div>
    </div>
  );
}
