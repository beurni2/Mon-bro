// S02 / Suggestion (cat §6.3; FQ55; T9, T13, T14), built from handoff 3's F30 components: one buyer's
// suggested product as Studio examines it, read with getStudioCatalogSuggestion, by its id alone:
// the contract gives Studio nothing of its buyer, so the page names none. Its category is named from
// the catalog's list (the contract's listCategories); when it can't be read, its id shows under a
// notice saying why. Then its steps (./flow.tsx): the suggestion, and its decisions through
// decideCatalogSuggestion (slice 4d). The suggestion goes to the browser with the contract's fields
// alone (src/suggestion-pick.ts).
// `?file=<state>&source=<source>` are the queue's filters, which "Revenir à la file" keeps (ux §19).
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks (403)
// shows the refused state; a suggestion the API doesn't show answers as missing (T7). When the
// overview can't say what the viewer's roles are, the decisions are offered and the API decides
// (docs/plans/stage-1-web.md, "The rail").
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type CategoryListBody, type SuggestionBody } from "../../../../../src/api.ts";
import { idOf } from "../../../../../src/catalog.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { allows } from "../../../../../src/roles.ts";
import { t } from "../../../../../src/strings.ts";
import { filtersOf, queueHref, submissionHref } from "../../../../../src/submissions.ts";
import { pickSuggestion } from "../../../../../src/suggestion-pick.ts";
import { environmentBadge, viewerRoles } from "../../../../../src/viewer.ts";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { SuggestionFlow } from "./flow.tsx";

export const metadata: Metadata = { title: t("catalog.suggestion.pageTitle") };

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
  const filters = filtersOf(await searchParams, "file");
  const back = queueHref(filters);
  const section = t("catalog.section");
  const suggestionId = idOf(id);
  const mock = await mockCookie();
  const [result, categories, roles, badge] = await Promise.all([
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
    environmentBadge(),
  ]);

  if (result !== null && !result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (result !== null && !result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("refused.title")} />
        <Refused
          operation="getStudioCatalogSuggestion"
          scope="page"
          roles={roles}
          reference={result.error.request_id}
        />
      </>
    );
  }
  // An id Studio wouldn't send, or a suggestion the API doesn't show: missing, whichever it is (T7).
  if (result === null || (!result.ok && result.kind === "error" && result.error.code === "NOT_FOUND")) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("catalog.suggestion.notFoundTitle")} />
        <StatusPanel tone="neutral" title={t("catalog.suggestion.notFoundTitle")}>
          <p>{t("catalog.suggestion.notFound")}</p>
          <Link className="link-button" href={back} prefetch={false}>
            {t("catalog.suggestion.back")}
          </Link>
        </StatusPanel>
      </>
    );
  }
  if (!result.ok) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("catalog.suggestion.unavailableTitle")} />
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
          <div className="actions-row">
            <Link className="link-button" href={submissionHref({ source: "buyer", id }, filters)} prefetch={false}>
              {t("common.retry")}
            </Link>
            <Link className="link-button" href={back} prefetch={false}>
              {t("catalog.suggestion.back")}
            </Link>
          </div>
        </StatusPanel>
      </>
    );
  }

  // The suggestion goes to its steps in the browser with the contract's fields alone (T9, T13).
  const suggestion = pickSuggestion(result.data);
  const canDecide = roles === null || allows(roles, "decideCatalogSuggestion");
  const now = suggestion.current ?? suggestion.suggested;
  const known = categories.ok ? new Map(categories.data.items.map((c) => [c.id, c.name])) : null;
  const category =
    now.category_id === undefined
      ? t("catalog.suggestion.categoryNone")
      : known === null
        ? now.category_id
        : (known.get(now.category_id) ?? t("catalog.proposal.categoryUnknown"));
  return (
    <SuggestionFlow
      suggestion={suggestion}
      category={category}
      categoriesAvailable={known !== null}
      badge={badge}
      roles={roles}
      now={result.answeredAt ?? null}
      back={back}
      filters={filters}
      canDecide={canDecide}
    />
  );
}
