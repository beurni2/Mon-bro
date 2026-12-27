// What the page of a new variant shows of the shop's proposal it's made for (cat §3.2, §6.1; T64, T71;
// slice 4c), on Studio's server: the product as the shop describes it now (../../described.tsx), and,
// beside the prefilled form, the family's values the proposal states otherwise, what the form
// couldn't take (the barcode the shop gave among it: a catalog barcode is one verified, cat §3.3),
// and that the shop's photo never becomes the variant's image (T71). Only the proposal's description,
// its shop's words and its id reach the page, never its photos' addresses, its note or its exchanges
// (T9).
import Link from "next/link";

import type { ProposalBody } from "../../../../../src/api.ts";
import type { StatedWords } from "../../../../../src/entry-form.ts";
import { t } from "../../../../../src/page-strings.ts";
import { shopWords } from "../../../../../src/submissions.ts";
import { Described } from "../../described.tsx";
import { NEW_VARIANT } from "../links.ts";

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
export const wordsLine = (words: readonly StatedWords[]) =>
  words.map((w) => t("catalog.entries.attribute", { label: w.label, value: w.value })).join("\u00A0· ");

/** "Pour la proposition cpr_x · Maison Awa · Gounghin": the line under the page's title. */
export function proposalLine(proposal: ProposalBody): string {
  return t("catalog.entries.create.forProposal", {
    id: proposal.id,
    shop: shopWords(proposal.merchant.business_name, proposal.branch),
  });
}

/** The product as the shop describes it now; beside the form, what to check in it, and the way back to
 * the family's choice; beside that choice, the way back to the proposal. */
export function ShopDescription({
  proposal,
  category,
  left = [],
  differs = [],
  barcode,
  family,
}: {
  readonly proposal: ProposalBody;
  /** The proposal's category, by name. */
  readonly category: string;
  /** What the form couldn't take. */
  readonly left?: readonly StatedWords[];
  /** The barcode the shop gave, left for the operator to check before typing it (cat §3.3). */
  readonly barcode?: string | undefined;
  /** The family's values the proposal states otherwise. */
  readonly differs?: readonly StatedWords[];
  /** The family chosen: the form is beside it. */
  readonly family?: string;
}) {
  const notTaken: readonly StatedWords[] = [
    ...(barcode === undefined ? [] : [{ label: t("catalog.entries.create.gtinLeft"), value: barcode }]),
    ...left,
  ];
  return (
    <aside className="record-actions" aria-labelledby="product">
      <h2 id="product">{t("catalog.proposal.describedTitle")}</h2>
      <Described proposal={proposal} category={category} barcode={barcode === undefined} />
      {differs.length === 0 ? null : (
        <p className="strong">{t("catalog.entries.create.differs", { values: wordsLine(differs) })}</p>
      )}
      {notTaken.length === 0 ? null : (
        <section aria-labelledby="left">
          <h3 id="left">{t("catalog.entries.create.leftTitle")}</h3>
          <ul className="plain-list">
            {notTaken.map((w, index) => (
              // A spec and an attribute may say the same words: the place keeps each its own.
              <li key={index}>{t("catalog.entries.attribute", { label: w.label, value: w.value })}</li>
            ))}
          </ul>
        </section>
      )}
      {family === undefined ? null : <p className="secondary">{t("catalog.entries.create.photoNever")}</p>}
      <Link
        className="link-button"
        href={family === undefined ? proposalHref(proposal.id) : forProposalHref(proposal.id)}
        prefetch={false}
      >
        {t(family === undefined ? "catalog.entries.proposal.back" : "catalog.entries.create.chooseAnother")}
      </Link>
    </aside>
  );
}
