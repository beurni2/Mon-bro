// The outline icons the site's pages use, as handoff 3's part 3 draws them
// (design/reference/claude-design/handoff-3/part-3/editable, F12 to F15): 24-point, stroked in the
// text's colour, hidden from assistive technology since the words beside them say it all.
const PATHS = {
  search: "M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z",
  photo: "M3 4h18v16H3Z M4 17l6-6 4 4 3-3 4 4 M16 8h.01",
  // The app's own (apps/mobile/src/ui/Icon.tsx), from handoff 4's part 3.
  check: "m4 12 5 5L20 6",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z M12 6v6l4 2",
  pin: "M19 10c0 5-7 11-7 11s-7-6-7-11a7 7 0 0 1 14 0Z M14 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
  person: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z M4 21a8 8 0 0 1 16 0",
  calendar: "M4 5h16v16H4Z M4 10h16 M8 3v4 M16 3v4",
  chevron: "m9 5 7 7-7 7",
  bag: "M4 8h16l-1 13H5Z M8 9V7a4 4 0 0 1 8 0v2",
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
