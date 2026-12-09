// S03 / Dossier (handoff 1's F52; spec §18, §19; ux §19, §27): one verification as Studio examines
// it, then its steps (./flow.tsx): a document read with a reason (handoff 2's F39 to F41), a request
// for information (F53), a decision (F54) or a rejection (F42), the decision recorded (F43), and a
// dossier that changed meanwhile (F44). Support reads the dossier without the actions (spec §32).
// Categories are named from the catalog's list (the contract's listCategories); when it can't be
// read, the dossier shows their ids under a notice saying why. `?file=<status>` is the queue's filter
// the dossier was opened from, which "Revenir à la file" keeps (ux §19: preserve queue filters).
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
import { statusOf } from "../../../../src/verification.ts";
import { environmentBadge, viewerRoles } from "../../../../src/viewer.ts";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { idOf } from "./steps.ts";
import { VerificationFlow, type CategoryNames } from "./flow.tsx";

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
  const filter = statusOf((await searchParams)["file"]);
  const back = filter === null ? "/boutiques" : `/boutiques?statut=${filter}`;
  const section = t("verification.section");
  const verificationId = idOf(id);
  const mock = await mockCookie();
  const [result, categories, roles, badge] = await Promise.all([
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
    environmentBadge(),
  ]);

  if (result !== null && !result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (result !== null && !result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("refused.title")} />
        <Refused operation="getStudioVerification" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  // An id Studio wouldn't send, or a dossier the API doesn't show: missing, whichever it is (T7).
  if (result === null || (!result.ok && result.kind === "error" && result.error.code === "NOT_FOUND")) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("verification.dossier.notFoundTitle")} />
        <StatusPanel tone="neutral" title={t("verification.dossier.notFoundTitle")}>
          <p>{t("verification.dossier.notFound")}</p>
          <Link className="link-button" href={back} prefetch={false}>
            {t("verification.dossier.back")}
          </Link>
        </StatusPanel>
      </>
    );
  }
  if (!result.ok) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("verification.dossier.unavailableTitle")} />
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
          <div className="actions-row">
            <Link
              className="link-button"
              href={`/boutiques/${encodeURIComponent(id)}${filter === null ? "" : `?file=${filter}`}`}
              prefetch={false}
            >
              {t("common.retry")}
            </Link>
            <Link className="link-button" href={back} prefetch={false}>
              {t("verification.dossier.back")}
            </Link>
          </div>
        </StatusPanel>
      </>
    );
  }

  const verification = result.data;
  const known = categories.ok ? new Map(categories.data.items.map((c) => [c.id, c.name])) : null;
  const names: CategoryNames = {
    available: known !== null,
    names: verification.merchant.category_ids.map((categoryId) =>
      known === null ? categoryId : (known.get(categoryId) ?? t("verification.dossier.categoryUnknown")),
    ),
  };
  return (
    <VerificationFlow
      verification={verification}
      categories={names}
      badge={badge}
      roles={roles}
      now={result.answeredAt ?? null}
      back={back}
      canDecide={roles === null || allows(roles, "decideVerification")}
      canRead={roles === null || allows(roles, "createDocumentReadUrl")}
    />
  );
}
