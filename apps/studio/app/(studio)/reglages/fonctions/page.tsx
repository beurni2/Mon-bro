// S14 / Interrupteurs, Réglages' page Fonctions (handoff 1's F56; spec §19, §40; ux §19, §27; T44): every feature switch,
// by feature, then from the widest scope to the narrowest, with the change each offers and a new
// switch at a locality, a zone, a merchant or a branch (./flow.tsx); from Stage 2A, the four AI
// workflows' switches for Mon Bro as a whole, at the `platform` scope alone (ai §17; T69). Paid
// joins say what the environment allows: on `dev`, simulated only; elsewhere, locked until the
// partner's evidence is in. The time shown is the API's answer's (its Date header: the list
// carries no server_time; T52).
// `?apercu=<key>:<scope>:<id>:<on|off>` opens that switch's preview: the history's "Prévisualiser
// le retour en arrière" (F46) links here. A preview changes nothing (the contract's
// previewFeatureSwitch), so a link may open one.
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks
// (403) shows the refused state and keeps the session (F47). The localities and zones a new switch
// is picked from come from listStudioLocalities; when they can't be read, the set switches still
// offer their change. A merchant or a branch is picked from a search by business name
// (`?commerce=<words>`, listStudioShops' first page), so the search works without JavaScript.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type FeatureSwitchListBody, type LocalityListBody, type ShopPageBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { allows } from "../../../../src/roles.ts";
import { placeFound } from "../../../../src/shops.ts";
import { t } from "../../../../src/strings.ts";
import { merchantQueryOf, pickOf } from "../../../../src/switches.ts";
import { aiStoppedOf, environmentOf, viewerRoles } from "../../../../src/viewer.ts";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { SwitchFlow, type MerchantFound, type MerchantSearch } from "./flow.tsx";
import { LIST, previewSwitch, type SwitchState } from "./steps.ts";

export const metadata: Metadata = { title: t("switches.title") };

/** What the browser gets of a merchant found: its id and name, and each branch's id, name and zone.
 * The contract's answers may gain fields; none reaches the page unless named here (T9). */
function pickedMerchant(merchant: ShopPageBody["items"][number]): MerchantFound {
  return {
    id: merchant.id,
    business_name: merchant.business_name,
    branches: merchant.branches.map((branch) => ({
      id: branch.id,
      merchant_id: branch.merchant_id,
      name: branch.name,
      zone: { id: branch.zone.id, name: branch.zone.name },
    })),
  };
}

export default async function SwitchesPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const params = await searchParams;
  const asked = params["apercu"];
  const q = merchantQueryOf(params["commerce"]);
  const token = session.access_token;
  const mock = await mockCookie();
  const [result, places, roles, environment, aiStopped, found] = await Promise.all([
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
    q === null
      ? null
      : call<ShopPageBody>("listStudioShops", {
          method: "get",
          path: `/v1/studio/shops?${new URLSearchParams({ q }).toString()}`,
          token,
          mock,
        }),
  ]);
  // A search that failed, or that the API refused, says so in the new switch's card; the list
  // above decides the page.
  const first = found?.ok === true ? found.data.items[0] : undefined;
  const merchants: MerchantSearch | null =
    q === null || found === null
      ? null
      : found.ok
        ? {
            q,
            items: found.data.items.map(pickedMerchant),
            place: first === undefined ? null : placeFound(first, q),
            more: found.data.next_cursor !== undefined,
          }
        : { q, items: null, place: null, more: false };

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused operation="listFeatureSwitches" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  if (!result.ok) {
    return (
      <>
        <PageHead title={t("switches.title")} />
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
          <Link className="link-button" href="/reglages/fonctions" prefetch={false}>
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
      merchants={merchants}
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
