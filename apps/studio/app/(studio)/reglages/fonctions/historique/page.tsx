// S14 / Historique des fonctions (spec §19; studio §10.3, §14.1): every switch's change, newest first: the
// feature, where, its state before and after, why, by whom and when. A change is undone by the opposite
// one, which goes through a new preview of who it would touch now: for an administrator, the newest change
// links to it (../page.tsx, `?apercu=`), unless no switch can undo it (src/switches.ts inverseOf).
// Pages follow the API's cursor (`?curseur=`), opaque to Studio. Each change names its scope as it was
// named when it was made (`scope_name`, kept with the audit record), and a branch with its zone.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { call, type FeatureSwitchChangeBody, type FeatureSwitchChangePageBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { allows } from "../../../../../src/roles.ts";
import { t } from "../../../../../src/page-strings.ts";
import { inverseOf, mayTurn, pickValue } from "../../../../../src/switches.ts";
import { environmentOf, viewerRoles } from "../../../../../src/viewer.ts";
import { ChangeLog } from "../../change-log.tsx";
import { Empty } from "../../../empty.tsx";
import { PageHead } from "../../../head.tsx";
import { PagesOfList } from "../../../pages-of-list.tsx";
import { Unread } from "../unread.tsx";
import { scopeWords, stateWord, subject } from "../words.ts";

export const metadata: Metadata = { title: t("switches.history.title") };

const HERE = "/reglages/fonctions/historique";
const pageAt = (cursor: string) => `${HERE}?curseur=${encodeURIComponent(cursor)}`;

/** The contract's cursor: 1 to 512 characters. Anything else reads the first page. */
function cursorOf(value: string | string[] | undefined): string | null {
  return typeof value === "string" && value.length >= 1 && value.length <= 512 ? value : null;
}

/** "Le Prix du Jour · Ouagadougou · Activé → Désactivé". A switch's first version had none before it at
 * its scope. */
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
  const [result, roles, environment] = await Promise.all([
    call<FeatureSwitchChangePageBody>("listFeatureSwitchChanges", {
      method: "get",
      path: `/v1/studio/feature-switch-changes${cursor === null ? "" : `?cursor=${encodeURIComponent(cursor)}`}`,
      token,
      mock,
    }),
    viewerRoles(),
    environmentOf(),
  ]);
  if (!result.ok) {
    if (result.kind === "error" && result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    return (
      <Unread
        result={result}
        operation="listFeatureSwitchChanges"
        roles={roles}
        title={t("switches.history.title")}
        unavailable={t("switches.history.unavailableTitle")}
        again={cursor === null ? HERE : pageAt(cursor)}
      />
    );
  }

  const answeredAt = result.answeredAt;
  const { items, next_cursor: next } = result.data;
  // The newest change's way back, on the first page, for those who may preview a switch (or whose
  // roles the overview couldn't give: the API decides).
  const newest = cursor === null ? items[0] : undefined;
  const mayPreview = roles === null || allows(roles, "previewFeatureSwitch");
  const opposite = newest === undefined || !mayPreview ? null : inverseOf(newest);
  // Nor one the environment refuses.
  const inverse = opposite !== null && mayTurn(opposite, environment) ? opposite : null;
  return (
    <>
      <PageHead title={t("switches.history.title")}>
        {answeredAt === undefined ? null : (
          <p className="secondary">
            {t("common.refreshed", { time: formatDateTime(answeredAt, { now: answeredAt }) })}
          </p>
        )}
      </PageHead>
      {items.length === 0 ? (
        <Empty title={t("change.log.emptyTitle")} words={t("change.log.empty")} />
      ) : (
        <ChangeLog
          caption={t("switches.history.title")}
          entries={items.map((change, index) => ({
            id: change.id,
            what: changeWords(change),
            why: change.reason,
            by: change.by.display_name,
            time: formatDateTime(change.effective_at, { now: answeredAt ?? change.effective_at }),
            inverse:
              index === 0 && inverse !== null
                ? `/reglages/fonctions?apercu=${encodeURIComponent(pickValue(inverse))}`
                : null,
          }))}
        />
      )}
      <PagesOfList next={next === undefined ? null : pageAt(next)} first={cursor === null ? null : HERE} />
    </>
  );
}
