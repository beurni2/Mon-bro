// S05 / Contrôle de prix (spec §19, §35; studio §8.5; FQ118 to FQ121; T1, T2, T6, T7, T9): one price drawn to
// be checked at the shop's counter. The exact product, the amount the shop confirmed and when, until when
// it can be checked, and where to go, with the shop's hours; then the result, which an administrator
// records (./flow.tsx), or the one recorded, with what it did. No phone number (FQ119), no other shop's
// price and nothing of a buyer. A price gone reads like a missing one. Only the fields shown reach the
// page (src/price-checks.ts).
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type PriceCheckBody } from "../../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import {
  checkHref,
  checkIdOf,
  listOf,
  outcomeWords,
  pickCheck,
  standingOf,
  type CheckResult,
} from "../../../../../../src/price-checks.ts";
import { cursorIn } from "../../../../../../src/review-reports.ts";
import { allows } from "../../../../../../src/roles.ts";
import { t } from "../../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";
import { Facts } from "../../../../facts.tsx";
import { PageHead } from "../../../../head.tsx";
import { Hours } from "../../../../hours.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";
import { checkStep } from "./actions.ts";
import { CheckFlow } from "./flow.tsx";
import { UNSENT } from "./steps.ts";

export const metadata: Metadata = { title: t("priceChecks.check.pageTitle") };

export default async function PriceCheckPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const checkId = checkIdOf(id);
  const [result, roles] = await Promise.all([
    checkId === null
      ? null
      : call<PriceCheckBody>("getStudioPriceCheck", {
          method: "get",
          path: `/v1/studio/price-checks/${encodeURIComponent(checkId)}`,
          token: session.access_token,
          mock: await mockCookie(),
        }),
    viewerRoles(),
  ]);
  if (result !== null && !result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="getStudioPriceCheck" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  if (result === null || (!result.ok && result.kind === "error" && result.error.code === "NOT_FOUND")) {
    return (
      <PageHead title={t("priceChecks.check.notFoundTitle")}>
        <p>{t("priceChecks.check.notFound")}</p>
      </PageHead>
    );
  }
  const check = result.ok ? pickCheck(result.data) : null;
  if (check === null) {
    return (
      <>
        <PageHead title={t("priceChecks.check.pageTitle")} />
        <StatusPanel tone="critical" title={t("priceChecks.check.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={checkHref(id, listOf(query), cursorIn(query))} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const now = check.serverTime;
  const when = (at: string) => formatDateTime(at, { now });
  const { result: recorded } = check;
  const open = recorded === null;
  const standing = standingOf(check);
  return (
    <CheckFlow
      record={{
        head: (
          <PageHead title={check.title}>
            <div className="head-line">
              <p>{t("priceChecks.check.shop", { shop: check.shop, zone: check.zone })}</p>
              <p className="badge">
                {open ? t(`priceChecks.check.standing.${standing}`) : outcomeWords(recorded.outcome)}
              </p>
            </div>
            <p className="secondary">{t("common.refreshed", { time: when(now) })}</p>
          </PageHead>
        ),
        goneHead: <PageHead title={t("priceChecks.check.pageTitle")} />,
        drawn: (
          <>
            <section className="stack" aria-labelledby="price-title">
              <h2 id="price-title">{t("priceChecks.check.priceTitle")}</h2>
              <Facts
                facts={[
                  check.pack === null ? null : { label: t("priceChecks.check.pack"), value: check.pack },
                  { label: t("priceChecks.check.amount"), value: formatAmount(check.amountXof), figure: true },
                  { label: t("priceChecks.check.confirmed"), value: when(check.confirmedAt) },
                  open && standing === "open"
                    ? { label: t("priceChecks.check.before"), value: when(check.expiresAt) }
                    : null,
                ]}
              />
            </section>
            <section className="stack" aria-labelledby="place-title">
              <h2 id="place-title">{t("priceChecks.check.placeTitle")}</h2>
              <Facts
                facts={[
                  { label: t("verification.dossier.address"), value: check.address },
                  check.landmark === null ? null : { label: t("verification.dossier.landmark"), value: check.landmark },
                  { label: t("verification.dossier.hours"), value: <Hours hours={check.hours} /> },
                ]}
              />
            </section>
          </>
        ),
        recorded: recorded === null ? null : <Recorded result={recorded} when={when(recorded.recordedAt)} />,
      }}
      action={checkStep}
      checkId={check.id}
      open={open}
      standing={standing}
      note={recorded?.note ?? null}
      admin={roles === null || allows(roles, "recordStudioPriceCheck")}
      initial={UNSENT}
    />
  );
}

/** The result recorded, in the place of its form: what was found, by whom and when, what it did, and the
 * note. */
function Recorded({ result, when }: { readonly result: CheckResult; readonly when: string }) {
  return (
    <div className="stack">
      <p className="strong">{outcomeWords(result.outcome)}</p>
      <p className="secondary">
        {t("priceChecks.check.recordedBy", { who: result.by ?? t("messages.report.team"), when })}
      </p>
      {result.outcome === "honoured" ? null : (
        <p>{t(result.withdrawn ? "priceChecks.check.withdrawn" : "priceChecks.check.held")}</p>
      )}
      {result.note === null ? null : (
        <div>
          <h3>{t("review.note")}</h3>
          <p className="kept-text">{result.note}</p>
        </div>
      )}
    </div>
  );
}
