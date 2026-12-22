// S02 / Schémas de catégorie, the tree (handoff 3's F23; cat §3.1): every category, parents before
// their children (listStudioCategories), each opening its schema (./[id]/). No category is chosen
// here, so the page says to choose one; an empty tree says so, apart, with "Créer une catégorie"
// (./nouvelle, an administrator's; built from components, F23 draws no creation). The schemas are an
// administrator's (cat §13.1): another role gets the refused state. A session the API no longer takes
// (401) is signed out at /deconnexion.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type StudioCategoryListBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { allows } from "../../../../src/roles.ts";
import { treeOf } from "../../../../src/schemas.ts";
import { t } from "../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../src/viewer.ts";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { CategoryTree } from "./tree.tsx";

export const metadata: Metadata = { title: t("catalog.schemas.pageTitle") };

export default async function SchemasPage() {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [result, roles, badge] = await Promise.all([
    call<StudioCategoryListBody>("listStudioCategories", {
      method: "get",
      path: "/v1/studio/categories",
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
    environmentBadge(),
  ]);
  const section = t("catalog.section");
  const title = t("catalog.schemas.title");

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("refused.title")} />
        <Refused operation="listStudioCategories" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  // "Dernière actualisation" from the answer read (T52), once there's one to show.
  const head = (answeredAt?: string) => (
    <PageHead section={section} badge={badge} title={title}>
      <p className="secondary">{t("catalog.schemas.sub")}</p>
      {answeredAt === undefined ? null : (
        <p className="secondary">{t("common.refreshed", { time: formatDateTime(answeredAt, { now: answeredAt }) })}</p>
      )}
    </PageHead>
  );
  if (!result.ok) {
    return (
      <>
        {head()}
        <StatusPanel tone="critical" title={t("catalog.schemas.unavailableTitle")} role="alert">
          {result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href="/catalogue/schemas" prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }
  const canCreate = roles === null || allows(roles, "createStudioCategory");
  const create = canCreate ? (
    <Link className="secondary-button wide-button" href="/catalogue/schemas/nouvelle" prefetch={false}>
      {t("catalog.schemas.create")}
    </Link>
  ) : null;
  if (result.data.items.length === 0) {
    return (
      <>
        {head(result.answeredAt)}
        <StatusPanel tone="neutral" icon="list" title={t("catalog.schemas.emptyTitle")}>
          <p>{t("catalog.schemas.empty")}</p>
          {create}
        </StatusPanel>
      </>
    );
  }
  return (
    <>
      {head(result.answeredAt)}
      {create}
      <div className="recordgrid">
        <div className="stack">
          <CategoryTree nodes={treeOf(result.data.items)} current={null} />
        </div>
        <div className="stack">
          <p className="notice">{t("catalog.schemas.choose")}</p>
        </div>
      </div>
    </>
  );
}
