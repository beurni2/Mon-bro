// The way through a long list, under it: the API's next page, and back to the first (its cursor is
// opaque, so there are no page numbers to show).
import Link from "next/link";

import { t } from "../../src/page-strings.ts";

export function PagesOfList({ next, first }: { readonly next: string | null; readonly first: string | null }) {
  return next === null && first === null ? null : (
    <nav className="actions-row" aria-label={t("pages.label")}>
      {next === null ? null : (
        <Link className="secondary-button" href={next} prefetch={false}>
          {t("pages.next")}
        </Link>
      )}
      {first === null ? null : (
        <Link className="link-button" href={first} prefetch={false}>
          {t("pages.first")}
        </Link>
      )}
    </nav>
  );
}
