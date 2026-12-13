// The other waiting submissions of a duplicate group (cat §6.2: Studio's alone), as a shop's proposal
// and a buyer's suggestion both list them, each opening its own page with the queue's filters: a
// shop's by its branch, or by its id when the API names no branch; a buyer's by its suggestion's id
// alone (T13). Each is said by its source first, so a shop's is never taken for a buyer's. No state:
// it renders on the server for a suggestion's page and inside a proposal's steps alike.
import Link from "next/link";

import { t } from "../../../src/strings.ts";
import { placeWords, submissionHref, type Place, type QueueFilters } from "../../../src/submissions.ts";

export interface GroupRef {
  readonly id: string;
  readonly source: "shop" | "buyer";
  readonly branch?: Place;
}

/** "Boutique · Maison Awa · Gounghin", "Boutique · cpr_…" or "Suggestion acheteur · csg_…". */
export function groupRefWords(ref: GroupRef): string {
  if (ref.source === "buyer") return t("catalog.proposal.groupBuyer", { id: ref.id });
  return ref.branch === undefined
    ? t("catalog.proposal.groupShopRef", { id: ref.id })
    : t("catalog.proposal.groupShop", { shop: placeWords(ref.branch) });
}

export function GroupCard({
  group,
  filters,
}: {
  readonly group: readonly GroupRef[];
  /** The queue's filters, which each link carries on. */
  readonly filters: QueueFilters;
}) {
  if (group.length === 0) return null;
  return (
    <section className="card" aria-labelledby="group">
      <h2 id="group">{t("catalog.proposal.groupTitle")}</h2>
      <p className="secondary">{t("catalog.proposal.groupNote")}</p>
      <ul className="plain-list">
        {group.map((other) => (
          <li key={`${other.source}:${other.id}`}>
            <Link className="link-button" href={submissionHref(other, filters)} prefetch={false}>
              {groupRefWords(other)}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
