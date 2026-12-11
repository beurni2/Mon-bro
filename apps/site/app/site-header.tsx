// The site's header bar, as handoff 3's part 3 draws it (F12 to F15): the wordmark, linking home,
// and on a public page the kind of page it is ("La boutique"). Each page renders it, so a missing
// page's header is the same at every address (T7, T16).
import Link from "next/link";

import { t } from "../src/strings.ts";

export function SiteHeader({ context }: { readonly context?: string }) {
  return (
    <header className="site-head">
      <div className="site-bar">
        <Link href="/" className="home-link">
          {/* The founder's SVG as it is: next/image doesn't optimise SVGs, so it would add nothing. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="wordmark" src="/Mon_Bro_Wordmark_Forest.svg" alt={t("app.brand")} width={126} height={25} />
        </Link>
        {context === undefined ? null : <p className="site-context">{context}</p>}
      </div>
    </header>
  );
}
