// S02's new variant for a shop's proposal (slice 4c of docs/plans/stage-2-web.md; cat §3.2, §6.1;
// T64, T71): the parts the page (./page.tsx) shows around the editor's form, on Studio's server.
// - "Choisir la famille de la variante" (S02 / Nouvelle variante / Famille, built from components): a
//   proposal names only a category, and a variant is made in a family (cat §2.1), so the families of
//   its category are offered, drafts included and archived ones never, each with the values every
//   variant of it states and those the proposal states otherwise (src/entry-form.ts
//   statedOtherwise), a search among them by name (`?q=`, listStudioCatalog's `q`) for one past
//   the first page, then "Créer une famille dans cette catégorie", the proposal kept.
// - "Description de la boutique" beside the prefilled form (S02 / Nouvelle variante / Proposition):
//   the product as the shop describes it now, what the form couldn't take (the barcode the shop gave
//   among it: a catalog barcode is one verified, cat §3.3), the family's values the proposal states
//   otherwise, and that the shop's reference photo never becomes the variant's image (T71): the
//   image is chosen from the photo library once the draft exists (slice 3b).
// Only what these cards show reaches the page: the proposal's description, its shop's words and its
// id, never its photos' addresses, its note or its exchanges (T9).
import Form from "next/form";
import Link from "next/link";

import type { CatalogPageBody, ProposalBody } from "../../../../../src/api.ts";
import { attributesLine, titleOf } from "../../../../../src/entries.ts";
import { statedOtherwise, type StatedWords } from "../../../../../src/entry-form.ts";
import { t } from "../../../../../src/strings.ts";
import { conditionWord, describedLine, describedNow, shopWords } from "../../../../../src/submissions.ts";

export const NEW_VARIANT = "/catalogue/produits/nouvelle-variante";

/** The new variant's page for a proposal: in a family, or choosing one first. */
export function forProposalHref(proposal: string, family?: string): string {
  const query = new URLSearchParams();
  if (family !== undefined) query.set("famille", family);
  query.set("proposition", proposal);
  return `${NEW_VARIANT}?${query.toString()}`;
}

/** The proposal's own page in Studio. */
export const proposalHref = (proposal: string) => `/catalogue/${encodeURIComponent(proposal)}`;

/** Whether a variant may be prepared for a proposal: while it waits for Studio, or for the shop's
 * answer (a draft decides nothing); never once decided or withdrawn. */
export const preparable = (status: ProposalBody["status"]) => status === "submitted" || status === "needs_information";

/** "Écran : 43 pouces · Wi-Fi : Oui". */
const wordsLine = (words: readonly StatedWords[]) =>
  words.map((w) => t("catalog.entries.attribute", { label: w.label, value: w.value })).join("\u00A0· ");

/** "Pour la proposition cpr_x · Maison Awa · Gounghin": the line under the page's title. */
export function proposalLine(proposal: ProposalBody): string {
  return t("catalog.entries.create.forProposal", {
    id: proposal.id,
    shop: shopWords(proposal.merchant.business_name, proposal.branch),
  });
}

/** The product as the shop describes it now (F30's "Description de la boutique"), read. */
export function ShopDescription({
  proposal,
  left = [],
  differs = [],
  barcode,
  family,
}: {
  readonly proposal: ProposalBody;
  /** What the form couldn't take. */
  readonly left?: readonly StatedWords[];
  /** The barcode the shop gave, left for the operator to check before typing it (cat §3.3). */
  readonly barcode?: string | undefined;
  /** The family's values the proposal states otherwise. */
  readonly differs?: readonly StatedWords[];
  /** The family chosen, for the way back to the choice when it may not be the one. */
  readonly family?: string;
}) {
  const now = describedNow(proposal);
  const notTaken: readonly StatedWords[] = [
    ...(barcode === undefined ? [] : [{ label: t("catalog.entries.create.gtinLeft"), value: barcode }]),
    ...left,
  ];
  return (
    <section className="card" aria-labelledby="described">
      <h2 id="described">{t("catalog.proposal.describedTitle")}</h2>
      <p className="strong">
        {proposal.condition === undefined
          ? now.product_name
          : `${now.product_name}\u00A0· ${conditionWord(proposal.condition)}`}
      </p>
      <p className="secondary">{describedLine(now)}</p>
      {notTaken.length === 0 ? null : (
        <>
          <h3 className="card-lead">{t("catalog.entries.create.leftTitle")}</h3>
          <ul className="plain-list">
            {notTaken.map((w, index) => (
              // A spec and an attribute may say the same words: the place keeps each its own.
              <li key={index}>{t("catalog.entries.attribute", { label: w.label, value: w.value })}</li>
            ))}
          </ul>
        </>
      )}
      {differs.length === 0 || family === undefined ? null : (
        <div className="notice">
          <p>{t("catalog.entries.create.differs", { values: wordsLine(differs) })}</p>
          <Link className="link-button" href={forProposalHref(proposal.id)} prefetch={false}>
            {t("catalog.entries.create.chooseAnother")}
          </Link>
        </div>
      )}
      <p className="secondary">{t("catalog.entries.create.photoNever")}</p>
      <Link className="link-button" href={proposalHref(proposal.id)} prefetch={false}>
        {t("catalog.entries.proposal.back")}
      </Link>
    </section>
  );
}

