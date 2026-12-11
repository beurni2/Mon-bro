// S02 / Schémas de catégorie's new category (cat §3.1; FQ76): its name and the category it goes
// under, at most two deep, so it's at most three (the contract's StudioCategory.depth); its schema
// starts as an empty draft. Built from components: F23 draws no creation (T50). The parents come from
// listStudioCategories; the creation is ./create.ts. Another role than an administrator's gets the
// refused state; a session the API no longer takes (401) is signed out at /deconnexion.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type StudioCategoryListBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { allows } from "../../../../../src/roles.ts";
import { parentChoices } from "../../../../../src/schemas.ts";
import { t } from "../../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../../src/viewer.ts";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { createStateOf } from "./create.ts";
import { CreateFlow } from "./flow.tsx";

export const metadata: Metadata = { title: t("catalog.schemas.createTitle") };

export default async function NewCategoryPage() {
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
  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  const forbidden = !result.ok && result.kind === "error" && result.error.code === "FORBIDDEN";
  if (forbidden || (roles !== null && !allows(roles, "createStudioCategory"))) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("refused.title")} />
        <Refused
          operation="createStudioCategory"
          scope="page"
          roles={roles}
          {...(forbidden ? { reference: result.error.request_id } : {})}
        />
      </>
    );
  }
  const head = (
    <PageHead section={section} badge={badge} title={t("catalog.schemas.createTitle")}>
      <p className="secondary">{t("catalog.schemas.createSub")}</p>
    </PageHead>
  );
  if (!result.ok) {
    return (
      <>
        {head}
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
          <Link className="link-button" href="/catalogue/schemas/nouvelle" prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }
  return (
    <>
      {head}
      <CreateFlow parents={parentChoices(result.data.items)} initial={createStateOf(null)} />
    </>
  );
}
