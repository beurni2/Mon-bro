// The case about a payment or a refund, the buyer's, about a payout, the shop's, or about money to get back, the server's
// own (S07), under the head of its page (S09, S10, S11): whoever reads those pages opens it.
import Link from "next/link";

import type { CaseAbout } from "../../../src/payments.ts";
import { t } from "../../../src/page-strings.ts";
import { caseHref, filterOf } from "../assistance/dossiers/filter.ts";
import { WithReferences } from "../assistance/masked.tsx";

const WORDS = {
  buyer: { open: "payments.page.caseOpen", over: "payments.page.caseOver" },
  shop: { open: "payouts.page.caseOpen", over: "payouts.page.caseOver" },
  server: { open: "payments.page.recoveryOpen", over: "payments.page.recoveryOver" },
} as const;

export function CaseAboutIt({
  about,
  opener = "buyer",
}: {
  readonly about: CaseAbout | null;
  readonly opener?: keyof typeof WORDS;
}) {
  if (about === null) return null;
  const { id, reference, resolved } = about;
  return (
    <Link className="link-button" href={caseHref(id, filterOf({}), null)} prefetch={false}>
      <span>
        <WithReferences text={t(WORDS[opener][resolved ? "over" : "open"], { reference })} />
      </span>
    </Link>
  );
}
