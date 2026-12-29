// The square of an approved photo in a small size (cat §4.1; T71): its smallest derivative from the storage origin
// alone, whole on the neutral ground, or an empty square. Beside its own words the image says nothing more; alone, it's
// given its description (`alt`). A plain `img`, as a photo's own (./photo-square.tsx).
import { Icon } from "../../icons.tsx";

const SIDE = 64;

export function ChoiceImage({ url, alt = "" }: { readonly url: string | null; readonly alt?: string }) {
  return url === null ? (
    <span className="thumb" {...(alt === "" ? { "aria-hidden": true } : { role: "img", "aria-label": alt })}>
      <Icon name="photo" />
    </span>
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="choicethumb"
      src={url}
      alt={alt}
      width={SIDE}
      height={SIDE}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
    />
  );
}
