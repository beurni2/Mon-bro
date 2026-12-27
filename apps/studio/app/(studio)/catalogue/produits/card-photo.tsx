// The photograph on a public card, as the page that publishes it previews it (cat §3.2; T71): the
// approved image's 320-pixel derivative, with its French alt text and its label, or « Pas de photo »
// where the app shows its missing-photo state (FQ19, FQ56). Studio's content policy lets an image load
// from the project's storage alone (src/headers.ts), so a card naming another address shows its words.
import { cardImage, type Card } from "../../../../src/entries.ts";
import { t } from "../../../../src/strings.ts";
import { Icon } from "../../../icons.tsx";
import { SquareImage } from "../photos/photo-square.tsx";

export function CardPhoto({ image }: { readonly image: Card["image"] }) {
  const shown = cardImage(image);
  if (shown === null) {
    return (
      <div className="catalogphoto compact">
        <Icon name="photo" />
        <span>{t("catalog.entries.photo.missing")}</span>
      </div>
    );
  }
  return (
    <div className="cardphoto">
      <SquareImage square={shown} alt={shown.alt} />
      <span className="secondary">{t(`catalog.entries.photo.kind.${shown.kind}`)}</span>
    </div>
  );
}
