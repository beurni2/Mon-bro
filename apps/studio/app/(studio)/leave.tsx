// The way out of a form on a page of its own, beside its button (studio §14.1; T54). While the form is
// being sent nothing leads off the page: Next drops a server action's answer once the page is left, so
// a change made would never be said. After a send with no answer there's nothing left to cancel, since
// it may have been recorded: the way out says where it goes instead (`words`).
import Link from "next/link";

import { t } from "../../src/strings.ts";

export function Leave({
  href,
  pending,
  words = null,
}: {
  readonly href: string;
  readonly pending: boolean;
  /** Where it goes, in words, once there's nothing left to cancel; "Annuler" when null. */
  readonly words?: string | null;
}) {
  const said = words ?? t("common.cancel");
  return pending ? (
    <button type="button" className="secondary-button" disabled>
      {said}
    </button>
  ) : (
    <Link className="secondary-button" href={href} prefetch={false}>
      {said}
    </Link>
  );
}
