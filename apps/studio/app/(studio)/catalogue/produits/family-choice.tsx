// Which family a new variant goes in (cat §2.1: a variant is made in a family), among those of one
// category, drafts included and archived ones never, on Studio's server: first the search among them
// by name as it's typed (`?q=`, listStudioCatalog's `q`), for one past the first page; then each with the values
// every variant of it states, and its own "Ajouter une variante"; then a new family. Shared by "Ajouter
// un produit" (./nouveau/page.tsx) and the variant prepared for a shop's proposal
// (./nouvelle-variante/page.tsx), which also says what the proposal states otherwise.
import Link from "next/link";

import type { CatalogEntryBody } from "../../../../src/api.ts";
import { attributesLine, stateWords, titleOf, type Attribute } from "../../../../src/entries.ts";
import { askedBy } from "../../../../src/live-search.ts";
import { t } from "../../../../src/page-strings.ts";
import { LiveForm } from "../../live-form.tsx";

/** The words a family search takes, as listStudioCatalog's `q` does (1 to 100 characters), or null. */
export function familyQueryOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const q = value.trim();
  return q.length >= 1 && q.length <= 100 ? q : null;
}

export function FamilyChoice({
  families,
  more,
  q,
  here,
  add,
  addHref,
  newFamily,
  differs = () => null,
}: {
  /** The first page of the category's families (matching `q`), as the API answered it. */
  readonly families: readonly CatalogEntryBody[];
  /** Whether the API has more of them. */
  readonly more: boolean;
  /** The words searched, or null. */
  readonly q: string | null;
  /** The page's address, and what a search keeps of it. */
  readonly here: { readonly path: string; readonly kept: Readonly<Record<string, string>> };
  /** What adding a variant to a family is called here, and where it's done. */
  readonly add: string;
  readonly addHref: (family: string) => string;
  /** Where a new family is created. */
  readonly newFamily: string;
  /** What is said of a family whose values aren't those looked for. */
  readonly differs?: (values: readonly Attribute[]) => string | null;
}) {
  const offered = families.filter((family) => family.kind === "family" && family.state !== "archived");
  const none =
    offered.length > 0 || more
      ? null
      : q === null
        ? t("catalog.entries.create.noFamilies")
        : t("catalog.entries.create.noFamiliesFound", { q });
  const all = `${here.path}?${new URLSearchParams(here.kept).toString()}`;
  return (
    <>
      {offered.length === 0 && !more && q === null ? null : (
        <LiveForm
          action={here.path}
          shown={askedBy([...Object.entries(here.kept), ["q", q ?? ""]])}
          says={none}
          className="filters"
          role="search"
        >
          {Object.entries(here.kept).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <label className="filter filter-search">
            <span className="secondary">{t("catalog.entries.create.searchFamiliesLabel")}</span>
            <input name="q" type="search" className="text-input" maxLength={100} defaultValue={q ?? ""} />
          </label>
          {q === null ? null : (
            <Link className="link-button" href={all} prefetch={false}>
              {t("catalog.entries.create.allFamilies")}
            </Link>
          )}
        </LiveForm>
      )}
      {/* None on this page while the API has more: the search finds them. */}
      {offered.length > 0 ? (
        <ul className="choice-list">
          {offered.map((family) => {
            const values = (family.published ?? family.draft)?.attributes ?? [];
            const other = differs(values);
            const title = titleOf(family);
            return (
              <li key={family.id}>
                <div>
                  <h3>{title}</h3>
                  {values.length === 0 ? null : <p>{attributesLine(values)}</p>}
                  {other === null ? null : <p className="held-line">{other}</p>}
                  {family.state === "published" ? null : <p className="secondary">{stateWords(family).join(", ")}</p>}
                </div>
                <Link className="link-button" href={addHref(family.id)} prefetch={false}>
                  <span>
                    {add}
                    <span className="visually-hidden"> {title}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : none === null ? null : (
        <p>{none}</p>
      )}
      {more ? <p>{t("catalog.entries.create.moreFamilies")}</p> : null}
      <Link className="secondary-button" href={newFamily} prefetch={false}>
        {t("catalog.entries.create.newFamilyHere")}
      </Link>
    </>
  );
}
