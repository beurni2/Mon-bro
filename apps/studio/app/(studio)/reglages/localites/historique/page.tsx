// S01 / Historique (spec §19; studio §10.1, §10.2): the geography's changes, newest first: what changed,
// why, by whom and when. A change is undone by the opposite one, which goes through a new preview of what
// it would touch now: for an administrator, the newest change links to it (../page.tsx, `?apercu=`).
// Pages follow the API's cursor (`?curseur=`), opaque to Studio. Names come from the geography as it is
// now; a locality or zone it no longer lists is "Lieu inconnu", and when the geography can't be read each
// change shows its place's id, and a line says why.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type GeographyChangePageBody, type LocalityListBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { actionFor, findTarget, opens } from "../../../../../src/geography.ts";
import { allows } from "../../../../../src/roles.ts";
import { t } from "../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { ChangeLog } from "../../change-log.tsx";
import { Empty } from "../../../empty.tsx";
import { PageHead } from "../../../head.tsx";
import { PagesOfList } from "../../../pages-of-list.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";

export const metadata: Metadata = { title: t("geography.history.title") };

const HERE = "/reglages/localites/historique";
const pageAt = (cursor: string) => `${HERE}?curseur=${encodeURIComponent(cursor)}`;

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

  const ended = (answer: typeof result | typeof places) =>
    !answer.ok && answer.kind === "error" && answer.error.code === "UNAUTHENTICATED";
  if (ended(result) || ended(places)) redirect("/deconnexion?motif=session");
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused operation="listGeographyChanges" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  if (!result.ok) {
    const again = cursor === null ? HERE : pageAt(cursor);
    return (
      <>
        <PageHead title={t("geography.history.title")} />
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
  // The newest change's way back, on the first page, for those who may preview a change (or whose
  // roles the overview couldn't give: the API decides).
  const newest = cursor === null ? items[0] : undefined;
  const newestTarget = newest === undefined ? null : targetOf(newest.target_id);
  const mayPreview = roles === null || allows(roles, "previewGeographyChange");
  const inverse =
    newestTarget !== null && mayPreview
      ? `/reglages/localites?apercu=${actionFor(newestTarget)}:${encodeURIComponent(newestTarget.id)}`
      : null;
  return (
    <>
      <PageHead title={t("geography.history.title")}>
        {answeredAt === undefined ? null : (
          <p className="secondary">
            {t("common.refreshed", { time: formatDateTime(answeredAt, { now: answeredAt }) })}
          </p>
        )}
        {places.ok || items.length === 0 ? null : <p>{t("geography.history.namesUnavailable")}</p>}
      </PageHead>
      {items.length === 0 ? (
        <Empty title={t("change.log.emptyTitle")} words={t("change.log.empty")} />
      ) : (
        <ChangeLog
          caption={t("geography.history.title")}
          entries={items.map((change, index) => ({
            id: change.id,
            what: t("geography.history.change", {
              name: placeName(change.target_id),
              before: stateWord(!opens(change.action)),
              after: stateWord(opens(change.action)),
            }),
            why: change.reason,
            by: change.by.display_name,
            time: formatDateTime(change.effective_at, { now: answeredAt ?? change.effective_at }),
            inverse: index === 0 ? inverse : null,
          }))}
        />
      )}
      <PagesOfList next={next === undefined ? null : pageAt(next)} first={cursor === null ? null : HERE} />
    </>
  );
}
