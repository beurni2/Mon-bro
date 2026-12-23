// S03 / Dossier (studio §7.2; spec §18, §19; ux §19, §27): one shop's verification as Studio examines
// it (./record.tsx), and Studio's decision on it (./flow.tsx). Support reads it without the actions
// or the documents (spec §32). Categories are named from the catalog's list (the contract's
// listCategories); when it can't be read, their ids show, said as such. The address carries where the
// list was, for the way back (src/areas.ts).
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks (403)
// shows the refused state and keeps the session; a dossier the API doesn't show answers as missing
// (T7). When the overview can't say what the viewer's roles are, the actions are offered and the API
// decides (docs/plans/stage-1-web.md, "The rail").
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type CategoryListBody, type VerificationBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { allows } from "../../../../src/roles.ts";
import { t } from "../../../../src/strings.ts";
import { decidable, fileHref, placeInFiles } from "../../../../src/verification.ts";
import { viewerRoles } from "../../../../src/viewer.ts";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { VerificationFlow } from "./flow.tsx";
import {
  Answered,
  dates,
  isDecided,
  scopeOf,
  VerificationHead,
  VerificationHistory,
  VerificationRecord,
} from "./record.tsx";
import { idOf } from "./steps.ts";

export const metadata: Metadata = { title: t("verification.dossier.pageTitle") };

export default async function VerificationPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const { id } = await params;
  const at = placeInFiles(await searchParams);
  const verificationId = idOf(id);
  const mock = await mockCookie();
  const [result, categories, roles] = await Promise.all([
    verificationId === null
      ? null
      : call<VerificationBody>("getStudioVerification", {
          method: "get",
          path: `/v1/studio/verifications/${encodeURIComponent(verificationId)}`,
          token: session.access_token,
          mock,
        }),
    call<CategoryListBody>("listCategories", { method: "get", path: "/v1/categories", mock }),
    viewerRoles(),
  ]);

  if (result !== null && !result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="getStudioVerification" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  // An id Studio wouldn't send, or a dossier the API doesn't show: missing, whichever it is (T7).
  if (result === null || (!result.ok && result.kind === "error" && result.error.code === "NOT_FOUND")) {
    return (
      <PageHead title={t("verification.dossier.notFoundTitle")}>
        <p>{t("verification.dossier.notFound")}</p>
      </PageHead>
    );
  }
  if (!result.ok) {
    return (
      <>
        <PageHead title={t("verification.dossier.pageTitle")} />
        <StatusPanel tone="critical" title={t("verification.dossier.unavailableTitle")} role="alert">
          {result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={fileHref(id, at)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const verification = result.data;
  const when = dates(result.answeredAt ?? null, verification);
  const known = categories.ok ? new Map(categories.data.items.map((c) => [c.id, c.name])) : null;
  const names = verification.merchant.category_ids.map((categoryId) =>
    known === null
      ? t("verification.dossier.categoryId", { id: categoryId })
      : (known.get(categoryId) ?? t("verification.dossier.categoryUnknown")),
  );
  return (
    <VerificationFlow
      record={{
        id: verification.id,
        version: verification.version,
        waiting: decidable(verification.status),
        decided: isDecided(verification.status),
        canDecide: roles === null || allows(roles, "decideVerification"),
        scope: scopeOf(verification),
        several: verification.branches.length > 1,
        plansChecked: verification.campaign_eligibility.status === "eligible",
      }}
      head={
        <VerificationHead
          verification={verification}
          when={when}
          refreshed={result.answeredAt === undefined ? null : when(result.answeredAt)}
        />
      }
      goneHead={<PageHead title={t("verification.dossier.pageTitle")} />}
      main={
        <VerificationRecord
          verification={verification}
          categories={names}
          canRead={roles === null || allows(roles, "createDocumentReadUrl")}
          when={when}
        />
      }
      history={<VerificationHistory verification={verification} when={when} />}
      outcome={<Answered verification={verification} when={when} />}
    />
  );
}
