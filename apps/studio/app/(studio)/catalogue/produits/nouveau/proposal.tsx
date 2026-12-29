// What "Ajouter un produit" shows of the shop's proposal it's opened for (cat §3.2, §6.1; ADR-083; T9, T64, T71;
// slice 4c), on Studio's server: beside the form, the product as the shop describes it now (../../described.tsx), what
// the form couldn't take of it (the barcode the shop gave among it: a catalog barcode is one verified, cat §3.3), and
// that the shop's photo never becomes the product's (T71). Only the proposal's description, its shop's words and its id
// reach the page, never its photos' addresses, its note or its exchanges (T9).
import Link from "next/link";

import type { ProposalBody } from "../../../../../src/api.ts";
import type { ProposalStart } from "../../../../../src/entry-form.ts";
import { t } from "../../../../../src/page-strings.ts";
import { Described } from "../../described.tsx";
import { proposalHref } from "../links.ts";

/** Whether a product may be prepared for a proposal: while it waits for Studio, or for the shop's answer (a draft
 * decides nothing); never once decided or withdrawn. */
export const preparable = (status: ProposalBody["status"]) => status === "submitted" || status === "needs_information";

export function ShopDescription({
  proposal,
  category,
  start: { left, barcode },
}: {
  readonly proposal: ProposalBody;
  /** The proposal's category, by name. */
  readonly category: string;
  readonly start: Pick<ProposalStart, "left" | "barcode">;
}) {
  const notTaken = [
    ...(barcode === undefined ? [] : [{ label: t("catalog.entries.create.gtinLeft"), value: barcode }]),
    ...left,
  ];
  return (
    <aside className="record-actions" aria-labelledby="described">
      <h2 id="described">{t("catalog.proposal.describedTitle")}</h2>
      <Described proposal={proposal} category={category} barcode={barcode === undefined} />
      {notTaken.length === 0 ? null : (
        <section aria-labelledby="left">
          <h3 id="left">{t("catalog.entries.create.leftTitle")}</h3>
          <ul className="plain-list">
            {notTaken.map(({ label, value }, index) => (
              // A spec and an attribute may say the same words: the place keeps each its own.
              <li key={index}>{t("catalog.entries.attribute", { label, value })}</li>
            ))}
          </ul>
        </section>
      )}
      <p className="secondary">{t("catalog.entries.create.photoNever")}</p>
      <Link className="link-button" href={proposalHref(proposal.id)} prefetch={false}>
        {t("catalog.entries.proposal.back")}
      </Link>
    </aside>
  );
}
