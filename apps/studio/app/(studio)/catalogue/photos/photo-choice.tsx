// An approved image offered as a choice (cat §4.1, §4.3; T71): the editor's image field
// (../produits/[id]/modifier/image-field.tsx) and a withdrawal's replacement (./[id]/retirer/flow.tsx), as part 7's
// F59, F55 and R06 draw them. Its words on one line; its smallest derivative from the storage origin
// alone, whole on the neutral ground, with its French alt text, or the labelled box. A plain `img`, as
// the library's squares (./photo-square.tsx).
import { kindWords, type PhotoChoice } from "../../../../src/photos.ts";
import { t } from "../../../../src/strings.ts";
import { Icon } from "../../../icons.tsx";

/** "img_telesahel_43ts · exacte · Télésahel 43TS": its id, its kind, and the entry it's exact for or
 * shows, when Studio has read it. */
export function choiceLine({ id, kind, entry }: Pick<PhotoChoice, "id" | "kind" | "entry">): string {
  const named = t("photos.choice.line", { kind: id, entry: kindWords(kind) });
  return entry === null ? named : t("photos.choice.line", { kind: named, entry });
}

export function ChoiceImage({ choice, size }: { readonly choice: Pick<PhotoChoice, "thumb">; readonly size: number }) {
  return choice.thumb === null ? (
    <span className="thumb" aria-hidden="true">
      <Icon name="photo" />
    </span>
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="choicethumb"
      src={choice.thumb.url}
      alt={choice.thumb.alt}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
    />
  );
}
