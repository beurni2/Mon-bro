// The founder's tokens (packages/design-tokens, from design/reference/brand/tokens/mon_bro.json),
// and the few values handoff 0's and 1's sheets add on top of them: hairlines in forest at low
// opacity, the 12/16 tab label (KD14, settled by sheet 11), the 22-point icons.
import { tokens } from "@monbro/design-tokens";

export const color = tokens.color;

/** Handoff 0's and 1's style.css: borders are forest at a low alpha, never a new colour. */
export const hairline = {
  card: "#14533C38",
  bar: "#14533C30",
  row: "#14533C24",
  /** A rule inside a forest card (B24's « Payé au comptoir »): cream at a low alpha. */
  onForest: `${tokens.color.cream}40`,
} as const;

/** The founder's mockups of 29 December 2026: what counts most stands on forest at a low alpha, never on sunshine, which
 * is for the best price (ADR-086) and, on Accueil, the next one (ADR-106). */
export const ground = { panel: "#14533C17", bar: "#14533C24" } as const;

export const font = {
  regular: "SourceSans3_400Regular",
  semibold: "SourceSans3_600SemiBold",
  bold: "SourceSans3_700Bold",
} as const;

export const type = {
  /** The one price of a page: the founder's mockups of 29 December 2026 (ADR-086). */
  price: { fontSize: 40, lineHeight: 46 },
  amount: tokens.type.amount,
  title: tokens.type.title,
  section: tokens.type.section,
  body: tokens.type.body,
  secondary: tokens.type.secondary,
  tab: { fontSize: 12, lineHeight: 16 },
} as const;

export const radius = tokens.radius;
export const touch = tokens.touchTarget;
