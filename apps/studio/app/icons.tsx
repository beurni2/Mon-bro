// Studio's pictograms, from handoff 0's icon set as handoffs 1, 2 and 4's frames draw them: 24-point
// strokes in the text's colour, beside a word that says the same, so they're hidden from assistive
// technology.
const PATHS = {
  check: "m4 12 5 5L20 6",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z M12 6v6l4 2",
  warning: "m12 3 10 18H2Z M12 9v5 M12 17v.1",
  lock: "M4 10h16v11H4Z M8 10V7a4 4 0 1 1 8 0v3",
  chevron: "m9 5 7 7-7 7",
  photo: "M3 4h18v16H3Z M4 17l6-6 4 4 3-3 4 4 M16 8h.01",
  copy: "M8 7h12v14H8Z M16 4V2H4v14h2",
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
