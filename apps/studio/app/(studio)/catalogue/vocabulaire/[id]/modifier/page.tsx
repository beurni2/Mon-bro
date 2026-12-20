// S02 / Vocabulaire / Modifier (F22's "Modifier", built from F20's form; F21 when the API refuses a
// field; ai §16.2, §17; ADR-041; T6, T7, T9, T54, T68): the term restated whole, of its own kind, with
// the reason (../../term-form.tsx). The term and the categories are read together: the term
// (getStudioVocabularyTerm, picked by src/vocabulary.ts pickTermDetail) gives the form's fields and
// the version sent as `If-Match`; the categories (listStudioCategories) what the form offers, each
// with its published schema's attributes (src/term-form.ts formCategories). A category the term names
// that the list doesn't hold stays in the form by its name, so a save never drops it unseen. The
// change is ../../term-steps.ts. A term retired has nothing to change: its page says so. The
// vocabulary is the administration's: another role gets the refused state; a session the API no
// longer takes (401) is signed out at /deconnexion; a term the API doesn't find, or this account
// can't see, is "Terme introuvable" (T7).
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import {
  call,
  type ApiResult,
  type StudioCategoryListBody,
  type VocabularyTermDetailBody,
} from "../../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { allows } from "../../../../../../src/roles.ts";
import { t } from "../../../../../../src/strings.ts";
import { formCategories, startOf } from "../../../../../../src/term-form.ts";
import { pickTermDetail, termHref, termIdOf, termPath } from "../../../../../../src/vocabulary.ts";
import { environmentBadge, viewerRoles } from "../../../../../../src/viewer.ts";
import { Icon } from "../../../../../icons.tsx";
import { CircleCard } from "../../../../circle-card.tsx";
import { PageHead } from "../../../../head.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";
import { CatalogSections } from "../../../sections.tsx";
import { EditTermForm } from "../../term-form.tsx";

export const metadata: Metadata = { title: t("vocabulary.form.save.title") };

const LIST = "/catalogue/vocabulaire";

type Failed = Exclude<ApiResult<unknown>, { ok: true }>;

export default async function EditTermPage({ params }: { readonly params: Promise<{ readonly id: string }> }) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const id = termIdOf((await params).id);
  const badge = await environmentBadge();
  const head = { section: t("catalog.section"), badge };
  // An address no term can have reads as a term the API doesn't find (T7).
  if (id === null) return <NotFound head={head} />;
  const mock = await mockCookie();
  const [read, categories, roles] = await Promise.all([
    call<VocabularyTermDetailBody>("getStudioVocabularyTerm", {
      method: "get",
      path: termPath(id),
      token: session.access_token,
      mock,
    }),
    call<StudioCategoryListBody>("listStudioCategories", {
      method: "get",
      path: "/v1/studio/categories",
      token: session.access_token,
      mock,
    }),
    viewerRoles(),
  ]);
  const failed = [read, categories].filter((result): result is Failed => !result.ok);
  const refusal = (code: string) =>
    failed.find((result) => result.kind === "error" && result.error.code === code) as
      Extract<Failed, { kind: "error" }> | undefined;
  if (refusal("UNAUTHENTICATED") !== undefined) redirect("/deconnexion?motif=session");
  const forbidden = refusal("FORBIDDEN");
  if (forbidden !== undefined || (roles !== null && !allows(roles, "updateStudioVocabularyTerm"))) {
    return (
      <>
        <PageHead {...head} title={t("refused.title")} />
        <Refused
          operation="updateStudioVocabularyTerm"
          scope="page"
          roles={roles}
          {...(forbidden === undefined ? {} : { reference: forbidden.error.request_id })}
        />
      </>
    );
  }
  if (!read.ok && read.kind === "error" && read.error.code === "NOT_FOUND") return <NotFound head={head} />;
  const detail = read.ok ? pickTermDetail(read.data) : null;
  if (detail === null || detail.term.id !== id || !categories.ok) {
    const first = failed[0];
    return (
      <>
        <PageHead {...head} title={t("vocabulary.form.save.title")} />
        <CatalogSections current="vocabulary" />
        <StatusPanel tone="critical" title={t("vocabulary.form.unavailableTitle")} role="alert">
          {first !== undefined && first.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: first.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={`${termHref(id)}/modifier`} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }
  const { term } = detail;
  if (term.status === "retired") {
    return (
      <>
        <PageHead {...head} title={t("vocabulary.form.save.title")} />
        <CatalogSections current="vocabulary" />
        <CircleCard id="retired" icon="info" tone="neutral" title={t("vocabulary.term.retiredTitle")}>
          <p>{t("vocabulary.form.save.retired")}</p>
          <Link className="link-button" href={termHref(term.id)} prefetch={false}>
            {t("vocabulary.form.save.backToTerm")}
            <Icon name="chevron" />
          </Link>
        </CircleCard>
      </>
    );
  }
  return (
    <EditTermForm
      // A term read at another version starts the form again from it.
      key={`${term.id}@${String(term.version)}`}
      head={head}
      sections={<CatalogSections current="vocabulary" />}
      term={{ id: term.id, kind: term.kind, ...startOf(term) }}
      categories={formCategories(categories.data.items)}
      roles={roles}
      initial={{ view: "form" }}
    />
  );
}

/** A term the API doesn't find, or an address no term can have: one page for both (T7). */
function NotFound({ head }: { readonly head: { readonly section: string; readonly badge: string | null } }) {
  return (
    <>
      <PageHead {...head} title={t("vocabulary.term.notFoundTitle")} />
      <CatalogSections current="vocabulary" />
      <CircleCard id="not-found" icon="info" tone="neutral" title={t("vocabulary.term.notFoundTitle")}>
        <p>{t("vocabulary.term.notFound")}</p>
        <Link className="link-button" href={LIST} prefetch={false}>
          {t("vocabulary.term.back")}
          <Icon name="chevron" />
        </Link>
      </CircleCard>
    </>
  );
}
