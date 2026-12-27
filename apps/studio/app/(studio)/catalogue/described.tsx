// A shop's proposal as it stands, in words: its identity and its description in one line, for its
// record (./submission-record.tsx), and as facts beside the family's choice and the prefilled form of
// the variant prepared for it (./produits/nouvelle-variante/proposal.tsx). Only the proposal's
// description and its condition reach it (T9).
import type { ProposalBody } from "../../../src/api.ts";
import { capitalised, packText } from "../../../src/catalog.ts";
import { t } from "../../../src/page-strings.ts";
import {
  attributeFacts,
  conditionWord,
  describedNow,
  type Described as Description,
} from "../../../src/submissions.ts";
import { Facts } from "../facts.tsx";

/** The product's identity ("Télésahel 43TS · Smart TV 43 pouces": its brand or grade and its model,
 * then its name), then each attribute and spec by its label ("Écran 43 pouces", "Wi-Fi Oui"). */
export function productWords(described: Description): { readonly title: string; readonly features: readonly string[] } {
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
export function productLine(described: Description): string {
  const { title, features } = productWords(described);
  return [title, ...features, packText(described.pack)].join("\u00A0· ");
}

/** The product as it stands: as the shop's latest answer corrected it, else as sent; then, when the
 * shop corrected it, the original as sent, in one line. */
export function Described({
  proposal,
  category,
  barcode = true,
}: {
  readonly proposal: ProposalBody;
  /** The category, by name. */
  readonly category: string;
  /** Whether its barcode is said here; not where the page lists it as left out of the form. */
  readonly barcode?: boolean;
}) {
  const now = describedNow(proposal);
  const said = (label: string, value: string | undefined) => (value === undefined ? null : { label, value });
  return (
    <>
      <p className="strong">{productWords(now).title}</p>
      <Facts
        facts={[
          { label: t("catalog.proposal.category"), value: category },
          said(t("catalog.proposal.brand"), now.brand),
          said(t("catalog.proposal.grade"), now.grade),
          said(t("catalog.proposal.model"), now.model),
          ...attributeFacts(now.attributes),
          ...now.specs,
          { label: t("catalog.proposal.pack"), value: capitalised(packText(now.pack)) },
          barcode ? said(t("catalog.proposal.gtin"), now.gtin) : null,
          proposal.condition === undefined
            ? null
            : { label: t("catalog.proposal.condition"), value: conditionWord(proposal.condition) },
          proposal.current === undefined
            ? null
            : { label: t("catalog.proposal.asSentTitle"), value: productLine(proposal.proposed), long: true },
        ]}
      />
    </>
  );
}
