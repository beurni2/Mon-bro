// A product's photo on Studio's pages (cat §4.2; T71): an approved one's public derivative, from the storage origin
// alone (src/photos.ts pickPhoto), with its French description; or, where there's none to show, the labelled box, never
// an image. A plain `img`: Next's image optimizer would fetch and cache it on Studio's server, and Studio sends nothing
// elsewhere than the one origin its CSP names.
import type { ShownPhoto, Square } from "../../../src/photos.ts";
import { t } from "../../../src/strings.ts";
import { Icon } from "../../icons.tsx";

/** A derivative whole in its square, at its own size or a smaller one. */
export function SquareImage({ square, size = square.side }: { readonly square: Square; readonly size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="square-image"
      src={square.url}
      alt={square.alt}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
    />
  );
}

/** The photo a product shows, at a card's size, or the box that says it has none, or that it's being made. */
export function ProductPhoto({ photo }: { readonly photo: ShownPhoto | null }) {
  if (photo !== null && photo.square !== null) return <SquareImage square={photo.square} size={160} />;
  return (
    <div className="photo-shown none">
      <Icon name="photo" />
      <span className="secondary">
        {t(
          photo === null
            ? "catalog.entries.photo.missing"
            : photo.preparing
              ? "photos.square.preparing"
              : "photos.square.missing",
        )}
      </span>
    </div>
  );
}
