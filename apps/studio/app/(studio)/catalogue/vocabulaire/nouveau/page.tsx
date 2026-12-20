// S02 / Vocabulaire / Nouveau terme (handoff 4's F20, and F21 when the API refuses a field; ai §17;
// ADR-041; T6, T54, T68): a new local term, its kind, what it stands for or the categories a phrase is
// clarified between, and the reason (../term-form.tsx). The categories come from listStudioCategories,
// each with its published schema's attributes (src/term-form.ts formCategories; T9); the creation is
// ../term-steps.ts, under one key made with the page (T54). The vocabulary is the administration's:
// another role gets the refused state; a session the API no longer takes (401) is signed out at
// /deconnexion.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type StudioCategoryListBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { allows } from "../../../../../src/roles.ts";
import { t } from "../../../../../src/strings.ts";
import { formCategories } from "../../../../../src/term-form.ts";
import { environmentBadge, viewerRoles } from "../../../../../src/viewer.ts";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { CatalogSections } from "../../sections.tsx";
import { NewTermForm } from "../term-form.tsx";
import { createStateOf } from "../term-steps.ts";

export const metadata: Metadata = { title: t("vocabulary.form.create.title") };

const HERE = "/catalogue/vocabulaire/nouveau";

export default async function NewTermPage() {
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
  const head = { section: t("catalog.section"), badge };
  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  const forbidden = !result.ok && result.kind === "error" && result.error.code === "FORBIDDEN";
  if (forbidden || (roles !== null && !allows(roles, "createStudioVocabularyTerm"))) {
    return (
      <>
        <PageHead {...head} title={t("refused.title")} />
        <Refused
          operation="createStudioVocabularyTerm"
          scope="page"
          roles={roles}
          {...(forbidden ? { reference: result.error.request_id } : {})}
        />
      </>
    );
  }
  if (!result.ok) {
    return (
      <>
        <PageHead {...head} title={t("vocabulary.form.create.title")} />
        <CatalogSections current="vocabulary" />
        <StatusPanel tone="critical" title={t("vocabulary.form.unavailableTitle")} role="alert">
          {result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={HERE} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }
  return (
    <NewTermForm
      head={head}
      sections={<CatalogSections current="vocabulary" />}
      categories={formCategories(result.data.items)}
      roles={roles}
      initial={createStateOf(null)}
    />
  );
}