type Family = CatalogPageBody["items"][number];

/** The words a family search takes, as listStudioCatalog's `q` does (1 to 100 characters), or null. */
export function familyQueryOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const q = value.trim();
  return q.length >= 1 && q.length <= 100 ? q : null;
}

/** "Choisir la famille de la variante": the category's families, each to add the variant to, and a
 * search among them that keeps the proposal. */
export function FamilyChoice({
  proposal,
  families,
  more,
  category,
  categoriesRead,
  q,
}: {
  readonly proposal: ProposalBody;
  /** The first page of the category's families (matching `q`), as the API answered it. */
  readonly families: readonly Family[];
  /** Whether the API has more of them. */
  readonly more: boolean;
  /** The category, by name, or its id when the categories couldn't be read. */
  readonly category: string;
  readonly categoriesRead: boolean;
  /** The words searched, or null. */
  readonly q: string | null;
}) {
  const described = describedNow(proposal);
  const offered = families.filter((f) => f.kind === "family" && f.state !== "archived");
  const categoryId = described.category_id;
  // None offered on this page while the API has more: the search finds them, the first page alone
  // can't say there are none.
  const none =
    offered.length > 0 || more
      ? null
      : q === null
        ? t("catalog.entries.create.noFamilies")
        : t("catalog.entries.create.noFamiliesFound", { q });
  return (
    <section className="card" aria-labelledby="families">
      <h2 id="families">{t("catalog.entries.create.familiesTitle", { category })}</h2>
      {categoriesRead ? null : <p className="notice">{t("catalog.proposal.categoriesUnavailable")}</p>}
      <p className="secondary">{t("catalog.entries.create.familiesHelp")}</p>
      <Form action={NEW_VARIANT} className="search-row" role="search">
        <input type="hidden" name="proposition" value={proposal.id} />
        <label htmlFor="family-q" className="card-lead">
          {t("catalog.entries.create.searchFamiliesLabel")}
        </label>
        <input id="family-q" name="q" type="search" className="search-input" maxLength={100} defaultValue={q ?? ""} />
        <button type="submit" className="secondary-button">
          {t("catalog.entries.create.searchFamilies")}
        </button>
      </Form>
      {q === null ? null : (
        <Link className="link-button" href={forProposalHref(proposal.id)} prefetch={false}>
          {t("catalog.entries.create.allFamilies")}
        </Link>
      )}
      {none !== null ? (
        <p>{none}</p>
      ) : offered.length === 0 ? null : (
        <ul className="plain-list family-choices">
          {offered.map((family) => {
            const stated = family.published ?? family.draft;
            const values = stated?.attributes ?? [];
            const differs = statedOtherwise(described, values);
            const title = titleOf(family);
            return (
              <li key={family.id} className="family-choice">
                <p className="strong">{title}</p>
                <p className="secondary code">
                  {`${family.id}\u00A0· ${t(
                    family.published === undefined
                      ? "catalog.entries.create.familyDraft"
                      : "catalog.entries.create.familyPublished",
                  )}`}
                </p>
                {values.length === 0 ? null : <p className="secondary">{attributesLine(values)}</p>}
                {differs.length === 0 ? null : (
                  <p className="notice">{t("catalog.entries.create.differs", { values: wordsLine(differs) })}</p>
                )}
                <Link className="link-button" href={forProposalHref(proposal.id, family.id)} prefetch={false}>
                  {t("catalog.entries.create.chooseFamily")}
                  <span className="visually-hidden"> · {title}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {more ? <p className="secondary">{t("catalog.entries.create.moreFamilies")}</p> : null}
      <Link
        className="secondary-button"
        href={`/catalogue/produits/nouvelle-famille?${new URLSearchParams({ categorie: categoryId, proposition: proposal.id }).toString()}`}
        prefetch={false}
      >
        {t("catalog.entries.create.newFamilyHere")}
      </Link>
    </section>
  );
}
