// S14 / Historique (handoff 2's F46; spec §19: versioned and audited; S14's audit trail and
// rollback path): every switch change, newest first, with who made it and when, the feature, the
// scope and the state before and after, and the reason. A change is undone by the opposite one,
// which goes through a new preview of who it would affect now: for an administrator, the newest
// change's card links to that preview (../page.tsx, `?apercu=`), unless no switch can undo it
// (src/switches.ts inverseOf). Pages follow the API's cursor (`?curseur=`), opaque to Studio.
// Each change names its scope as it was named when the change was made (`scope_name`, kept with
// the audit record), and a branch with its zone; an AI workflow's, Mon Bro as a whole (ai §17).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type FeatureSwitchChangeBody, type FeatureSwitchChangePageBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { allows } from "../../../../../src/roles.ts";
import { t } from "../../../../../src/strings.ts";
import { inverseOf, pickValue } from "../../../../../src/switches.ts";
import { environmentBadge, viewerRoles } from "../../../../../src/viewer.ts";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { scopeWords, stateWord, subject } from "../words.ts";

export const metadata: Metadata = { title: t("switches.history.title") };

/** The contract's cursor: 1 to 512 characters. Anything else reads the first page. */
function cursorOf(value: string | string[] | undefined): string | null {
  return typeof value === "string" && value.length >= 1 && value.length <= 512 ? value : null;
}

/** "Le Prix du Jour · Ouagadougou · Activé → Désactivé" (F46). A switch's first version had none
 * before it at its scope. */
function changeWords(change: FeatureSwitchChangeBody): string {
  const words = scopeWords(null, change.scope, change.scope_id, change.scope_name, change.scope_zone);
  return t("switches.history.change", {
    subject: subject(change.key, change.scope, words),
    before: stateWord(change.version === 1 ? "none" : !change.enabled, change.key),
    after: stateWord(change.enabled),
  });
}

export default async function SwitchHistoryPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const cursor = cursorOf((await searchParams)["curseur"]);
  const token = session.access_token;
  const mock = await mockCookie();
  const [result, roles] = await Promise.all([
    call<FeatureSwitchChangePageBody>("listFeatureSwitchChanges", {
      method: "get",
      path: `/v1/studio/feature-switch-changes${cursor === null ? "" : `?cursor=${encodeURIComponent(cursor)}`}`,
      token,
      mock,
    }),
    viewerRoles(),
  ]);
  const badge = await environmentBadge();

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead section={t("switches.section")} badge={badge} title={t("refused.title")} />
        <Refused operation="listFeatureSwitchChanges" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  if (!result.ok) {
    const again =
      cursor === null
        ? "/parametres/interrupteurs/historique"
        : `/parametres/interrupteurs/historique?curseur=${encodeURIComponent(cursor)}`;
    return (
      <>
        <PageHead section={t("switches.section")} badge={badge} title={t("switches.history.title")} />
        <StatusPanel tone="critical" title={t("switches.history.unavailableTitle")} role="alert">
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
  // The newest change's way back, on the first page, for those who may preview a switch (or whose
  // roles the overview couldn't give: the API decides).
  const newest = cursor === null ? items[0] : undefined;
  const mayPreview = roles === null || allows(roles, "previewFeatureSwitch");
  const inverse = newest === undefined || !mayPreview ? null : inverseOf(newest);
  return (
    <>
      <PageHead section={t("switches.section")} badge={badge} title={t("switches.history.title")}>
        {answeredAt === undefined ? null : (
          <p className="secondary">
            {t("common.refreshed", { time: formatDateTime(answeredAt, { now: answeredAt }) })}
          </p>
        )}
      </PageHead>
      {items.length === 0 ? (
        <p className="card">{t("switches.history.empty")}</p>
      ) : (
        <table className="datatable history" role="table">
          <caption className="visually-hidden">{t("switches.history.caption")}</caption>
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">
                {t("switches.history.who")}
              </th>
              <th scope="col" role="columnheader">
                {t("switches.history.what")}
              </th>
              <th scope="col" role="columnheader">
                {t("switches.history.why")}
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {items.map((change) => (
              <tr key={change.id} role="row">
                <td role="cell" data-label={t("switches.history.who")}>
                  {t("switches.history.whoWhen", {
                    name: change.by.display_name ?? t("switches.history.unnamed"),
                    time: formatDateTime(change.effective_at, { now: answeredAt ?? change.effective_at }),
                  })}
                </td>
                <td role="cell" data-label={t("switches.history.what")}>
                  {changeWords(change)}
                </td>
                <td role="cell" data-label={t("switches.history.why")}>
                  {change.reason}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {newest === undefined || inverse === null ? null : (
        <section className="card" aria-labelledby="inverse">
          <h2 id="inverse">{t("switches.history.inverseTitle")}</h2>
          <p className="secondary">{t("switches.history.inverseOf", { change: changeWords(newest) })}</p>
          <p>{t("switches.history.inverseBody")}</p>
          <Link
            className="secondary-button"
            href={`/parametres/interrupteurs?apercu=${encodeURIComponent(pickValue(inverse))}`}
            prefetch={false}
          >
            {t("switches.history.inverse")}
          </Link>
        </section>
      )}
      {next === undefined && cursor === null ? null : (
        <nav className="actions-row" aria-label={t("switches.history.pages")}>
          {next === undefined ? null : (
            <Link
              className="link-button"
              href={`/parametres/interrupteurs/historique?curseur=${encodeURIComponent(next)}`}
              prefetch={false}
            >
              {t("switches.history.older")}
            </Link>
          )}
          {cursor === null ? null : (
            <Link className="link-button" href="/parametres/interrupteurs/historique" prefetch={false}>
              {t("switches.history.newest")}
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
