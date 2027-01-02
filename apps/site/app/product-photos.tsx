import type { ProductPhoto } from "../src/product.ts";
import { t } from "../src/strings.ts";
import { PictureWords, ProductPicture } from "./product-picture.tsx";

/** The product's one to five photos (ADR-084), the main one first: one fills the page's width, several slide
 * beside each other under a finger, without a script. A similar product's photo says so (T71), once when they all are. */
export function ProductPhotos({ photos }: { readonly photos: readonly ProductPhoto[] }) {
  const [main] = photos;
  if (main === undefined) return <ProductPicture photo={null} />;
  const same = photos.every(({ kind }) => kind === main.kind);
  return (
    <div className="told">
      {photos.length === 1 ? (
        <ProductPicture photo={main} first />
      ) : (
        // A list that slides is reached by the keyboard too (WCAG 2.1.1).
        <ul className="plan-photos" role="list" aria-label={t("plan.photos")} tabIndex={0}>
          {photos.map((photo, index) => (
            <li key={photo.url}>
              <ProductPicture photo={photo} first={index === 0} />
              {/* Every slide keeps a line for it, so that their photos stay as tall as each other. */}
              {same ? null : photo.kind === "representative" ? (
                <PictureWords photo={photo} />
              ) : (
                <p className="sub" aria-hidden="true">
                  {"\u00A0"}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {same ? <PictureWords photo={main} /> : null}
    </div>
  );
}
