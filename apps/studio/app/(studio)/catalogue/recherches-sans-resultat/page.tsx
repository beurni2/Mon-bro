// S13 / Recherches sans résultat (studio §6.5, §14.3; ai §17; cat §3.1; T68; FQ94;
// docs/plans/studio-redesign.md, slice 5b): this month's searches that found nothing published, as FQ94
// lets Studio see them: the term as the API writes it, its category, how many searches and the day of the
// last one, each only once three accounts or more searched it, in the API's order (the most searched
// first), naming no account, zone or time of day; a term with a digit or anything like a contact detail
// refuses the answer (FQ94, checked again here). For the administration, "Ajouter un produit" opens the
// catalog's own way to add one, in the search's category: the founder decides there, and nothing is
// created from a search (cat §3.1). Pages follow the API's cursor (`?curseur=`), opaque to Studio: one it
// refuses (INVALID_REQUEST naming `cursor`), or one with nothing left, reads the first page. Admin and
// support read it (the contract's roles, FQ94); a session the API no longer takes (401) is signed out at
// /deconnexion; a role the page lacks (403) shows the refused state and keeps the session. Each field is
// picked (src/usage.ts pickUnmetPage; T9).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { monthWords } from "../../../../src/ai.ts";
import { call, type UnmetSearchPageBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { allows } from "../../../../src/roles.ts";
import { t } from "../../../../src/page-strings.ts";
import { cursorOf, dayWords, editorHref, pickUnmetPage, unmetHref, unmetPath, whole } from "../../../../src/usage.ts";
import { viewerRoles } from "../../../../src/viewer.ts";
import { Empty } from "../../empty.tsx";
import { PageHead } from "../../head.tsx";
import { PagesOfList } from "../../pages-of-list.tsx";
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
  const [result, roles] = await Promise.all([
    call<UnmetSearchPageBody>("listStudioUnmetSearches", {
      method: "get",
      path: unmetPath(cursor),
      token: session.access_token,
      mock,
    }),
    viewerRoles(),
  ]);

  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    // A page's cursor the API no longer takes (an old link): the first page.
    if (cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") {
      redirect(unmetHref());
    }
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="listStudioUnmetSearches" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  const page = result.ok ? pickUnmetPage(result.data) : null;
  if (page === null) {
    return (
      <>
        <PageHead title={t("usage.unmet.title")} />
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

  const { items, next, serverTime: now } = page;
  if (cursor !== null && items.length === 0) redirect(unmetHref());
  // The catalog is the administration's to change (cat §13.1): support reads the searches alone.
  const adds = roles === null || allows(roles, "createCatalogFamily");
  return (
    <>
      <PageHead title={t("usage.unmet.title")}>
        <p className="secondary">{t("common.refreshed", { time: formatDateTime(now, { now }) })}</p>
      </PageHead>
      <p>{t("usage.unmet.about", { month: monthWords(now.slice(0, 7)) })}</p>
      {items.length === 0 ? (
        <Empty title={t("usage.unmet.emptyTitle")} words={t("usage.unmet.empty")} />
      ) : (
        <table className="datatable worklist" aria-label={t("usage.unmet.list")}>
          <thead>
            <tr>
              <th scope="col">{t("usage.unmet.colTerm")}</th>
              <th scope="col">{t("usage.unmet.colCategory")}</th>
              <th scope="col">{t("usage.unmet.colSearches")}</th>
              <th scope="col">{t("usage.unmet.colLast")}</th>
              {adds ? (
                <th scope="col">
                  <span className="visually-hidden">{t("usage.unmet.colAction")}</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={`${item.category?.id ?? ""} ${item.term}`}>
                <th scope="row">
                  <span className="strong">{item.term}</span>
                </th>
                <td data-label={t("usage.unmet.colCategory")}>{item.category?.name ?? t("usage.unmet.noCategory")}</td>
                <td data-label={t("usage.unmet.colSearches")}>{whole(item.searches)}</td>
                <td data-label={t("usage.unmet.colLast")}>{dayWords(item.lastSearchedOn)}</td>
                {adds ? (
                  <td className="open">
                    <Link className="link-button" href={editorHref(item)} prefetch={false}>
                      <span>
                        {t("usage.unmet.add")}
                        <span className="visually-hidden"> {t("usage.unmet.addFor", { term: item.term })}</span>
                      </span>
                    </Link>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <PagesOfList next={next === null ? null : unmetHref(next)} first={cursor === null ? null : unmetHref()} />
    </>
  );
}
