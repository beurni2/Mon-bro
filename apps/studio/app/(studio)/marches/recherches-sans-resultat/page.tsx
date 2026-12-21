// S13 / Recherches sans résultat and its empty state (ai §17; cat §3.1; T68; FQ94), under Marchés,
// built from handoff 4's part 2 (F14 to F16): this month's searches that found nothing published, as
// FQ94 lets Studio see them: by category and normalized term, the category first as F14 draws it, with
// how many searches and the day of the last one, each only once three accounts or more searched it, in
// the API's order (the most searched first), naming no account, zone or time of day; a term with a
// digit or anything like a contact detail refuses the answer (FQ94, checked again here). Below 960
// points, F15's cards: the category, the term, each figure after its word, the button the whole width.
// For the administration, F14's "Ouvrir l’éditeur" opens the catalog's editor on a new family in the
// search's category: the founder decides there, and nothing is created from a search (cat §3.1), as the
// note under the rows says; with no row, F16 has no note. Pages follow the API's cursor (`?curseur=`),
// opaque to Studio; one the API refuses (INVALID_REQUEST naming `cursor`) reads the first page. Admin
// and support read it (the contract's roles, FQ94); a session the API no longer takes (401) is signed
// out at /deconnexion; a role the page lacks (403) shows the refused state and keeps the session. Each
// field is picked (src/usage.ts pickUnmetPage; T9).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { monthWords } from "../../../../src/ai.ts";
import { call, type UnmetSearchPageBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { allows } from "../../../../src/roles.ts";
import { t } from "../../../../src/strings.ts";
import { cursorOf, dayWords, editorHref, pickUnmetPage, unmetHref, unmetPath, whole } from "../../../../src/usage.ts";
import { environmentBadge, viewerRoles } from "../../../../src/viewer.ts";
import { Icon } from "../../../icons.tsx";
import { CircleCard } from "../../circle-card.tsx";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";

export const metadata: Metadata = { title: t("usage.unmet.title") };

export default async function UnmetSearchesPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const cursor = cursorOf((await searchParams)["curseur"]);
  const mock = await mockCookie();
  const [result, roles, badge] = await Promise.all([
    call<UnmetSearchPageBody>("listStudioUnmetSearches", {
      method: "get",
      path: unmetPath(cursor),
      token: session.access_token,
      mock,
    }),
    viewerRoles(),
    environmentBadge(),
  ]);
  const head = { section: t("usage.section"), badge };

  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    // A page's cursor the API no longer takes (an old link): the first page.
    if (cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") {
      redirect(unmetHref());
    }
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead {...head} title={t("refused.title")} />
          <Refused operation="listStudioUnmetSearches" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  const page = result.ok ? pickUnmetPage(result.data) : null;
  if (page === null) {
    return (
      <>
        <PageHead {...head} title={t("usage.unmet.title")} />
        <StatusPanel tone="critical" title={t("usage.unmet.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={unmetHref(cursor)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const now = page.serverTime;
  // The catalog's editor is the administration's (cat §13.1): support reads the searches alone.
  const editor = roles === null || allows(roles, "createCatalogFamily");
  return (
    <>
      <PageHead {...head} title={t("usage.unmet.title")}>
        <p className="secondary">{t("usage.unmet.subtitle", { month: monthWords(now.slice(0, 7)) })}</p>
        <p className="secondary">{t("common.refreshed", { time: formatDateTime(now, { now }) })}</p>
      </PageHead>
      {page.items.length === 0 ? (
        cursor === null ? (
          <CircleCard id="empty" icon="list" tone="neutral" title={t("usage.unmet.emptyTitle")}>
            <p>{t("usage.unmet.empty")}</p>
          </CircleCard>
        ) : (
          // A later page with nothing left: the month's terms were all on the pages before.
          <CircleCard id="empty" icon="list" tone="neutral" title={t("usage.unmet.emptyLaterTitle")} />
        )
      ) : (
        // The roles keep the table's meaning for assistive technology when it stacks below 960
        // points into F15's cards (globals.css).
        <table className="datatable cards pairs unmet" role="table">
          <caption className="visually-hidden">{t("usage.unmet.caption")}</caption>
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">
                {t("usage.unmet.colGroup")}
              </th>
              <th scope="col" role="columnheader">
                {t("usage.unmet.colSearches")}
              </th>
              <th scope="col" role="columnheader">
                {t("usage.unmet.colLast")}
              </th>
              {editor ? (
                <th scope="col" role="columnheader">
                  {t("usage.unmet.colAction")}
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {page.items.map((item) => (
              <tr key={`${item.category?.id ?? ""} ${item.term}`} role="row">
                <th scope="row" role="rowheader">
                  <span className="category">{item.category?.name ?? t("usage.unmet.noCategory")}</span>
                  <span className="cell-line term">{item.term}</span>
                </th>
                <td role="cell" data-label={t("usage.unmet.colSearches")}>
                  {whole(item.searches)}
                </td>
                <td role="cell" data-label={t("usage.unmet.colLast")}>
                  {dayWords(item.lastSearchedOn)}
                </td>
                {editor ? (
                  <td role="cell" className="change">
                    <Link className="secondary-button" href={editorHref(item)} prefetch={false}>
                      {t("usage.unmet.add")}
                      <span className="visually-hidden">{t("usage.unmet.addFor", { term: item.term })}</span>
                    </Link>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {page.next === null && cursor === null ? null : (
        <nav className="actions-row" aria-label={t("usage.unmet.pages")}>
          {page.next === null ? null : (
            <Link className="link-button" href={unmetHref(page.next)} prefetch={false}>
              {t("usage.unmet.next")}
              <Icon name="chevron" />
            </Link>
          )}
          {cursor === null ? null : (
            <Link className="link-button" href={unmetHref()} prefetch={false}>
              {t("usage.unmet.first")}
            </Link>
          )}
        </nav>
      )}
      {page.items.length === 0 ? null : (
        <CircleCard id="nothing-created" icon="info" tone="neutral" title={t("usage.unmet.noteTitle")}>
          <p>{t("usage.unmet.note")}</p>
        </CircleCard>
      )}
    </>
  );
}
