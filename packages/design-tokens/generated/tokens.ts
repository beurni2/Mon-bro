// Generated from design/reference/brand/tokens/mon_bro.json by packages/design-tokens/scripts/generate.ts.
// Don't edit: change the founder's file (only a brand revision the founder delivers), then run pnpm --filter @monbro/design-tokens tokens:generate.

export const tokens = {
  name: "Mon Bro",
  edition: "V1",
  color: {
    forest: "#14533C",
    sunshine: "#FFD447",
    cream: "#FAF8F2",
    surface: "#FFFEFA",
    ink: "#172D25",
    secondary: "#4C6255",
    sunshineSoft: "#FFF0BD",
    coral: "#E05C48",
    coralSoft: "#FBE0D6",
    critical: "#9D3024",
    control: "#718577",
  },
  font: {
    ui: "Source Sans 3, system-ui, sans-serif",
    prices: "tabular-nums",
  },
  type: {
    amount: { fontSize: 32, lineHeight: 38 },
    title: { fontSize: 28, lineHeight: 34 },
    section: { fontSize: 20, lineHeight: 26 },
    body: { fontSize: 16, lineHeight: 24 },
    secondary: { fontSize: 14, lineHeight: 20 },
  },
  space: [4, 8, 12, 16, 20, 24, 32, 48],
  radius: {
    control: 12,
    card: 16,
  },
  touchTarget: 48,
} as const;
