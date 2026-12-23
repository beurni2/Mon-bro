// An image's square, on the library's cards (F25) and an image's page (F26): an approved image's
// public derivative, from the storage origin alone (src/photos.ts pickPhoto), with its French alt
// text and its kind, "exacte" or "représentative" (T71); any other image, or one whose derivatives
// aren't made yet, the labelled box F25 draws ("Photo du catalogue", its kind once known, "Visuel non
// disponible"), never an image. A plain `img`: Next's image optimizer would fetch and cache it on
// Studio's server, and Studio sends nothing elsewhere than the one origin its CSP names. The entry
// editor's image field shows the version's image in the same figure (part 7's F59).
import { cardSquare, kindWords, type Photo, type PhotoKind } from "../../../../src/photos.ts";
import { t } from "../../../../src/strings.ts";
import { Icon } from "../../../icons.tsx";

/** A derivative whole in its square, at its own size or a smaller one. */
export function SquareImage({
  square,
  alt,
  size = square.side,
}: {
  readonly square: { readonly url: string; readonly side: number };
  readonly alt: string;
  readonly size?: number;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={size < square.side ? "square-image" : undefined}
      src={square.url}
      alt={alt}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
    />
  );
}

/** A derivative whole in its square, its kind under it. */
export function SquareFigure({
  square,
  alt,
  kind,
}: {
  readonly square: { readonly url: string; readonly side: number };
  readonly alt: string;
  readonly kind: PhotoKind;
}) {
  return (
    <figure className="photosquare">
      <SquareImage square={square} alt={alt} />
      <figcaption>
        <span className="imagekind">{kindWords(kind)}</span>
      </figcaption>
    </figure>
  );
}

export function PhotoSquare({ photo }: { readonly photo: Photo }) {
  const square = cardSquare(photo);
  if (square !== null && photo.alt !== null && photo.kind !== null) {
    return <SquareFigure square={square} alt={photo.alt} kind={photo.kind} />;
  }
  return (
    <div className="catalogphoto">
      <Icon name="photo" />
      <span>{t("photos.square.title")}</span>
      {photo.kind === null ? null : <span className="imagekind">{kindWords(photo.kind)}</span>}
      <span className="missingcaption">
        {photo.state === "approved" && !photo.withheld ? t("photos.square.preparing") : t("photos.square.missing")}
      </span>
    </div>
  );
}
