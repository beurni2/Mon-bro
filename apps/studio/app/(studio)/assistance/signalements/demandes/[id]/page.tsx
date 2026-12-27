// S05 / Demande signalée (spec §19; studio §8.4, §12 FS-05; T7, T8, T9, T13, T14): one reported request, read
// with getStudioIntent, and the decisions an administrator takes from it (./flow.tsx). The request comes
// without its budget, which Studio never reads (T8), and with no phone, since a request carries none: the
// buyer only by the masked reference the API gives (T13). Only what the page shows reaches the browser
// (src/intents.ts pickIntent), the buyer's reference photos as links signed for this operator (T14). An id
// Studio wouldn't send, or a request the API doesn't show (one no one reported answers NOT_FOUND), is
// missing either way (T7); a role the page lacks gets the refused state; a session the API no longer
// takes (401) is signed out at /deconnexion. The queue's filters and page ride along in the address, for
// the way back above the title.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type StudioIntentBody } from "../../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import {
  cursorIn,
  decidable,
  filterOf,
  intentHref,
  intentIdOf,
  openReportIds,
  pickIntent,
} from "../../../../../../src/intents.ts";
import { allows } from "../../../../../../src/roles.ts";
import { t } from "../../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";
import { PageHead } from "../../../../head.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";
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
  const [result, roles] = await Promise.all([
    intentId === null
      ? null
      : call<StudioIntentBody>("getStudioIntent", {
          method: "get",
          path: `/v1/studio/intents/${encodeURIComponent(intentId)}`,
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
          <Refused operation="getStudioIntent" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  if (result === null || (!result.ok && result.kind === "error" && result.error.code === "NOT_FOUND")) {
    return (
      <PageHead title={t("moderation.request.notFoundTitle")}>
        <p>{t("moderation.request.notFound")}</p>
      </PageHead>
    );
  }
  const record = result.ok ? pickIntent(result.data) : null;
  // An answer for another request than the one asked for is no answer.
  if (record?.id !== intentId) {
    return (
      <>
        <PageHead title={t("moderation.request.unavailableTitle")} />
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
          <Link className="link-button" href={intentHref(id, filterOf(query), cursorIn(query))} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }
  return (
    <ModerationFlow
      record={record}
      openReports={openReportIds(record.reports)}
      decidable={decidable(record)}
      admin={{
        dismiss: roles === null || allows(roles, "dismissStudioIntentReports"),
        remove: roles === null || allows(roles, "removeStudioIntent"),
      }}
    />
  );
}
