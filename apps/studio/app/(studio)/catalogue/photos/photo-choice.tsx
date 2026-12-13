// An approved image offered as a choice (cat §4.1, §4.3; T71): the editor's image field
// (../produits/[id]/flow.tsx) and a revocation's replacement (./[id]/retirer/flow.tsx), built from
// F25's components. Its smallest derivative from the storage origin alone, whole on the neutral
// ground, with its French alt text, or the labelled box; its id; its kind and the entry it's exact
// for or shows. A plain `img`, as the library's squares (./photo-square.tsx).
import { kindWords, type PhotoChoice } from "../../../../src/photos.ts";
import { t } from "../../../../src/strings.ts";
import { Icon } from "../../../icons.tsx";

export function ChoiceWords({ choice }: { readonly choice: PhotoChoice }) {
  return (
    <>
      {choice.thumb === null ? (
        <span className="thumb" aria-hidden="true">
          <Icon name="photo" />
        </span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className="choicethumb"
          src={choice.thumb.url}
          alt={choice.thumb.alt}
          width={64}
          height={64}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
        />
      )}
      <span>
        <span className="strong block code">{choice.id}</span>
        <span className="secondary block">
          {choice.entry === null
            ? kindWords(choice.kind)
            : t("photos.choice.line", { kind: kindWords(choice.kind), entry: choice.entry })}
        </span>
      </span>
    </>
  );
}
