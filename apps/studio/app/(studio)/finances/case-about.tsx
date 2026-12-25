// The buyer's case about a payment or a refund (S07), under the head of its page (S09, S10): a link for a role that opens
// cases, its reference alone for another.
import Link from "next/link";

import type { CaseAbout } from "../../../src/payments.ts";
import { allows, type StudioRole } from "../../../src/roles.ts";
import { t } from "../../../src/strings.ts";
import { caseHref, filterOf } from "../assistance/dossiers/filter.ts";
import { WithReferences } from "../assistance/masked.tsx";

export function CaseAboutIt({
  about,
  roles,
}: {
  readonly about: CaseAbout | null;
  readonly roles: readonly StudioRole[] | null;
}) {
  if (about === null) return null;
  const { id, reference, resolved } = about;
  const words = (
    <WithReferences text={t(resolved ? "payments.page.caseOver" : "payments.page.caseOpen", { reference })} />
  );
  return roles === null || allows(roles, "getStudioSupportCase") ? (
    <Link className="link-button" href={caseHref(id, filterOf({}), null)} prefetch={false}>
      <span>{words}</span>
    </Link>
  ) : (
    <p>{words}</p>
  );
}
