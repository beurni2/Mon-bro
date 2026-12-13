// An image's square, on the library's cards (F25) and an image's page (F26): an approved image's
// public derivative, from the storage origin alone (src/photos.ts pickPhoto), with its French alt
// text and its kind, "exacte" or "représentative" (T71); any other image, or one whose derivatives
// aren't made yet, the labelled box F25 draws ("Photo du catalogue", its kind once known, "Visuel non
// disponible"), never an image. A plain `img`: Next's image optimizer would fetch and cache it on
// Studio's server, and Studio sends nothing elsewhere than the one origin its CSP names.
import { cardSquare, kindWords, type Photo } from "../../../../src/photos.ts";
import { t } from "../../../../src/strings.ts";
import { Icon } from "../../../icons.tsx";

export function PhotoSquare({ photo }: { readonly photo: Photo }) {
  const square = cardSquare(photo);
  if (square !== null && photo.alt !== null && photo.kind !== null) {
    return (
      <figure className="photosquare">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={square.url}
          alt={photo.alt}
          width={square.side}
          height={square.side}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
        />
        <figcaption>
          <span className="imagekind">{kindWords(photo.kind)}</span>
        </figcaption>
      </figure>
    );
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
