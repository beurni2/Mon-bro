// « Les boutiques » (ADR-100; docs/plans/stage-6-app-mes-boutiques.md; src/screens/Shops.tsx draws it), opened from Accueil or
// from « Mes boutiques ». Anyone may read it, a guest too (T19).
// - The shops of Mes zones, and of those added for this visit alone (T17; app/boutiques/_layout.tsx).
// - All of them are read at once, so typing a name or choosing what they sell shortens the list on the phone (T52); the
//   first lines are drawn, then more when asked: a photo is loaded only for a line drawn.
// - « Suivre » follows from the line (src/shops/following.ts).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIsFocused, useRouter } from "expo-router";
import { useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { shopsQuery } from "../api/shops.ts";
import { staleOf, stoppedOf } from "../daily/read.ts";
import { useDayZones } from "../daily/zones.tsx";
import { usePreferencesGate } from "../prefs/gate.tsx";
import { readAgain } from "../requests/CompareFlow.tsx";
import { ShopsPage } from "../screens/Shops.tsx";
import { useFollowing } from "./following.ts";
import { findShops, kindsOf, shopLine } from "./shopsWords.ts";

/** How many lines are drawn at first, and how many more each time. */
const LINES = 30;

export function ShopsScreen() {
  usePreferencesGate();
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const focused = useIsFocused();
  const zones = useDayZones();
  const following = useFollowing();
  const [words, setWords] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [lines, setLines] = useState(LINES);
  const zoneIds = zones.kind === "ready" ? zones.key : "";
  const queryKey = keys.shops(zoneIds);
  const queryFn = shopsQuery(send, zoneIds);
  const query = useQuery({ queryKey, queryFn, enabled: focused && zoneIds !== "" });
  const read = zoneIds === "" ? undefined : query.data?.data;
  const kinds = kindsOf(read?.items ?? []);
  // Other zones may have no shop of that kind: all of theirs show then.
  const category = kinds.some(({ id }) => id === chosen) ? chosen : null;
  const found = read ? findShops(read.items, words, category) : null;
  const retry = () => {
    readAgain(client, queryKey, queryFn);
  };
  const stopped = () => {
    if (zones.kind === "ready") return stoppedOf(query, online, retry);
    if (zones.kind === "loading") return { kind: "loading" as const };
    if (zones.kind === "none")
      return {
        kind: "noZones" as const,
        onZones: () => {
          router.push("/mes-zones");
        },
      };
    return { kind: zones.kind, onRetry: zones.retry };
  };
  return (
    <ShopsPage
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace("/accueil");
      }}
      zones={zones.kind === "ready" ? zones.all.map(({ name }) => name) : []}
      onZones={() => {
        router.push("/boutiques/zones");
      }}
      words={words}
      onWords={(text) => {
        setWords(text);
        setLines(LINES);
      }}
      categories={kinds}
      category={category}
      onCategory={(id) => {
        setChosen(id);
        setLines(LINES);
      }}
      shops={
        found?.slice(0, lines).map((one) => ({
          id: one.id,
          name: one.name,
          line: shopLine(one, category),
          photo: one.photo,
          followed: following.followed(one.id),
          closed: one.closed,
        })) ?? null
      }
      more={
        found && found.length > lines
          ? () => {
              setLines(lines + LINES);
            }
          : null
      }
      stopped={stopped()}
      stale={read ? staleOf(query, read.serverTime, online, retry) : null}
      notice={following.notice}
      onOpen={({ id }) => {
        router.push({ pathname: "/boutique/[id]", params: { id } });
      }}
      onFollow={following.press}
      stop={following.stop}
    />
  );
}
