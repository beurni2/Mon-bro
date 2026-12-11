// S02 / Schémas de catégorie's draft editor (F23; cat §3.1; T64): the next version of a category's
// attribute schema, from its draft or, with none, from its version published ("Préparer la version
// N"). The category is read with getStudioCategory and picked field by field (src/schemas.ts
// pickedCategory), and the editor gets only what it needs (editedOf, T9); the editor is ./editor.tsx
// and its save ./save.ts. A category holding a type Studio doesn't know isn't edited. An id Studio wouldn't send,
// or a category the API doesn't show, is missing either way (T7); another role than an
// administrator's gets the refused state; a session the API no longer takes (401) is signed out at
// /deconnexion.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call } from "../../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { allows } from "../../../../../../src/roles.ts";
import { categoryIdOf, editedOf, pickedCategory, type StudioCategory } from "../../../../../../src/schemas.ts";
import { t } from "../../../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../../../src/viewer.ts";
import { PageHead } from "../../../../head.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";
import { SchemaEditor } from "./editor.tsx";

export const metadata: Metadata = { title: t("catalog.schemas.pageTitle") };

export default async function DraftPage({ params }: { readonly params: Promise<{ readonly id: string }> }) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const { id } = await params;
  const categoryId = categoryIdOf(id);
  const [read, roles, badge] = await Promise.all([
    categoryId === null
      ? null
      : call<StudioCategory>("getStudioCategory", {
          method: "get",
          path: `/v1/studio/categories/${encodeURIComponent(categoryId)}`,
          token: session.access_token,
          mock: await mockCookie(),
        }),
    viewerRoles(),
    environmentBadge(),
  ]);
  const section = t("catalog.section");

  if (read !== null && !read.ok && read.kind === "error" && read.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  const forbidden = read !== null && !read.ok && read.kind === "error" && read.error.code === "FORBIDDEN";
  if (forbidden || (roles !== null && !allows(roles, "saveCategorySchemaDraft"))) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("refused.title")} />
        <Refused
          operation="saveCategorySchemaDraft"
          scope="page"
          roles={roles}
          {...(forbidden ? { reference: read.error.request_id } : {})}
        />
      </>
    );
  }
  const back = (
    <Link className="link-button" href="/catalogue/schemas" prefetch={false}>
      {t("catalog.schemas.back")}
    </Link>
  );
  if (
    read === null ||
    (!read.ok && read.kind === "error" && read.error.code === "NOT_FOUND") ||
    (read.ok && read.data.id !== categoryId)
  ) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("catalog.schemas.notFoundTitle")} />
        <StatusPanel tone="neutral" title={t("catalog.schemas.notFoundTitle")}>
          <p>{t("catalog.schemas.notFound")}</p>
          {back}
        </StatusPanel>
      </>
    );
  }
  const category = read.ok ? pickedCategory(read.data) : null;
  if (!read.ok || category === null) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("catalog.schemas.unavailableTitle")} />
        <StatusPanel tone="critical" title={t("catalog.schemas.unavailableTitle")} role="alert">
          {!read.ok && read.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: read.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link
            className="link-button"
            href={`/catalogue/schemas/${encodeURIComponent(id)}/brouillon`}
            prefetch={false}
          >
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }
  const { published, draft } = category;
  const sub =
    draft !== null
      ? t("catalog.schemas.editSubDraft", {
          number: draft.number,
          at: formatDateTime(draft.at, { now: read.answeredAt ?? draft.at }),
        })
      : published !== null
        ? t("catalog.schemas.editSubNew", { number: published.number + 1, from: published.number })
        : t("catalog.schemas.editSubFirst");
  return (
    <>
      <PageHead section={section} badge={badge} title={t("catalog.schemas.editTitle", { name: category.name })}>
        <p className="secondary">{sub}</p>
      </PageHead>
      <SchemaEditor category={editedOf(category)} />
    </>
  );
}
