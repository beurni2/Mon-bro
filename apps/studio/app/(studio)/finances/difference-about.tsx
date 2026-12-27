// The difference with the partner about a payment, a refund or a payout (S12), under the head of its page (S09, S10, S11):
// the way to where it's settled. Whoever reads those pages reads a difference (src/roles.ts).
import Link from "next/link";

import { differenceHref } from "../../../src/differences.ts";
import type { CaseAbout } from "../../../src/payments.ts";
import { t } from "../../../src/page-strings.ts";
import { WithReferences } from "../assistance/masked.tsx";

export function DifferenceAboutIt({ about }: { readonly about: CaseAbout | null }) {
  if (about === null) return null;
  const { id, reference, resolved } = about;
  return (
    <Link className="link-button" href={differenceHref(id)} prefetch={false}>
      <span>
        <WithReferences text={t(resolved ? "differences.aboutIt.over" : "differences.aboutIt.open", { reference })} />
      </span>
    </Link>
  );
}
