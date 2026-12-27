// S14 / Nouvel interrupteur (spec §19, §40; studio §10.3; T9): a feature's switch at a locality or a zone,
// or at a merchant or one of its branches found by name (`?commerce=<words>`, listStudioShops' first page,
// so the search works without JavaScript). It's previewed, then set with its reason, as the list's own are
// (../flow.tsx). A search that failed, or that the API refused, says so in the form.
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { call, type FeatureSwitchListBody, type LocalityListBody, type ShopPageBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { allows } from "../../../../../src/roles.ts";
import { placeFound } from "../../../../../src/shops.ts";
import { t } from "../../../../../src/page-strings.ts";
import { merchantQueryOf } from "../../../../../src/switches.ts";
import { environmentOf, viewerRoles } from "../../../../../src/viewer.ts";
import { NewSwitchFlow, type MerchantFound, type MerchantSearch } from "../flow.tsx";
import { Unread } from "../unread.tsx";

export const metadata: Metadata = { title: t("switches.new.title") };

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

export default async function NewSwitchPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const q = merchantQueryOf((await searchParams)["commerce"]);
  const token = session.access_token;
  const mock = await mockCookie();
  const [result, places, roles, environment, found] = await Promise.all([
    call<FeatureSwitchListBody>("listFeatureSwitches", {
      method: "get",
      path: "/v1/studio/feature-switches",
      token,
      mock,
    }),
    call<LocalityListBody>("listStudioLocalities", { method: "get", path: "/v1/studio/localities", token, mock }),
    viewerRoles(),
    environmentOf(),
    q === null
      ? null
      : call<ShopPageBody>("listStudioShops", {
          method: "get",
          path: `/v1/studio/shops?${new URLSearchParams({ q }).toString()}`,
          token,
          mock,
        }),
  ]);
  if (!result.ok) {
    if (result.kind === "error" && result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    return (
      <Unread
        result={result}
        operation="listFeatureSwitches"
        roles={roles}
        title={t("switches.new.title")}
        unavailable={t("switches.unavailableTitle")}
        again="/reglages/fonctions/nouveau"
      />
    );
  }
  // The list opens to administrators only, so whoever reads it may change it; when the overview couldn't
  // say, the change is offered and the API decides.
  if (roles !== null && !allows(roles, "previewFeatureSwitch")) redirect("/reglages/fonctions");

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
  return (
    <NewSwitchFlow
      // Another search starts from what it found.
      key={q ?? ""}
      list={result.data}
      places={places.ok ? places.data : null}
      merchants={merchants}
      environment={environment}
      now={result.answeredAt ?? null}
    />
  );
}
