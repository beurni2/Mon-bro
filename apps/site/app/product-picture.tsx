// A product's photograph in its card, as the founder's picture of 29 December 2026 draws it and as the app does
// (its CatalogPhoto): the product whole and centred, with air around it, never edge to edge nor cropped, or « Pas
// de photo » (T71). A photograph of the product itself bears no word; one of a similar product says so.
//
// The server lays each photograph on a white square, whole, centred, with a margin of a twentieth of the side
// (ADR-046). An empty drawing of the photograph's own shape sizes the place, since the site's CSP takes no size
// written on the page, and the square covers it: its spare white is cut off, and that margin is left.
import type { ProductPhoto } from "../src/product.ts";
import { t } from "../src/strings.ts";
import { Icon } from "./icons.tsx";

/** Larger than any place, so that the place's own limits size the drawing. */
const DRAWN = 640;

export function ProductPicture({
  photo,
  first = false,
  sizes,
}: {
  readonly photo: ProductPhoto | null;
  readonly first?: boolean;
  /** How wide the square is drawn, by screen, for a photograph that has a sharper copy. */
  readonly sizes?: string;
}) {
  if (photo === null) {
    return (
      <div className="product-picture missing">
        <Icon name="photo" />
        <span>{t("product.photoNone")}</span>
      </div>
    );
  }
  const width = Math.round(DRAWN * Math.min(1, photo.shape));
  const height = Math.round(DRAWN / Math.max(1, photo.shape));
  return (
    <div className="product-picture">
      <div className="product-shape">
        <svg width={width} height={height} viewBox={`0 0 ${String(width)} ${String(height)}`} aria-hidden="true" />
        {/* A Storage URL the CSP names (src/headers.ts): next/image would fetch it through the site. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={photo.url}
          {...(sizes === undefined || photo.sharper === null
            ? {}
            : { sizes, srcSet: [photo, photo.sharper].map(({ url, side }) => `${url} ${String(side)}w`).join(", ") })}
          width={photo.side}
          height={photo.side}
          alt={photo.alt}
          // The page's main one before the others, which the browser fetches as it sees fit.
          loading={first ? "eager" : "lazy"}
          fetchPriority={first ? "high" : "low"}
          decoding="async"
          referrerPolicy="no-referrer"
        />
      </div>
    </div>
  );
}

/** What a photograph of a similar product says of itself (T71); nothing of one of the product itself. */
export function PictureWords({ photo }: { readonly photo: ProductPhoto | null }) {
  return photo?.kind === "representative" ? <p className="sub">{t("product.photoRepresentative")}</p> : null;
}
