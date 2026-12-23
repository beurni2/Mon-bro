// S01 / Localités et zones (handoff 2's F26; spec §2, §19; ux §19, §27): every locality and zone,
// active or not, with each zone's branches, then the change each offers to an administrator
// (./flow.tsx). Support reads it without the changes (spec §32). The time shown is the API's
// answer's (its Date header: the list carries no server_time; T52).
// `?apercu=<action>:<id>` opens that change's preview: the history's "Prévisualiser la
// désactivation" (F31) links here. A preview changes nothing (the contract's
// previewGeographyChange), so a link may open one; only an administrator's link does.
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks
// (403) shows the refused state and keeps the session (F47; docs/plans/stage-1-web.md). When the
// overview can't say what the viewer's roles are, the changes are offered and the API decides
// (the plan's "The rail"): a refusal then shows the refused state.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type LocalityListBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { allows } from "../../../../src/roles.ts";
import { t } from "../../../../src/strings.ts";
import { overview, viewerRoles } from "../../../../src/viewer.ts";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { GeographyFlow } from "./flow.tsx";
import { PageHead } from "../../head.tsx";
import { pickedOf, previewChange, type GeographyState } from "./steps.ts";

export const metadata: Metadata = { title: t("geography.title") };

/** The market's counts, as the overview gives them (studio §3.2: they belong to the page they count);
 * nothing when it didn't answer. */
async function Figures() {
  const result = await overview();
  if (result?.ok !== true) return null;
  const { localities, active_branches: branches } = result.data;
  const figures = [
    ["geography.figures.open", localities.active],
    ["geography.figures.closed", localities.inactive],
    ["geography.figures.branches", branches],
  ] as const;
  return (
    <dl className="figures">
      {figures.map(([label, count]) => (
        <div key={label}>
          <dt>{t(label)}</dt>
          <dd>{count}</dd>
        </div>
      ))}
    </dl>
  );
}

export default async function GeographyPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const asked = (await searchParams)["apercu"];
  const mock = await mockCookie();
  const [result, roles] = await Promise.all([
    call<LocalityListBody>("listStudioLocalities", {
      method: "get",
      path: "/v1/studio/localities",
      token: session.access_token,
      mock,
    }),
    viewerRoles(),
  ]);

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused operation="listStudioLocalities" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  if (!result.ok) {
    return (
      <>
        <PageHead title={t("geography.title")} />
        <StatusPanel tone="critical" title={t("geography.unavailableTitle")} role="alert">
          {result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href="/reglages/localites" prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const canChange = roles === null || allows(roles, "previewGeographyChange");
  let initial: GeographyState = { view: "list" };
  const picked = canChange && typeof asked === "string" ? pickedOf(asked) : null;
  if (picked !== null) {
    const outcome = await previewChange(initial, picked, "", session.access_token, mock);
    if (outcome.ended) redirect("/deconnexion?motif=session");
    initial = outcome.state;
  }
  const answeredAt = result.answeredAt;
  return (
    <GeographyFlow
      list={result.data}
      refreshed={answeredAt === undefined ? null : formatDateTime(answeredAt, { now: answeredAt })}
      canChange={canChange}
      readOnly={!canChange}
      roles={roles}
      initial={initial}
      figures={<Figures />}
    />
  );
}
