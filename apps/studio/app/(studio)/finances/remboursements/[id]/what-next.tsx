// What becomes of a refund the partner says it never had (S10; spec §17; T39, T41): the very same one leaves once more by
// itself; or something keeps it here; or it leaves no more. Said by its page, or by the answer to « Vérifier le statut »,
// in the browser too.
import Link from "next/link";

import { paymentHref } from "../../../../../src/payments.ts";
import { whatBecomes, type WhatNext as Next } from "../../../../../src/refunds.ts";
import { t } from "../../../../../src/strings.ts";

/** Those of which nobody has anything more to do once it's closed: it leaves by then, or nothing is owed any more. */
const STAYS: readonly unknown[] = ["again", "takenBack"] satisfies ReturnType<typeof whatBecomes>[];

export function WhatNext({ paymentId, ...refund }: Next) {
  const becomes = whatBecomes(refund);
  if (becomes === null) return null;
  return (
    <>
      <p>{t(`refunds.check.${becomes}`)}</p>
      {becomes === "keptByAnswer" ? (
        <Link className="link-button" href={paymentHref(paymentId)} prefetch={false}>
          {t("refunds.page.openPayment")}
        </Link>
      ) : null}
      {STAYS.includes(becomes) ? null : <p>{t("refunds.check.closes")}</p>}
    </>
  );
}
