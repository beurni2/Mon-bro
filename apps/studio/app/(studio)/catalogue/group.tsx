// The other waiting submissions of a duplicate group (cat §6.2: Studio's alone), as a shop's proposal
// and a buyer's suggestion both list them, as handoff 4's part 7 draws them (F01, R03): each said by
// its source first, so a shop's is never taken for a buyer's (a shop's by its branch, or by its id
// when the API names no branch; a buyer's by its suggestion's id alone, T13), then the way to examine
// it, which opens its own page with the queue's filters and whose name, for assistive technology,
// says which (its words, then the submission's, so a list of links tells them apart); the note on what the group is under them. No state: it renders on the server for a suggestion's page
// and inside a proposal's steps alike.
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
      <ul className="plain-list group-list">
        {group.map((other) => {
          const id = `group-${other.source}-${other.id}`;
          return (
            <li key={`${other.source}:${other.id}`}>
              <p id={id} className="strong">
                {groupRefWords(other)}
              </p>
              <Link
                id={`${id}-link`}
                className="link-button centred-link"
                href={submissionHref(other, filters)}
                prefetch={false}
                aria-labelledby={`${id}-link ${id}`}
              >
                {t(other.source === "buyer" ? "catalog.suggestion.title" : "catalog.proposal.title")}
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="secondary">{t("catalog.proposal.groupNote")}</p>
    </section>
  );
}
