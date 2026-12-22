// A shop's proposal as it stands, as part 7 of handoff 4 draws its "Description de la boutique" (F01,
// F12, F13): on the proposal's page (./[id]/flow.tsx), and beside the family choice and the
// prefilled form of the variant prepared for it (./produits/nouvelle-variante/proposal.tsx). Only
// the proposal's description and its condition reach it (T9).
import type { ReactNode } from "react";

import type { ProposalBody } from "../../../src/api.ts";
import { capitalised, packText } from "../../../src/catalog.ts";
import { t } from "../../../src/strings.ts";
import { conditionWord, describedNow, type Described } from "../../../src/submissions.ts";

/** The product's identity ("Télésahel 43TS · Smart TV 43 pouces": its brand or grade and its model,
 * then its name), then each attribute and spec by its label ("Écran 43 pouces", "Wi-Fi Oui"). */
export function productWords(described: Described): { readonly title: string; readonly features: readonly string[] } {
  const identity = [described.brand ?? described.grade, described.model].filter((part) => part !== undefined).join(" ");
  return {
    title: identity === "" ? described.product_name : `${identity}\u00A0· ${described.product_name}`,
    features: [
      ...(described.attributes ?? []).map((attribute) => `${attribute.label} ${attribute.display}`),
      ...described.specs.map((spec) => `${spec.label} ${spec.value}`),
    ],
  };
}

/** The same description in one line, as "Telle qu’envoyée" and an answer's correction read it, with
 * its pack last (a correction may change it, and the card says it as a row). */
export function productLine(described: Described): string {
  const { title, features } = productWords(described);
  return [title, ...features, packText(described.pack)].join("\u00A0· ");
}

/** The product as it stands: as the shop's latest answer corrected it, else as sent. Its identity
 * first, then its attributes and specs in one line (productWords); then its category by name, brand
 * or grade, model ("Non renseignée" without one), barcode, pack and the condition sold as rows, and,
 * on the proposal's page, when it was received; then, when the shop corrected it, the original as
 * sent in one line (productLine); then what the page adds. */
export function DescribedCard({
  proposal,
  category,
  received,
  barcode = true,
  children,
}: {
  readonly proposal: ProposalBody;
  /** The category, by name. */
  readonly category: string;
  /** When the proposal was received, as the page writes it; none beside the editor. */
  readonly received?: string;
  /** The barcode's row; none where the page lists it as left out of the form (F13). */
  readonly barcode?: boolean;
  readonly children?: ReactNode;
}) {
  const now = describedNow(proposal);
  const { title, features } = productWords(now);
  return (
    <section className="card" aria-labelledby="product">
      <h2 id="product">{t("catalog.proposal.describedTitle")}</h2>
      <p className="strong">{title}</p>
      {features.length === 0 ? null : <p>{features.join("\u00A0· ")}</p>}
      <dl className="rows">
        <div className="row">
          <dt>{t("catalog.proposal.category")}</dt>
          <dd>{category}</dd>
        </div>
        {now.brand === undefined ? null : (
          <div className="row">
            <dt>{t("catalog.proposal.brand")}</dt>
            <dd>{now.brand}</dd>
          </div>
        )}
        {now.grade === undefined ? null : (
          <div className="row">
            <dt>{t("catalog.proposal.grade")}</dt>
            <dd>{now.grade}</dd>
          </div>
        )}
        <div className="row">
          <dt>{t("catalog.proposal.model")}</dt>
          <dd>{now.model ?? t("catalog.proposal.modelMissing")}</dd>
        </div>
        {now.gtin === undefined || !barcode ? null : (
          <div className="row">
            <dt>{t("catalog.proposal.gtin")}</dt>
            <dd className="reference">{now.gtin}</dd>
          </div>
        )}
        <div className="row">
          <dt>{t("catalog.proposal.pack")}</dt>
          <dd>{capitalised(packText(now.pack))}</dd>
        </div>
        {proposal.condition === undefined ? null : (
          <div className="row">
            <dt>{t("catalog.proposal.condition")}</dt>
            <dd>{conditionWord(proposal.condition)}</dd>
          </div>
        )}
        {received === undefined ? null : (
          <div className="row">
            <dt>{t("catalog.proposal.received")}</dt>
            <dd>{received}</dd>
          </div>
        )}
      </dl>
      {proposal.current === undefined ? null : (
        <p className="secondary">{`${t("catalog.proposal.asSentTitle")}\u00A0· ${productLine(proposal.proposed)}`}</p>
      )}
      {children}
    </section>
  );
}
