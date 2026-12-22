"use client";
// S02 / Approbation d'une photo's original (F26; cat §4.2; T14, T71): whether the browser actually
// showed it. The read URL the API signed can lapse, storage can fail, or the CSP can refuse it: an
// image that never showed can't be checked, so the decision (./decision.tsx) waits until the large
// square has drawn it, and isn't offered once it failed, where the page says "Original indisponible"
// (part 7's F54). The browser's own `load` and `error` decide, or, when the original finished before
// the page's scripts ran, the image's state at hydration (`complete` and its natural width). What was
// said is of one reading of the page: read again, it asks for another original, and waits for it.
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

import { t } from "../../../../../src/strings.ts";

/** waiting: not drawn yet (or the page's scripts haven't run); shown: drawn; failed: it can't be. */
export type Shown = "waiting" | "shown" | "failed";

const ShownContext = createContext<{ readonly shown: Shown; readonly report: (shown: Shown) => void }>({
  shown: "waiting",
  report: () => undefined,
});

/** Whether the original was drawn, for the decision beside it. */
export function useOriginalShown(): Shown {
  return useContext(ShownContext).shown;
}

/** Holds whether the original of this `reading` was drawn, for the previews and the decision inside it. */
export function OriginalWatch({ reading, children }: { readonly reading: string; readonly children: ReactNode }) {
  const [said, setSaid] = useState<{ readonly reading: string; readonly shown: Shown }>({ reading, shown: "waiting" });
  const shown = said.reading === reading ? said.shown : "waiting";
  // The first word on a reading stands: a later event of the same image says nothing new.
  const report = useCallback(
    (next: Shown) => {
      setSaid((before) =>
        before.reading === reading && before.shown !== "waiting" ? before : { reading, shown: next },
      );
    },
    [reading],
  );
  return <ShownContext.Provider value={{ shown, report }}>{children}</ShownContext.Provider>;
}

const PREVIEW_WORDS = {
  large: "photos.image.large",
  list: "photos.image.list",
  thumb: "photos.image.thumb",
} as const;

/** The original in F26's squares, whole on the neutral ground: large, then the app's 80 and 48 px, set
 * as part 7's R04 and R05 draw them. The large one reports whether it was drawn; once it failed, the
 * page says so in their place (./decision.tsx). */
export function OriginalSquares({
  reading,
  url,
  alt,
}: {
  readonly reading: string;
  readonly url: string;
  readonly alt: string;
}) {
  const { report } = useContext(ShownContext);
  const watched = useCallback(
    (img: HTMLImageElement | null) => {
      // Drawn or failed before the page's scripts ran: its `load` or `error` has passed already.
      if (img?.complete === true) report(img.naturalWidth > 0 ? "shown" : "failed");
    },
    [report],
  );
  return (
    <div className="previewsquares">
      <figure className="previewsquare preview-large">
        {/* The original for review, from the storage origin alone; see ../photo-square.tsx. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={reading}
          ref={watched}
          src={url}
          alt={alt}
          referrerPolicy="no-referrer"
          decoding="async"
          onLoad={() => {
            report("shown");
          }}
          onError={() => {
            report("failed");
          }}
        />
        <figcaption className="secondary">{t(PREVIEW_WORDS.large)}</figcaption>
      </figure>
      <div className="smallsquares">
        {(["list", "thumb"] as const).map((size) => (
          <figure key={size} className={`previewsquare preview-${size}`}>
            {/* The same original, so its alt text is empty. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt="" referrerPolicy="no-referrer" decoding="async" />
            <figcaption className="secondary">{t(PREVIEW_WORDS[size])}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
