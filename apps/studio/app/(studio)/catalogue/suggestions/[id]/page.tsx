// S02 / Suggestion (studio §6.2, §12 FS-02; cat §6.3; spec §6, §19; FQ54, FQ55): one buyer's suggestion
// as Studio examines it, read with getStudioCatalogSuggestion, and the decision on it
// (../../submission-flow.tsx). The contract gives Studio its reference and nothing of its buyer (T13).
// Its category, when the buyer chose one, is named from the catalog's list (listCategories), or by its
// id when that can't be read. `?statut=&source=&curseur=` are where the list was, which the way back
// returns to (src/areas.ts). A session the API no longer takes (401) is signed out at /deconnexion; a
// role the page lacks (403) shows the refused state and keeps the session; a suggestion the API
// doesn't show answers as missing (T7).
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type CategoryListBody, type SuggestionBody } from "../../../../../src/api.ts";
import { idOf } from "../../../../../src/catalog.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { waitsForStudio } from "../../../../../src/submission-decision.ts";
import { isDecided, placeInQueue, submissionHref } from "../../../../../src/submissions.ts";
import { pickSuggestion } from "../../../../../src/suggestion-pick.ts";
import { t } from "../../../../../src/strings.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { SubmissionFlow } from "../../submission-flow.tsx";
import { RECORD } from "../../submission-form.ts";
import { dates, Decided, SubmissionHead, SuggestionRecord } from "../../submission-record.tsx";

export const metadata: Metadata = { title: t("catalog.suggestion.title") };

export default async function SuggestionPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const { id } = await params;
  const at = placeInQueue(await searchParams);
  const suggestionId = idOf(id);
  const mock = await mockCookie();
  const [result, categories, roles] = await Promise.all([
    suggestionId === null
      ? null
      : call<SuggestionBody>("getStudioCatalogSuggestion", {
          method: "get",
          path: `/v1/studio/catalog-suggestions/${encodeURIComponent(suggestionId)}`,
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
          <Refused
            operation="getStudioCatalogSuggestion"
            scope="page"
            roles={roles}
            reference={result.error.request_id}
          />
        </>
      );
    }
  }
  // An id Studio wouldn't send, or a suggestion the API doesn't show: missing, whichever it is (T7).
  if (result === null || (!result.ok && result.kind === "error" && result.error.code === "NOT_FOUND")) {
    return (
      <PageHead title={t("catalog.suggestion.notFoundTitle")}>
        <p>{t("catalog.suggestion.notFound")}</p>
      </PageHead>
    );
  }
  if (!result.ok) {
    return (
      <>
        <PageHead title={t("catalog.suggestion.title")} />
        <StatusPanel tone="critical" title={t("catalog.suggestion.unavailableTitle")} role="alert">
          {result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={submissionHref({ source: "buyer", id }, at)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  // The suggestion with the contract's fields alone (T9, T13).
  const suggestion = pickSuggestion(result.data);
  const now = suggestion.current ?? suggestion.suggested;
  const when = dates(result.answeredAt ?? null, suggestion);
  const category =
    now.category_id === undefined
      ? t("catalog.suggestion.categoryNone")
      : categories.ok
        ? (categories.data.items.find((c) => c.id === now.category_id)?.name ?? t("catalog.proposal.categoryUnknown"))
        : t("catalog.proposal.categoryId", { id: now.category_id });
  const decided = isDecided(suggestion.status);
  return (
    <SubmissionFlow
      record={{
        source: "buyer",
        id: suggestion.id,
        version: suggestion.version,
        waiting: waitsForStudio(suggestion.status),
        decided,
        product: now.product_name,
        shop: null,
        consented: false,
        near: [],
        prepared: null,
      }}
      initial={RECORD}
      head={
        <SubmissionHead
          source="buyer"
          id={suggestion.id}
          status={suggestion.status}
          refreshed={result.answeredAt === undefined ? null : when(result.answeredAt)}
        />
      }
      goneHead={<SubmissionHead source="buyer" id={suggestion.id} />}
      main={<SuggestionRecord suggestion={suggestion} category={category} at={at} when={when} />}
      notice={null}
      outcome={
        decided ? <Decided source="buyer" record={suggestion} when={when} /> : <p>{t("catalog.suggestion.waiting")}</p>
      }
    />
  );
}
