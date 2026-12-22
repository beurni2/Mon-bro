// The catalog photograph's box, shared by an entry's page (./[id]/flow.tsx) and F22's archive
// (./[id]/archiver/flow.tsx), so neither page's bundle carries the other's.
import { t } from "../../../../src/strings.ts";
import { Icon } from "../../../icons.tsx";

/** The catalog photograph's box, as F16 to F21 draw it: its label, its kind, and "Visuel non
 * disponible" while Studio can't load it; that none is approved (null); or, on a public card without
 * an image, the labelled missing photo the app shows instead ("missing", FQ19, FQ56). */
export function CatalogPhoto({
  kind,
  compact = false,
  square = false,
}: {
  readonly kind: "exact" | "representative" | "placeholder" | "missing" | null;
  readonly compact?: boolean;
  /** Part 7's F59: a square as wide as its card, up to 460 points. */
  readonly square?: boolean;
}) {
  return (
    <div className={`catalogphoto${compact ? " compact" : ""}${square ? " square" : ""}`}>
      <Icon name="photo" />
      {kind === "missing" ? (
        <span>{t("catalog.entries.photo.missing")}</span>
      ) : kind === null ? (
        <span>{t("catalog.entries.photo.none")}</span>
      ) : (
        <>
          <span>{t("catalog.entries.photo.title")}</span>
          <span className="imagekind">{t(`catalog.entries.photo.kind.${kind}`)}</span>
          <span className="missingcaption">{t("catalog.entries.photo.missing")}</span>
        </>
      )}
    </div>
  );
}
