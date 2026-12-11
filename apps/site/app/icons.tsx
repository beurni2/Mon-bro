// The outline icons W03 and the not-found page use, as handoff 3's part 3 draws them
// (design/reference/claude-design/handoff-3/part-3/editable, F12 to F15): 24-point, stroked in the
// text's colour, hidden from assistive technology since the words beside them say it all.
const PATHS = {
  check: "m4 12 5 5L20 6",
  shop: "M4 8l2-5h12l2 5v3H4Z M5 12v9h14v-9 M9 20v-6h6v6",
  search: "M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z",
  pin: "M19 10c0 5-7 11-7 11s-7-6-7-11a7 7 0 0 1 14 0Z M14 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
  photo: "M3 4h18v16H3Z M4 17l6-6 4 4 3-3 4 4 M16 8h.01",
  tag: "M3 3h9l9 9-9 9-9-9Z M8 8h.01",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z M12 6v6l4 2",
  receipt: "M5 3h14v18l-3-2-4 2-4-2-3 2Z M8 8h8 M8 12h5",
  info: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z M12 11v6 M12 7v.1",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { readonly name: IconName }) {
  return (
    <svg
      className="icon"
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
