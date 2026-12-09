// S01 / Historique (handoff 2's F31): the geography's changes, newest first, each with who made it
// and when, what changed and the reason (spec §19: versioned and audited; S14's audit trail). A
// change is undone by the opposite one, which goes through a new preview of what it would affect
// now: for an administrator, the newest change's card links to that preview (./../page.tsx,
// `?apercu=`). Pages follow the API's cursor (`?curseur=`), opaque to Studio. Names come from the
// geography as it is now; a locality or zone it no longer lists shows "Lieu inconnu", and when the
// geography can't be read, each change shows its place's id under a notice saying why.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type GeographyChangePageBody, type LocalityListBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { actionFor, findTarget, opens } from "../../../../src/geography.ts";
import { allows } from "../../../../src/roles.ts";
import { t } from "../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../src/viewer.ts";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { PageHead } from "../../head.tsx";

export const metadata: Metadata = { title: t("geography.history.title") };

/** The contract's cursor: 1 to 512 characters. Anything else reads the first page. */
function cursorOf(value: string | string[] | undefined): string | null {
  return typeof value === "string" && value.length >= 1 && value.length <= 512 ? value : null;
}

const stateWord = (active: boolean) => t(active ? "geography.state.active" : "geography.state.inactive");

export default async function GeographyHistoryPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const cursor = cursorOf((await searchParams)["curseur"]);
  const token = session.access_token;
  const mock = await mockCookie();
  const [result, places, roles] = await Promise.all([
    call<GeographyChangePageBody>("listGeographyChanges", {
      method: "get",
      path: `/v1/studio/geography-changes${cursor === null ? "" : `?cursor=${encodeURIComponent(cursor)}`}`,
      token,
      mock,
    }),
    call<LocalityListBody>("listStudioLocalities", { method: "get", path: "/v1/studio/localities", token, mock }),
    viewerRoles(),
  ]);
  const badge = await environmentBadge();

  const ended = (answer: typeof result | typeof places) =>
    !answer.ok && answer.kind === "error" && answer.error.code === "UNAUTHENTICATED";
  if (ended(result) || ended(places)) redirect("/deconnexion?motif=session");
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead section={t("geography.section")} badge={badge} title={t("refused.title")} />
        <Refused operation="listGeographyChanges" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  if (!result.ok) {
    const again =
      cursor === null ? "/geographie/historique" : `/geographie/historique?curseur=${encodeURIComponent(cursor)}`;
    return (
      <>
        <PageHead section={t("geography.section")} badge={badge} title={t("geography.history.title")} />
        <StatusPanel tone="critical" title={t("geography.history.unavailableTitle")} role="alert">
          {result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={again} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const answeredAt = result.answeredAt;
  const { items, next_cursor: next } = result.data;
  const targetOf = (id: string) => (places.ok ? findTarget(places.data, id) : null);
  const placeName = (id: string) => (places.ok ? (targetOf(id)?.name ?? t("geography.unknownPlace")) : id);
  const changeWords = (change: (typeof items)[number]) =>
    t("geography.history.change", {
      name: placeName(change.target_id),
      before: stateWord(!opens(change.action)),
      after: stateWord(opens(change.action)),
    });
  // The newest change's way back, on the first page, for those who may preview a change (or whose
  // roles the overview couldn't give: the API decides).
  const newest = cursor === null ? items[0] : undefined;
  const newestTarget = newest === undefined ? null : targetOf(newest.target_id);
  const mayPreview = roles === null || allows(roles, "previewGeographyChange");
  const inverse = newestTarget !== null && mayPreview ? actionFor(newestTarget) : null;
  return (
    <>
      <PageHead section={t("geography.section")} badge={badge} title={t("geography.history.title")}>
        {answeredAt === undefined ? null : (
          <p className="secondary">
            {t("common.refreshed", { time: formatDateTime(answeredAt, { now: answeredAt }) })}
          </p>
        )}
      </PageHead>
      {places.ok || items.length === 0 ? null : <p className="notice">{t("geography.history.namesUnavailable")}</p>}
      {items.length === 0 ? (
        <p className="card">{t("geography.history.empty")}</p>
      ) : (
        <table className="datatable history" role="table">
          <caption className="visually-hidden">{t("geography.history.caption")}</caption>
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">
                {t("geography.history.who")}
              </th>
              <th scope="col" role="columnheader">
                {t("geography.history.what")}
              </th>
              <th scope="col" role="columnheader">
                {t("geography.history.why")}
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {items.map((change) => {
              return (
                <tr key={change.id} role="row">
                  <td role="cell" data-label={t("geography.history.who")}>
                    {t("geography.history.whoWhen", {
                      name: change.by.display_name ?? t("geography.history.unnamed"),
                      time: formatDateTime(change.effective_at, { now: answeredAt ?? change.effective_at }),
                    })}
                  </td>
                  <td role="cell" data-label={t("geography.history.what")}>
                    {changeWords(change)}
                  </td>
                  <td role="cell" data-label={t("geography.history.why")}>
                    {change.reason}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {newest === undefined || newestTarget === null || inverse === null ? null : (
        <section className="card" aria-labelledby="inverse">
          <h2 id="inverse">{t("geography.history.inverseTitle")}</h2>
          <p className="secondary">{t("geography.history.inverseOf", { change: changeWords(newest) })}</p>
          <p>{t("geography.history.inverseBody")}</p>
          <Link
            className="secondary-button"
            href={`/geographie?apercu=${inverse}:${encodeURIComponent(newestTarget.id)}`}
            prefetch={false}
          >
            {t(opens(inverse) ? "geography.history.inverse.open" : "geography.history.inverse.close")}
          </Link>
        </section>
      )}
      {next === undefined && cursor === null ? null : (
        <nav className="actions-row" aria-label={t("geography.history.pages")}>
          {next === undefined ? null : (
            <Link
              className="link-button"
              href={`/geographie/historique?curseur=${encodeURIComponent(next)}`}
              prefetch={false}
            >
              {t("geography.history.older")}
            </Link>
          )}
          {cursor === null ? null : (
            <Link className="link-button" href="/geographie/historique" prefetch={false}>
              {t("geography.history.newest")}
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
