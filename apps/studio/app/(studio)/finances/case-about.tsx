// The case about a payment or a refund, the buyer's, or about a payout, the shop's (S07), under the head of its page
// (S09, S10, S11): a link for a role that opens cases, its reference alone for another.
import Link from "next/link";

import type { CaseAbout } from "../../../src/payments.ts";
import { allows, type StudioRole } from "../../../src/roles.ts";
import { t } from "../../../src/strings.ts";
import { caseHref, filterOf } from "../assistance/dossiers/filter.ts";
import { WithReferences } from "../assistance/masked.tsx";

const WORDS = {
  buyer: { open: "payments.page.caseOpen", over: "payments.page.caseOver" },
  shop: { open: "payouts.page.caseOpen", over: "payouts.page.caseOver" },
} as const;

export function CaseAboutIt({
  about,
  opener = "buyer",
  roles,
}: {
  readonly about: CaseAbout | null;
  readonly opener?: keyof typeof WORDS;
  readonly roles: readonly StudioRole[] | null;
}) {
  if (about === null) return null;
  const { id, reference, resolved } = about;
  const words = <WithReferences text={t(WORDS[opener][resolved ? "over" : "open"], { reference })} />;
  return roles === null || allows(roles, "getStudioSupportCase") ? (
    <Link className="link-button" href={caseHref(id, filterOf({}), null)} prefetch={false}>
      <span>{words}</span>
    </Link>
  ) : (
    <p>{words}</p>
  );
}
