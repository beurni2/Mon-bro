// Studio's pictograms, as handoff 1's frames draw them (Claude Design's
// Mon_Bro_Design_Handoff_1.zip: editable/F46-s01-connexion.html and F47-s01-bureau.html, and the
// clock of F07-b02-renvoi-en-attente.html's waiting resend, and the warning of
// F49-s01-desactiver.html; and handoff 2's F47-s14-reserve-aux-administrateurs.html for the lock,
// F38-s03-file-filtree.html for the filter and the chevron, F39-s03-motif-d-ouverture.html for the
// document, F42-s03-refuser.html for the information; and handoff 0's F05-b15-plans-d-offre.html for
// the missing photo; and handoff 3's F16-s02-catalogue.html for the magnifier; and handoff 4's part 2,
// F13-s13-ia-vue-d-ensemble-vide.html, for an empty list, and its part 8, F12-S04-dossier.html, for
// "Copier"; they use handoff 0's icon set): 24-point strokes in the text's colour, beside a word that says the same, so they're
// hidden from assistive technology.
/** Three lines, each with its dot: the catalog's pictogram, and an empty list's (handoff 4's F13, F16). */
const LINES = "M8 5h13 M8 12h13 M8 19h13 M3 5h.1 M3 12h.1 M3 19h.1";

/** A receipt: Finances' pictogram, and the reviews' (they come from completed purchases; F01 of part 8). */
const RECEIPT = "M5 3h14v18l-3-2-4 2-4-2-3 2Z M8 8h8 M8 12h5";

const PATHS = {
  markets: "M19 10c0 5-7 11-7 11s-7-6-7-11a7 7 0 0 1 14 0Z M14 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
  catalog: LINES,
  shops: "M4 8l2-5h12l2 5v3H4Z M5 12v9h14v-9 M9 20v-6h6v6",
  requests: "M3 3h9l9 9-9 9-9-9Z M8 8h.01",
  finance: RECEIPT,
  disputes: "M5 2h9l5 5v15H5Z M14 2v6h5 M8 13h8 M8 17h6",
  settings: "M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  check: "m4 12 5 5L20 6",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z M12 6v6l4 2",
  warning: "m12 3 10 18H2Z M12 9v5 M12 17v.1",
  lock: "M4 10h16v11H4Z M8 10V7a4 4 0 1 1 8 0v3",
  document: "M5 2h9l5 5v15H5Z M14 2v6h5 M8 13h8 M8 17h6",
  filter: "M3 5h18l-7 8v7l-4-2v-5Z",
  chevron: "m9 5 7 7-7 7",
  info: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z M12 11v6 M12 7v.1",
  photo: "M3 4h18v16H3Z M4 17l6-6 4 4 3-3 4 4 M16 8h.01",
  search: "M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z",
  list: LINES,
  receipt: RECEIPT,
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
