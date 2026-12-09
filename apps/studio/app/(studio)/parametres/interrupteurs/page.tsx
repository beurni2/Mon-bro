// S14 / Interrupteurs (handoff 1's F56; spec §19, §40; ux §19, §27; T44): every feature switch,
// by feature, then from the widest scope to the narrowest, with the change each offers and a new
// switch at a locality or a zone (./flow.tsx). Paid joins say what the environment allows: on
// `dev`, simulated only; elsewhere, locked until the partner's evidence is in. The time shown is
// the API's answer's (its Date header: the list carries no server_time; T52).
// `?apercu=<key>:<scope>:<id>:<on|off>` opens that switch's preview: the history's "Prévisualiser
// le retour en arrière" (F46) links here. A preview changes nothing (the contract's
// previewFeatureSwitch), so a link may open one.
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks
// (403) shows the refused state and keeps the session (F47). The localities and zones a new switch
// is picked from come from listStudioLocalities; when they can't be read, the set switches still
// offer their change.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type FeatureSwitchListBody, type LocalityListBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { allows } from "../../../../src/roles.ts";
import { t } from "../../../../src/strings.ts";
import { pickOf } from "../../../../src/switches.ts";
import { environmentBadge, environmentOf, viewerRoles } from "../../../../src/viewer.ts";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { SwitchFlow } from "./flow.tsx";
import { LIST, previewSwitch, type SwitchState } from "./steps.ts";

export const metadata: Metadata = { title: t("switches.title") };

export default async function SwitchesPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const asked = (await searchParams)["apercu"];
  const token = session.access_token;
  const mock = await mockCookie();
  const [result, places, roles, environment] = await Promise.all([
    call<FeatureSwitchListBody>("listFeatureSwitches", {
      method: "get",
      path: "/v1/studio/feature-switches",
      token,
      mock,
    }),
    call<LocalityListBody>("listStudioLocalities", { method: "get", path: "/v1/studio/localities", token, mock }),
    viewerRoles(),
    environmentOf(),
  ]);
  const badge = await environmentBadge();

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead section={t("switches.section")} badge={badge} title={t("refused.title")} />
        <Refused operation="listFeatureSwitches" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  if (!result.ok) {
    return (
      <>
        <PageHead section={t("switches.section")} badge={badge} title={t("switches.title")} />
        <StatusPanel tone="critical" title={t("switches.unavailableTitle")} role="alert">
          {result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href="/parametres/interrupteurs" prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  // The list opens to administrators only, so whoever reads it may change it; when the overview
  // couldn't say, the changes are offered and the API decides.
  const canChange = roles === null || allows(roles, "previewFeatureSwitch");
  let initial: SwitchState = LIST;
  const pick = canChange && typeof asked === "string" ? pickOf(asked) : null;
  if (pick !== null) {
    const outcome = await previewSwitch(LIST, pick, "", token, mock);
    if (outcome.ended) redirect("/deconnexion?motif=session");
    initial = outcome.state;
  }
  const answeredAt = result.answeredAt;
  return (
    <SwitchFlow
      list={result.data}
      places={places.ok ? places.data : null}
      badge={badge}
      environment={environment}
      refreshed={answeredAt === undefined ? null : formatDateTime(answeredAt, { now: answeredAt })}
      now={answeredAt ?? null}
      canChange={canChange}
      roles={roles}
      initial={initial}
      fromLink={asked !== undefined}
    />
  );
}
