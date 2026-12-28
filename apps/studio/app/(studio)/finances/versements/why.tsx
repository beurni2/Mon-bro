// Why a sale's money is held, or a whole payout kept here (S11; T42; FQ129): one reason in words, and the way to where
// it's settled. Shown in the list of the money not payable yet (./bloques), and on the page of a payout the partner never
// had (./[id]). It holds no button: nothing here releases money (T43).
import Link from "next/link";

import { differenceHref } from "../../../../src/differences.ts";
import { holdWords, type Hold } from "../../../../src/payouts.ts";
import { refundHref } from "../../../../src/refunds.ts";
import { statementsHref } from "../../../../src/statements.ts";
import { t } from "../../../../src/page-strings.ts";
import { caseHref, filterOf } from "../../assistance/dossiers/filter.ts";

/** One reason, and the way to where it's settled. The two that hold the whole shop have no record of their own: they
 * say who settles them. Nor has a loss that Mon Bro has still to cover: the statements say how much, in one sum (FQ149). */
export function Why({
  hold,
  of,
  when,
}: {
  readonly hold: Hold;
  /** What it holds: one sale, or a payout of several. */
  readonly of: "sale" | "payout";
  readonly when: (at: string) => string;
}) {
  const { reason, until, followedIn } = hold;
  return (
    <span className="block">
      {holdWords(hold, of, when)}
      {until === null && reason === "account_not_verified" ? (
        <span className="block secondary">{t("payouts.held.account")}</span>
      ) : null}
      {reason === "shop_restricted" ? <span className="block secondary">{t("payouts.held.restriction")}</span> : null}
      {reason === "loss_to_cover" ? (
        <span className="block">
          <Link className="link-button" href={statementsHref()} prefetch={false}>
            {t("payouts.held.openStatements")}
          </Link>
        </span>
      ) : null}
      {followedIn === null ? null : (
        <span className="block">
          <Followed reason={reason} followedIn={followedIn} />
        </span>
      )}
    </span>
  );
}

function Followed({
  reason,
  followedIn: { id, reference },
}: {
  readonly reason: Hold["reason"];
  readonly followedIn: NonNullable<Hold["followedIn"]>;
}) {
  switch (reason) {
    case "dispute":
    case "payment_reversed":
      return (
        <Link className="link-button" href={caseHref(id, filterOf({}), null)} prefetch={false}>
          {t("payouts.held.openCase", { reference })}
        </Link>
      );
    case "refund_open":
      return (
        <Link className="link-button" href={refundHref(id)} prefetch={false}>
          {t("payouts.held.openRefund", { reference })}
        </Link>
      );
    default:
      return (
        <Link className="link-button" href={differenceHref(id)} prefetch={false}>
          {t("payouts.held.openDifference", { reference })}
        </Link>
      );
  }
}
