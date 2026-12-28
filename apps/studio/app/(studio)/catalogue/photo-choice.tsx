// The square of an approved photo offered as a choice (cat §4.1; T71), in a small size beside its words: its smallest
// derivative from the storage origin alone, whole on the neutral ground, or an empty square. Its description is the
// choice's own words, so the image says nothing more. A plain `img`, as a photo's own (./photo-square.tsx).
import { Icon } from "../../icons.tsx";

const SIDE = 64;

export function ChoiceImage({ url }: { readonly url: string | null }) {
  return url === null ? (
    <span className="thumb" aria-hidden="true">
      <Icon name="photo" />
    </span>
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="choicethumb"
      src={url}
      alt=""
      width={SIDE}
      height={SIDE}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
    />
  );
}
