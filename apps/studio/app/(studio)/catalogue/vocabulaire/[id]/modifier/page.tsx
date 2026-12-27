// S02 / Vocabulaire, a word changed (studio §4.4; ai §16.2, §17; ADR-041; T6, T7, T9, T54, T68): the
// word restated whole, of its own kind, with the reason (../../term-form.tsx). The word
// (getStudioVocabularyTerm, picked by src/vocabulary.ts pickTermDetail) gives the form's fields and the
// version sent as `If-Match`; the categories (listStudioCategories) what the form offers, each with its
// published schema's attributes (src/term-form.ts formCategories). A category the word names that the
// list doesn't hold stays in the form by its name, so a save never drops it unseen. The change is
// ../../term-steps.ts. A word retired has nothing to change: the page says so. The vocabulary is the
// administration's: another role gets the refused state; a session the API no longer takes (401) is
// signed out at /deconnexion; a word the API doesn't find, or this account can't see, is "Mot
// introuvable" (T7).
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
import { t } from "../../../../../../src/page-strings.ts";
import { formCategories, startOf } from "../../../../../../src/term-form.ts";
import { pickTermDetail, termHref, termIdOf, termPath, vocabularyPlaceOf } from "../../../../../../src/vocabulary.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";
import { PageHead } from "../../../../head.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";
import { NoTerm } from "../../no-term.tsx";
import { EditTermForm } from "../../term-form.tsx";

export const metadata: Metadata = { title: t("vocabulary.form.save.pageTitle") };

type Failed = Exclude<ApiResult<unknown>, { ok: true }>;

export default async function EditTermPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [asked, query] = await Promise.all([params, searchParams]);
  const id = termIdOf(asked.id);
  const place = vocabularyPlaceOf(query);
  // An address no term can have reads as a term the API doesn't find (T7).
  if (id === null) return <NoTerm />;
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
        <PageHead title={t("refused.title")} />
        <Refused
          operation="updateStudioVocabularyTerm"
          scope="page"
          roles={roles}
          {...(forbidden === undefined ? {} : { reference: forbidden.error.request_id })}
        />
      </>
    );
  }
  if (!read.ok && read.kind === "error" && read.error.code === "NOT_FOUND") return <NoTerm />;
  const detail = read.ok ? pickTermDetail(read.data) : null;
  if (detail === null || detail.term.id !== id || !categories.ok) {
    const first = failed[0];
    return (
      <>
        <PageHead title={t("vocabulary.form.save.pageTitle")} />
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
          <Link className="link-button" href={termHref(id, place, { below: "modifier" })} prefetch={false}>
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
        <PageHead title={t("vocabulary.form.save.title", { phrase: term.phrase })} />
        <p>{t("vocabulary.form.save.retired")}</p>
        <Link className="secondary-button" href={termHref(term.id, place)} prefetch={false}>
          {t("vocabulary.form.save.backToTerm")}
        </Link>
      </>
    );
  }
  return (
    <EditTermForm
      // A term read at another version starts the form again from it.
      key={`${term.id}@${String(term.version)}`}
      term={{ id: term.id, kind: term.kind, ...startOf(term) }}
      categories={formCategories(categories.data.items)}
      place={place}
      initial={{ view: "form" }}
    />
  );
}
