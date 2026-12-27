// S11 / Approbation on Studio's server (spec §12, §17; ux §20; FQ124; T1, T6, T7, T9, T13, T38, T41 to T44): the payouts
// that would leave now, asked of the API each time the page is read (previewStudioPayouts: it works every sum out again
// and changes nothing), for one payout (../versements/[id]/envoi) or for all those to send (./envoi), the first hundred
// of them at most. Each has its shop, its account by the network and the last two digits, and its sum; the total is the
// API's own. One asked for that can't leave says why. ./send-flow.tsx sends them.
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { call, type ApiResult, type PayoutPageBody, type PayoutPreviewBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import {
  accountLines,
  heldHref,
  payoutHref,
  payoutsHref,
  PAYOUTS,
  payoutsQuery,
  pickPayoutPage,
  pickSendingPreview,
  shopName,
  totalWords,
  type SendingPreview,
} from "../../../../src/payouts.ts";
import type { StudioOperation } from "../../../../src/roles.ts";
import { t } from "../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../src/viewer.ts";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { Simulation } from "../simulation.tsx";
import { RefusedBefore } from "./refused-before.tsx";
import { InSeveral } from "./several.tsx";
import { SendFlow, type Closed } from "./send-flow.tsx";

/** What stands between the operator and the sums. */
type Unread =
  | { readonly kind: "missing" }
  | { readonly kind: "refused"; readonly operation: StudioOperation; readonly reference: string }
  | { readonly kind: "closed"; readonly closed: Closed };

/** What the API's refusal leaves to show. The session's end leaves the page. */
function refusalOf(operation: StudioOperation, result: ApiResult<unknown>): Unread {
  if (result.ok || result.kind === "unreachable") {
    return { kind: "closed", closed: { kind: "unread", reference: null } };
  }
  const { code, request_id: reference } = result.error;
  if (code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
  if (code === "FORBIDDEN") return { kind: "refused", operation, reference };
  return code === "NOT_FOUND" ? { kind: "missing" } : { kind: "closed", closed: { kind: "unread", reference } };
}

interface Read {
  readonly kind: "read";
  readonly preview: SendingPreview;
  /** Others wait past the first hundred. */
  readonly more: boolean;
}

async function read(payoutId: string | null): Promise<Read | Unread> {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const sent = { token: session.access_token, mock: await mockCookie() };
  let ids = payoutId === null ? [] : [payoutId];
  let more = false;
  if (payoutId === null) {
    const operation = "listStudioPayouts";
    const path = `/v1/studio/payouts?${payoutsQuery("to_send", null)}`;
    const listed = await call<PayoutPageBody>(operation, { method: "get", path, ...sent });
    const page = listed.ok ? pickPayoutPage(listed.data) : null;
    if (page === null) return refusalOf(operation, listed);
    if (page.items.length === 0) return { kind: "closed", closed: { kind: "nothing", sentHref: payoutsHref("sent") } };
    ids = page.items.map(({ id }) => id);
    more = page.next !== null;
  }
  const operation = "previewStudioPayouts";
  const previewed = await call<PayoutPreviewBody>(operation, {
    method: "post",
    path: "/v1/studio/payout-sending-previews",
    body: { payout_ids: ids },
    ...sent,
  });
  const preview = previewed.ok ? pickSendingPreview(previewed.data) : null;
  if (preview === null) {
    const unread = refusalOf(operation, previewed);
    // One of the list lost its last sale since it was read: read again, the list goes without it.
    return unread.kind === "missing" && payoutId === null
      ? { kind: "closed", closed: { kind: "unread", reference: null } }
      : unread;
  }
  return { kind: "read", preview, more };
}

/** The last look, for one payout, or for all those to send when `payoutId` is null. */
export async function Sending({ payoutId }: { readonly payoutId: string | null }) {
  const found = await read(payoutId);
  if (found.kind === "refused") {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused operation={found.operation} scope="page" roles={await viewerRoles()} reference={found.reference} />
      </>
    );
  }
  if (found.kind === "missing") {
    return (
      <PageHead title={t("payouts.page.notFoundTitle")}>
        <p>{t("payouts.page.notFound")}</p>
      </PageHead>
    );
  }
  const title = t(payoutId === null ? "payouts.send.title" : "payouts.send.titleOne");
  const back =
    payoutId === null
      ? { href: PAYOUTS, words: t("payouts.send.back") }
      : { href: payoutHref(payoutId), words: t("payouts.send.backOne") };
  if (found.kind === "closed") {
    return (
      <SendFlow
        back={back}
        title={title}
        head={<PageHead title={title} />}
        asked={null}
        closed={found.closed}
        leaving={null}
        leftOut={null}
      />
    );
  }
  const { preview, more } = found;
  const { payouts, serverTime: at } = preview;
  return (
    <SendFlow
      back={back}
      title={title}
      head={
        <PageHead title={title}>
          <Simulation on={preview.simulated} />
          <p className="secondary">{t("common.refreshed", { time: formatDateTime(at, { now: at }) })}</p>
          {more ? <p>{t("payouts.send.more", { n: String(payouts.length + preview.leftOut.length) })}</p> : null}
        </PageHead>
      }
      asked={payouts.length === 0 ? null : { id: preview.id, payouts: payouts.length, seconds: preview.seconds }}
      // Those that can't leave say why below, each with the way to it.
      closed={payouts.length === 0 ? { kind: "nothing", sentHref: null } : null}
      leaving={payouts.length === 0 ? null : <Leaving preview={preview} />}
      leftOut={preview.leftOut.length === 0 ? null : <LeftOut preview={preview} />}
    />
  );
}

/** Who gets how much, on which account, and what leaves in all. */
function Leaving({ preview }: { readonly preview: SendingPreview }): ReactNode {
  return (
    <section className="stack" aria-labelledby="check-title">
      <h2 id="check-title" tabIndex={-1}>
        {t("payouts.send.check")}
      </h2>
      <table className="datatable worklist" aria-labelledby="check-title">
        <thead>
          <tr>
            <th scope="col">{t("payouts.list.colShop")}</th>
            <th scope="col">{t("payouts.list.colAccount")}</th>
            <th scope="col">{t("payouts.list.colAmount")}</th>
          </tr>
        </thead>
        <tbody>
          {preview.payouts.map(({ id, reference, place, account, amountXof, refusedBefore }) => {
            const [number, holder] = accountLines(account);
            return (
              <tr key={id}>
                <th scope="row">
                  <span className="strong">{place.shop}</span>
                  <span className="cell-line secondary">{place.zone}</span>
                  <span className="cell-line reference secondary">{reference}</span>
                  <RefusedBefore refusedBefore={refusedBefore} />
                </th>
                <td data-label={t("payouts.list.colAccount")}>
                  {number}
                  <span className="cell-line secondary">{holder}</span>
                </td>
                <td className="figure" data-label={t("payouts.list.colAmount")}>
                  {formatAmount(amountXof)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="strong">{totalWords(preview)}</p>
      <InSeveral shops={preview.shops} payouts={preview.payouts.length} />
    </section>
  );
}

/** Those asked for that can't leave now: why, and the way to what holds each, or to the one already sent. */
function LeftOut({ preview: { leftOut } }: { readonly preview: SendingPreview }): ReactNode {
  return (
    <section className="stack" aria-labelledby="left-out-title">
      <h2 id="left-out-title">{t("payouts.send.leftOutTitle")}</h2>
      <ul className="plain-list">
        {leftOut.map(({ id, reference, branchId, place, why }) => (
          <li key={id}>
            <span className="strong">{shopName(place)}</span>
            {/* A shop may have another that leaves. */}
            <span className="block reference secondary">{reference}</span>
            <span className="block">{t(`payouts.send.${why}`)}</span>
            {why === "already_sent" ? (
              <Link className="link-button" href={payoutHref(id)} prefetch={false}>
                <span>
                  {t("payouts.list.view")}
                  <span className="visually-hidden"> {t("payouts.list.viewFor", { reference })}</span>
                </span>
              </Link>
            ) : (
              <Link className="link-button" href={heldHref({ state: "held", branch: branchId })} prefetch={false}>
                {t("payouts.page.held")}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
