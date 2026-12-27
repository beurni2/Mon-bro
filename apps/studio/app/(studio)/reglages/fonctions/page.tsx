// S14 / Fonctions (spec §19, §40; ai §17; studio §10.3; T44, T69): every feature's switches, from the
// widest scope to the narrowest, then the five AI workflows' for Mon Bro as a whole, each with the change it
// offers (./flow.tsx); a new switch has its own page (./nouveau/page.tsx). The time shown is the API's
// answer's (its Date header: the list carries no server_time; T52).
// `?apercu=<key>:<scope>:<id>:<on|off>` opens that switch's preview: the history's way back links here. A
// preview changes nothing (the contract's previewFeatureSwitch), so a link may open one.
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks (403) shows
// the refused state and keeps the session. The localities name each zone's own; when they can't be read,
// the switches still offer their change.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { call, type FeatureSwitchListBody, type LocalityListBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { allows } from "../../../../src/roles.ts";
import { t } from "../../../../src/page-strings.ts";
import { pickOf } from "../../../../src/switches.ts";
import { aiStoppedOf, environmentOf, viewerRoles } from "../../../../src/viewer.ts";
import { SwitchFlow } from "./flow.tsx";
import { LIST, previewSwitch, type SwitchState } from "./steps.ts";
import { Unread } from "./unread.tsx";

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
  const [result, places, roles, environment, aiStopped] = await Promise.all([
    call<FeatureSwitchListBody>("listFeatureSwitches", {
      method: "get",
      path: "/v1/studio/feature-switches",
      token,
      mock,
    }),
    call<LocalityListBody>("listStudioLocalities", { method: "get", path: "/v1/studio/localities", token, mock }),
    viewerRoles(),
    environmentOf(),
    aiStoppedOf(),
  ]);

  if (!result.ok) {
    if (result.kind === "error" && result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    return (
      <Unread
        result={result}
        operation="listFeatureSwitches"
        roles={roles}
        title={t("switches.title")}
        unavailable={t("switches.unavailableTitle")}
        again="/reglages/fonctions"
      />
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
      environment={environment}
      aiStopped={aiStopped}
      refreshed={answeredAt === undefined ? null : formatDateTime(answeredAt, { now: answeredAt })}
      now={answeredAt ?? null}
      canChange={canChange}
      initial={initial}
      fromLink={asked !== undefined}
    />
  );
}
