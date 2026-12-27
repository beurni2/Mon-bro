// S02 / Types de boutique, a new type (studio §6.4; cat §2.1, §3.1): its name and the categories it
// presents; its families are added once it exists (../[id]/modifier). The categories come from
// listStudioCategories; the creation is ../steps.ts, under one key made with the page (T54). Another
// role than an administrator's gets the refused state; a session the API no longer takes (401) is
// signed out at /deconnexion.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type StudioCategoryListBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { allows } from "../../../../../src/roles.ts";
import { categoryChoices } from "../../../../../src/schemas.ts";
import { t } from "../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { createStateOf } from "../steps.ts";
import { NewTypeForm } from "../type-form.tsx";

export const metadata: Metadata = { title: t("catalog.shopTypes.newTitle") };

export default async function NewShopTypePage() {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [result, roles] = await Promise.all([
    call<StudioCategoryListBody>("listStudioCategories", {
      method: "get",
      path: "/v1/studio/categories",
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
  ]);
  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  const forbidden = !result.ok && result.kind === "error" && result.error.code === "FORBIDDEN";
  if (forbidden || (roles !== null && !allows(roles, "createShopType"))) {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused
          operation="createShopType"
          scope="page"
          roles={roles}
          {...(forbidden ? { reference: result.error.request_id } : {})}
        />
      </>
    );
  }
  const head = (
    <PageHead title={t("catalog.shopTypes.newTitle")}>
      <p>{t("catalog.shopTypes.newSub")}</p>
    </PageHead>
  );
  if (!result.ok) {
    return (
      <>
        {head}
        <StatusPanel tone="critical" title={t("catalog.shopTypes.unavailableTitle")} role="alert">
          {result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href="/catalogue/types/nouveau" prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }
  return (
    <>
      {head}
      <NewTypeForm categories={categoryChoices(result.data.items)} initial={createStateOf(null)} />
    </>
  );
}
