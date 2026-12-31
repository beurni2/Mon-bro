// What stands around a request to shops (docs/plans/stage-6-app-listed-first.md; src/screens/Publish.tsx draws it): the zones
// Trouve-moi ça looks in, Mes zones ticked and fixed and the city's others added to this search only (T17), kept in the draft
// as they're ticked; and « Demande envoyée », the request as the server made it. The page that sends it is
// src/requests/ListedFlow.tsx.
import { useQuery } from "@tanstack/react-query";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { MOST_ZONES } from "../api/daily.ts";
import { intentQuery, type Zone } from "../api/intents.ts";
import { keys } from "../api/keys.ts";
import { zonesQuery } from "../api/profile.ts";
import { buyerImage } from "../api/requests.ts";
import { ComposeWaiting } from "../screens/Compose.tsx";
import { Published, ZonesForm } from "../screens/Publish.tsx";
import { offline } from "./asked.ts";
import { MOST_EXTRA_ZONES, useFindDraft } from "./draft.ts";
import { sentLine } from "./listedWords.ts";
import { useSearchZones } from "./searchZones.ts";

const SEARCH = "/trouve-moi-ca";

/** B07 · Où chercher ? */
export function ZonesScreen() {
  const router = useRouter();
  const send = useApi();
  const zones = useSearchZones();
  const { keep, now } = useFindDraft();
  const [search, setSearch] = useState("");
  const city = zones.kind === "ready" ? zones.city : null;
  const others = useQuery({
    queryKey: keys.zones(city?.id ?? ""),
    queryFn: zonesQuery(send, city?.id ?? ""),
    enabled: city !== null,
  });
  if (zones.kind === "loading") return null;
  // Nothing to add to: the search's page says what's missing.
  if (zones.kind !== "ready") return <Redirect href={SEARCH} />;
  const { defaults, extra } = zones;
  // From the draft as last kept, not as last drawn: two quick taps both count.
  const toggle = (zone: Zone) => {
    const kept = now();
    const added = (kept?.extraZones ?? []).filter((one) => !defaults.some((own) => own.id === one.id));
    const has = added.some((one) => one.id === zone.id);
    if (!has && (added.length >= MOST_EXTRA_ZONES || defaults.length + added.length >= MOST_ZONES)) return;
    void keep({
      ...(kept ?? { words: "", chosen: null }),
      keptAt: new Date().toISOString(),
      extraZones: has ? added.filter((one) => one.id !== zone.id) : [...added, zone],
    }).catch(() => undefined);
  };
  return (
    <ZonesForm
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace(SEARCH);
      }}
      defaults={defaults}
      extra={extra}
      others={
        others.data
          ? others.data.data.items
              .filter((zone) => !defaults.some((one) => one.id === zone.id))
              .map((zone) => ({ id: zone.id, name: zone.name }))
          : null
      }
      othersStopped={others.error !== null && others.fetchStatus !== "fetching"}
      onToggle={toggle}
      search={search}
      onSearch={setSearch}
    />
  );
}

/** B07 · Demande envoyée: the request as the server made it, kept in memory from its answer (or read again). */
export function PublishedScreen() {
  const router = useRouter();
  const send = useApi();
  const { id, envoi } = useLocalSearchParams<{ id?: string; envoi?: string }>();
  const intentId = typeof id === "string" ? id : "";
  const intent = useQuery({
    queryKey: keys.intent(intentId),
    queryFn: intentQuery(send, intentId),
    enabled: intentId !== "",
  });
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.navigate("/recherches");
  };
  const found = intent.data?.data;
  if (intentId === "" || found === null) return <Redirect href="/recherches" />;
  if (!found)
    return (
      <ComposeWaiting
        onBack={back}
        stopped={
          offline(intent)
            ? { kind: "offline" }
            : intent.error && intent.fetchStatus !== "fetching"
              ? { kind: "failed" }
              : { kind: "loading" }
        }
        onRetry={() => void intent.refetch()}
        onChangeProduct={back}
      />
    );
  return (
    <Published
      onBack={back}
      twice={envoi === "double"}
      product={{
        kind: found.product.kind,
        id: found.product.entry_id,
        title: found.product.title,
        ...(found.product.brand ? { brand: found.product.brand } : {}),
        ...(found.product.image ? { image: buyerImage(found.product.image) } : {}),
      }}
      line={sentLine(found.condition, found.quantity)}
      eligible={found.eligible_branches}
      zones={found.zones.map((zone) => zone.name)}
      expiresAt={found.expires_at}
      serverTime={found.server_time}
      onSee={() => {
        if (router.canGoBack()) router.back();
        router.push({ pathname: "/recherches/[id]", params: { id: found.id } });
      }}
    />
  );
}
