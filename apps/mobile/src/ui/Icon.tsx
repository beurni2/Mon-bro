// The outline pictograms Claude Design drew for handoffs 0 and 1 (24-unit grid, 1.8 stroke, round
// caps), copied path for path from design/reference/claude-design/handoff-0/editable/
// C18-11-navigation.html and C19-12-retours-detat.html, handoff-1/editable/F05 to F09, and
// handoff-2/editable/F12 and F17 (the forward chevron and the receipt), and handoff-1/editable/F22
// and F23 (the document), and handoff-1/editable/F33 (the product's missing photo), and
// handoff-3/part-1/editable/F13 (the plus of "Ajouter des zones à cette recherche"), and handoff 4's
// part 1 F10 (the microphone, B05 / Micro; the export the founder uploaded on 19 December, brought
// into design/reference/claude-design/ by `app/st2a-handoff-4-export`), and handoff 4's part 3's
// three proposals, which the founder approved on 20 December 2026: refresh and message from its
// proposed-icons/ (design/reference/claude-design/handoff-4/part-3/proposed-icons/), sort from its
// F25 and F26 (ux §02: "a consistent outline"), and handoff 6's heart (its proposed-icons/), which the founder
// approved on 24 December 2026: outlined, or filled once something is kept (B26); and the four the founder's own
// mockups of the Plans d'offre show (29 December 2026, ADR-086), in this same outline.
// Decorative: the words beside each icon carry the meaning (T49).
import Svg, { Path } from "react-native-svg";

export const ICONS = {
  back: "m14 5-7 7 7 7",
  forward: "m9 5 7 7-7 7",
  check: "m4 12 5 5L20 6",
  lock: "M4 10h16v11H4Z M8 10V7a4 4 0 1 1 8 0v3",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z M12 6v6l4 2",
  info: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z M12 11v6 M12 7v.1",
  home: "m3 10 9-7 9 7v10h-6v-6H9v6H3Z",
  search: "M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z",
  tag: "M3 3h9l9 9-9 9-9-9Z M8 8h.01",
  person: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z M4 21a8 8 0 0 1 16 0",
  pin: "M19 10c0 5-7 11-7 11s-7-6-7-11a7 7 0 0 1 14 0Z M14 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
  list: "M8 5h13 M8 12h13 M8 19h13 M3 5h.1 M3 12h.1 M3 19h.1",
  bag: "M4 8h16l-1 13H5Z M8 9V7a4 4 0 0 1 8 0v2",
  shop: "M4 8l2-5h12l2 5v3H4Z M5 12v9h14v-9 M9 20v-6h6v6",
  receipt: "M5 3h14v18l-3-2-4 2-4-2-3 2Z M8 8h8 M8 12h5",
  warning: "m12 3 10 18H2Z M12 9v5 M12 17v.1",
  document: "M5 2h9l5 5v15H5Z M14 2v6h5 M8 13h8 M8 17h6",
  image: "M3 4h18v16H3Z M4 17l6-6 4 4 3-3 4 4 M16 8h.01",
  plus: "M12 4v16 M4 12h16",
  mic: "M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0Z M5 11v1a7 7 0 0 0 14 0v-1 M12 19v3 M8 22h8",
  offline: "m3 3 18 18 M2 9c2-2 4-3 7-3 M12 6c4 0 7 1 10 3 M5 13c2-2 6-3 9-2 M9 17c2-2 5-2 7 0 M12 20h.1",
  // « Réessayer » (part 3's F04, F08, F11, F15, F16, F22, F23, F26, F34, F38).
  refresh: "M20 8a8 8 0 1 0 .1 8 M20 3v5h-5",
  // « Poser une question privée » (part 3's F30).
  message: "M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H9l-6 4V5a1 1 0 0 1 1-1Z",
  // The order of the offers (part 3's F25, F26).
  sort: "M8 4v16l-3-3 M16 20V4l3 3",
  // A favourite (handoff 6's F03, F11).
  heart: "M12 20.4 4.5 13C.8 9.2 3 4.5 6.8 4.5c2.1 0 3.9 1.2 5.2 3 1.3-1.8 3.1-3 5.2-3 3.8 0 6 4.7 2.3 8.5Z",
  // « Partager », in the bar at the top.
  share: "M12 15V3 M8 7l4-4 4 4 M8 10H5v11h14V10h-3",
  // The day a plan ends.
  calendar: "M4 5h16v16H4Z M4 10h16 M8 3v4 M16 3v4",
  // What is collected, and when.
  box: "m12 3 8 4.5v9L12 21l-8-4.5v-9Z M4 7.5l8 4.5 8-4.5 M12 12v9",
  // A shop's own voice about its product (ADR-092): play it, stop it.
  play: "M8 5l11 7-11 7Z",
  stop: "M7 7h10v10H7Z",
  // What is paid comes back if the plan doesn't succeed.
  shield: "M12 3l8 3v6c0 4.5-3.2 7.7-8 9-4.8-1.3-8-4.5-8-9V6Z M8.5 12l2.5 2.5 4.5-4.5",
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({
  name,
  size = 22,
  color,
  filled = false,
}: {
  name: IconName;
  size?: number;
  color: string;
  filled?: boolean;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? color : "none"}
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <Path d={ICONS[name]} />
    </Svg>
  );
}
