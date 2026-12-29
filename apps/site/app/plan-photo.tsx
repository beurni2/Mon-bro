// A plan's product photograph, as wide as the page lets it: the product whole on white (T71), or « Pas de photo ».
import type { ProductPhoto } from "../src/product.ts";
import { t } from "../src/strings.ts";
import { Icon } from "./icons.tsx";

export function PlanPhoto({ photo, first }: { readonly photo: ProductPhoto | null; readonly first: boolean }) {
  if (photo === null) {
    return (
      <div className="plan-photo missing">
        <Icon name="photo" />
        <span>{t("plan.photoNone")}</span>
      </div>
    );
  }
  return (
    // A Storage URL the CSP names (src/headers.ts): next/image would fetch it through the site.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="plan-photo"
      src={photo.url}
      width={photo.side}
      height={photo.side}
      alt={photo.alt}
      // The main one before the others, which the browser fetches as it sees fit: a phone is about to show them.
      loading={first ? "eager" : "lazy"}
      fetchPriority={first ? "high" : "low"}
      decoding="async"
      referrerPolicy="no-referrer"
    />
  );
}
