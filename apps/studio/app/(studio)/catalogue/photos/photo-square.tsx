// A photo's square on its own pages: an approved one's public derivative, from the storage origin alone
// (src/photos.ts pickPhoto), with its French alt text; one whose derivatives aren't made yet, or can't
// be shown, the labelled box, never an image. A plain `img`: Next's image optimizer would fetch and
// cache it on Studio's server, and Studio sends nothing elsewhere than the one origin its CSP names.
import { cardSquare, type Photo } from "../../../../src/photos.ts";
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
      className="square-image"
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

export function PhotoSquare({ photo, size }: { readonly photo: Photo; readonly size: number }) {
  const square = cardSquare(photo);
  if (square !== null && photo.alt !== null) return <SquareImage square={square} alt={photo.alt} size={size} />;
  return (
    <div className="catalogphoto compact">
      <Icon name="photo" />
      <span>
        {photo.state === "approved" && !photo.withheld ? t("photos.square.preparing") : t("photos.square.missing")}
      </span>
    </div>
  );
}
