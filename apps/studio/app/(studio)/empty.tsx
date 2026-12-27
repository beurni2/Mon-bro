// A list with nothing in it (studio §8.1, §14.2): nothing waits, or nothing answers the choices made,
// which then has its way out. Two different things, so two different titles.
import Link from "next/link";

import { t } from "../../src/page-strings.ts";

export function Empty({
  title,
  words,
  clear,
}: {
  readonly title: string;
  readonly words: string;
  /** The list without its filters, when they are why it's empty. */
  readonly clear?: string;
}) {
  return (
    <section className="empty" aria-labelledby="empty">
      <h2 id="empty">{title}</h2>
      <p>{words}</p>
      {clear === undefined ? null : (
        <Link className="secondary-button" href={clear} prefetch={false}>
          {t("filters.clear")}
        </Link>
      )}
    </section>
  );
}
