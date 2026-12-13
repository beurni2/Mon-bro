// S02 / Suggestion (cat §6.3; FQ55; T13, T14), built from handoff 3's F30 components: one buyer's
// suggested product as Studio examines it, read with getStudioCatalogSuggestion, by its id alone:
// the contract gives Studio nothing of its buyer, so the page names none. "Description de
// l’acheteur": the product as it stands after the buyer's latest answer (its name, brand, category,
// attributes and what else the buyer wrote, as written after the app's warning, FQ80) and, when the
// buyer corrected it, the original; Studio's requests and the buyer's answers (../../exchanges.tsx);
// the other waiting submissions of its duplicate group (Studio's alone, cat §6.2); once decided, the
// entry it resolved to or the reason the buyer reads, when and by whom. Deciding comes with slice
// 4d (decideCatalogSuggestion). A server component: only its words reach the browser.
// `?file=<state>&source=<source>` are the queue's filters, which "Revenir à la file" keeps (ux §19).
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks (403)
// shows the refused state; a suggestion the API doesn't show answers as missing (T7).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type CategoryListBody, type SuggestionBody } from "../../../../../src/api.ts";
import { idOf } from "../../../../../src/catalog.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { t } from "../../../../../src/strings.ts";
import {
  filtersOf,
  isDecided,
  queueHref,
  statusWord,
  submissionHref,
  suggestedLine,
} from "../../../../../src/submissions.ts";
import { environmentBadge, viewerRoles } from "../../../../../src/viewer.ts";
import { CircleCard } from "../../../circle-card.tsx";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { ExchangesCard } from "../../exchanges.tsx";
import { GroupCard } from "../../group.tsx";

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

  const suggestion = result.data;
  const today = result.answeredAt ?? suggestion.decided_at ?? suggestion.created_at;
  const when = (at: string) => formatDateTime(at, { now: today });
  const now = suggestion.current ?? suggestion.suggested;
  const known = categories.ok ? new Map(categories.data.items.map((c) => [c.id, c.name])) : null;
  const category =
    now.category_id === undefined
      ? t("catalog.suggestion.categoryNone")
      : known === null
        ? now.category_id
        : (known.get(now.category_id) ?? t("catalog.proposal.categoryUnknown"));
  const decided = isDecided(suggestion.status);
  return (
    <>
      <PageHead section={section} badge={badge} title={t("catalog.suggestion.title")}>
        <p className="secondary">
          {`${t("catalog.suggestion.lead", { id: suggestion.id })}\u00A0· ${statusWord(suggestion.status)}`}
        </p>
      </PageHead>
      {known === null ? <p className="notice">{t("catalog.proposal.categoriesUnavailable")}</p> : null}
      <div className="recordgrid">
        <div className="stack">
          <section className="card" aria-labelledby="product">
            <h2 id="product">{t("catalog.suggestion.describedTitle")}</h2>
            <p className="strong">{now.product_name}</p>
            <dl className="rows">
              <div className="row">
                <dt>{t("catalog.suggestion.category")}</dt>
                <dd>{category}</dd>
              </div>
              {now.brand === undefined ? null : (
                <div className="row">
                  <dt>{t("catalog.suggestion.brand")}</dt>
                  <dd>{now.brand}</dd>
                </div>
              )}
              {(now.attributes ?? []).map((attribute) => (
                <div key={attribute.key} className="row">
                  <dt>{attribute.label}</dt>
                  <dd>{attribute.display}</dd>
                </div>
              ))}
              <div className="row">
                <dt>{t("catalog.proposal.state")}</dt>
                <dd>{statusWord(suggestion.status)}</dd>
              </div>
              <div className="row">
                <dt>{t("catalog.suggestion.received")}</dt>
                <dd>{when(suggestion.created_at)}</dd>
              </div>
            </dl>
            {now.details === undefined ? null : (
              <div className="said">
                <h3>{t("catalog.suggestion.details")}</h3>
                <p className="kept-text">{now.details}</p>
              </div>
            )}
            {suggestion.current === undefined ? null : (
              <div className="said">
                <h3>{t("catalog.suggestion.asSentTitle")}</h3>
                <p>{suggestedLine(suggestion.suggested)}</p>
              </div>
            )}
          </section>
          <p className="notice">{t("catalog.suggestion.anonymous")}</p>
          <ExchangesCard
            exchanges={suggestion.exchanges}
            today={today}
            title={t("catalog.suggestion.exchangesTitle")}
            answer={(date) => t("catalog.suggestion.answer", { date })}
            internalNote={t("catalog.suggestion.internalNote")}
            correctedLine={suggestedLine}
          />
        </div>
        <div className="stack">
          {decided ? (
            <CircleCard
              id="decision"
              icon={suggestion.status === "resolved" ? "check" : "warning"}
              tone={suggestion.status === "resolved" ? "confirmed" : "neutral"}
              title={statusWord(suggestion.status)}
            >
              <dl className="rows">
                {suggestion.entry === undefined ? null : (
                  <div className="row">
                    <dt>{t("catalog.suggestion.entry")}</dt>
                    <dd>
                      <Link
                        className="link-button"
                        href={`/catalogue/produits/${encodeURIComponent(suggestion.entry.id)}`}
                        prefetch={false}
                      >
                        {suggestion.entry.title}
                      </Link>
                    </dd>
                  </div>
                )}
                {suggestion.decided_at === undefined ? null : (
                  <div className="row">
                    <dt>{t("catalog.proposal.decidedAt")}</dt>
                    <dd>{when(suggestion.decided_at)}</dd>
                  </div>
                )}
                {suggestion.decided_by?.display_name === undefined ? null : (
                  <div className="row">
                    <dt>{t("catalog.proposal.decidedBy")}</dt>
                    <dd>{suggestion.decided_by.display_name}</dd>
                  </div>
                )}
              </dl>
              {suggestion.status === "resolved" ? <p>{t("catalog.suggestion.resolvedNote")}</p> : null}
              {suggestion.reason === undefined ? null : (
                <div className="said">
                  <h3>{t("catalog.suggestion.reason")}</h3>
                  <p className="kept-text">{suggestion.reason}</p>
                </div>
              )}
            </CircleCard>
          ) : (
            <CircleCard id="waiting" icon="clock" tone="neutral" title={statusWord(suggestion.status)}>
              <p>
                {suggestion.status === "needs_information"
                  ? t("catalog.suggestion.waitingBuyer")
                  : t("catalog.suggestion.decideLater")}
              </p>
            </CircleCard>
          )}
          <GroupCard group={suggestion.duplicates} filters={filters} />
        </div>
      </div>
      <div className="actions-row">
        <Link className="link-button" href={back} prefetch={false}>
          {t("catalog.suggestion.back")}
        </Link>
      </div>
    </>
  );
}
