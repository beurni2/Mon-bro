// S05 / Demande (handoff 3's F10 and F11; spec §19; ux §19; T7, T8, T9, T13, T14): one reported
// request, read with getStudioIntent, and the decisions an administrator takes from it (./flow.tsx).
// The request comes without its budget, which Studio never reads (T8), and with no phone, since a
// request carries none: the buyer only by the masked reference the API gives (T13). Only what the
// page shows reaches the browser (src/intents.ts pickIntent), the buyer's reference photos as links
// signed for this operator (T14). An id Studio wouldn't send, or a request the API doesn't show (one
// no one reported answers NOT_FOUND), is missing either way (T7); a role the page lacks gets the
// refused state; a session the API no longer takes (401) is signed out at /deconnexion. The queue's
// filters ride along in the address, for "Revenir à la file" (ux §19).
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type StudioIntentBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { decidable, filterOf, intentIdOf, openReportIds, pickIntent, queueHref } from "../../../../src/intents.ts";
import { allows } from "../../../../src/roles.ts";
import { t } from "../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../src/viewer.ts";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { ModerationFlow } from "./flow.tsx";

export const metadata: Metadata = { title: t("moderation.request.pageTitle") };

export default async function IntentPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const intentId = intentIdOf(id);
  const back = queueHref(filterOf(query));
  const section = t("moderation.section");
  const [result, roles, badge] = await Promise.all([
    intentId === null
      ? null
      : call<StudioIntentBody>("getStudioIntent", {
          method: "get",
          path: `/v1/studio/intents/${encodeURIComponent(intentId)}`,
          token: session.access_token,
          mock: await mockCookie(),
        }),
    viewerRoles(),
    environmentBadge(),
  ]);

  if (result !== null && !result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead section={section} badge={badge} title={t("refused.title")} />
          <Refused operation="getStudioIntent" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  if (result === null || (!result.ok && result.kind === "error" && result.error.code === "NOT_FOUND")) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("moderation.request.notFoundTitle")} />
        <StatusPanel tone="neutral" title={t("moderation.request.notFoundTitle")}>
          <p>{t("moderation.request.notFound")}</p>
          <Link className="link-button" href={back} prefetch={false}>
            {t("moderation.request.toQueue")}
          </Link>
        </StatusPanel>
      </>
    );
  }
  const record = result.ok ? pickIntent(result.data) : null;
  // An answer for another request than the one asked for is no answer.
  if (record?.id !== intentId) {
    const here = `/demandes/${encodeURIComponent(id)}${back === "/demandes" ? "" : back.slice("/demandes".length)}`;
    return (
      <>
        <PageHead section={section} badge={badge} title={t("moderation.request.unavailableTitle")} />
        <StatusPanel tone="critical" title={t("moderation.request.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <div className="actions-row">
            <Link className="link-button" href={here} prefetch={false}>
              {t("common.retry")}
            </Link>
            <Link className="link-button" href={back} prefetch={false}>
              {t("moderation.request.toQueue")}
            </Link>
          </div>
        </StatusPanel>
      </>
    );
  }
  const can = decidable(record);
  return (
    <ModerationFlow
      record={record}
      openReports={openReportIds(record.reports)}
      decidable={can}
      admin={{
        dismiss: allows(roles, "dismissStudioIntentReports"),
        remove: allows(roles, "removeStudioIntent"),
      }}
      roles={roles}
      badge={badge}
      back={back}
    />
  );
}
