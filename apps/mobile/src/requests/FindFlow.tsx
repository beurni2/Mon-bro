// B05's flow (docs/plans/stage-2-app-requests.md, part 4a; src/screens/Find.tsx draws it): the
// buyer's words searched in the published catalog when they ask (the keyboard's search key), never
// as they type, so a weak connection sends one request per search; the search kept in Trouve-moi
// ça's draft on the phone, with the time it was kept (src/requests/draft.ts), which B05 shows when
// the phone is offline; for a signed-in buyer, one count read for the page's entries in Mes zones
// (ai §7.3), none for a guest. Choosing a model, or a family with "Garder toutes les marques",
// keeps it in the draft; until part 4b's composer, that closes Trouve-moi ça. Coming back opens it
// on the draft's words, searched again.
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { buyerSearchQuery, countsQuery, familyQuery, type BuyerEntry } from "../api/requests.ts";
import { failureOf } from "../prefs/save.ts";
import { useBuyerScope } from "../prefs/scope.ts";
import { FindFamily, FindResults, type FindStopped } from "../screens/Find.tsx";
import { useFindDraft, type Chosen, type FindDraft } from "./draft.ts";

const HOME = "/accueil";

const chosenOf = (entry: BuyerEntry): Chosen => ({
  kind: entry.kind,
  id: entry.id,
  title: entry.title,
  ...(entry.version !== undefined ? { version: entry.version } : {}),
  ...(entry.image ? { image: entry.image } : {}),
});

/** Keeps the draft and closes Trouve-moi ça (part 4b opens the composer instead). */
function useClose() {
  const router = useRouter();
  const { keep } = useFindDraft();
  return (draft: Omit<FindDraft, "keptAt">) => {
    void keep({ ...draft, keptAt: new Date().toISOString() }).catch(() => undefined);
    router.dismissTo(HOME);
  };
}

/** A read that stopped: offline when the phone said so or the request couldn't leave it. */
const offline = (query: { error: unknown; fetchStatus: string }) =>
  query.fetchStatus === "paused" || (query.error !== null && failureOf(query.error).kind === "offline");

/** B05 · Résultats, Aucun résultat, Brouillon hors ligne. */
export function FindSearch() {
  const router = useRouter();
  const send = useApi();
  const scope = useBuyerScope();
  const { draft, keep } = useFindDraft();
  const close = useClose();
  // The words typed and the words searched both start from the draft once it's read.
  const [typed, setTyped] = useState<string | null>(null);
  const [searched, setSearched] = useState<string | null>(null);
  const words = typed ?? draft?.words ?? "";
  const current = searched ?? draft?.words ?? "";

  const search = useQuery({
    queryKey: keys.findSearch(current),
    queryFn: buyerSearchQuery(send, current),
    enabled: current !== "",
  });
  const items = search.data?.data.items ?? null;
  const ids = items?.map((one) => one.id) ?? [];
  const counts = useQuery({
    queryKey: keys.counts(scope.zones.join("|"), ids.join(",")),
    queryFn: countsQuery(send, ids),
    enabled: scope.signedIn && ids.length > 0,
  });

  const now = new Date().toISOString();
  let stopped: FindStopped | null = null;
  if (current !== "" && !search.data) {
    if (offline(search)) stopped = { kind: "offline", keptAt: draft?.keptAt ?? now };
    else if (search.error && search.fetchStatus !== "fetching") stopped = { kind: "failed" };
  }
  const keepWords = (next: string) => {
    const same = next === draft?.words;
    void keep({ words: next, chosen: same ? draft.chosen : null, keptAt: new Date().toISOString() }).catch(
      () => undefined,
    );
  };

  return (
    <FindResults
      onBack={() => {
        const left = words.trim();
        if (left !== "" && left !== draft?.words) keepWords(left);
        if (router.canGoBack()) router.back();
        else router.dismissTo(HOME);
      }}
      words={words}
      onWords={setTyped}
      onSearch={() => {
        const next = words.trim();
        if (next === "") return;
        setTyped(next);
        setSearched(next);
        keepWords(next);
        if (next === current) void search.refetch();
      }}
      zones={scope.zones}
      results={current !== "" && search.data ? items : null}
      loading={current !== "" && !search.data && search.fetchStatus === "fetching"}
      stopped={stopped}
      onRetry={() => void search.refetch()}
      counts={scope.signedIn && counts.data ? counts.data.data : null}
      onFamily={(family) => {
        router.push({ pathname: "/trouve-moi-ca/famille", params: { id: family.id } });
      }}
      onChoose={(entry) => {
        close({ words: current, chosen: chosenOf(entry) });
      }}
      onKeepDraft={() => {
        close({ words: current, chosen: draft?.chosen ?? null });
      }}
      now={now}
    />
  );
}

/** B05 · Modèle à préciser. */
export function FindFamilyScreen() {
  const router = useRouter();
  const send = useApi();
  const { draft } = useFindDraft();
  const close = useClose();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const familyId = typeof id === "string" ? id : "";
  const family = useQuery({
    queryKey: keys.family(familyId),
    queryFn: familyQuery(send, familyId),
    enabled: familyId !== "",
  });
  const gone = familyId === "" || (family.error !== null && failureOf(family.error).kind === "missing");
  const stopped =
    family.data || gone
      ? null
      : offline(family)
        ? { kind: "offline" as const }
        : family.error && family.fetchStatus !== "fetching"
          ? { kind: "failed" as const }
          : null;
  const words = draft?.words ?? "";
  return (
    <FindFamily
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.dismissTo(HOME);
      }}
      family={gone ? null : family.data?.data}
      stopped={stopped}
      onRetry={() => void family.refetch()}
      onChoose={(entry) => {
        close({ words, chosen: chosenOf(entry) });
      }}
      onKeepAll={(chosen) => {
        close({ words, chosen: chosenOf(chosen) });
      }}
    />
  );
}
