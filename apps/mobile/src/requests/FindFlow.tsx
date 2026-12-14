// B05's flow (docs/plans/stage-2-app-requests.md, part 4a; src/screens/Find.tsx draws it): the
// buyer's words searched in the published catalog when they ask (the keyboard's search key), never
// as they type, so a weak connection sends one request per search; the search kept in Trouve-moi
// ça's draft on the phone, with the time it was kept (src/requests/draft.ts), which B05 shows when
// the phone is offline; for a signed-in buyer, one count read for the page's entries in Mes zones
// (ai §7.3), none for a guest, keyed by Mes zones so a change of zones reads them again, and drawn
// only as last answered: never one that failed to refresh, never offline. Under the api lane's count
// limit (RATE_LIMITED), the counts read in the same zones within its 10-minute window stay while no
// read is under way, each until it is 10 minutes old, and B05 reads again once the server's wait
// ends, when it's shown (`countsKept`; plan, "After the count limit"). Choosing a model, or a
// family with "Garder toutes les marques", keeps it in the draft and opens the composer (B06, part
// 4b; src/requests/ComposeFlow.tsx); "Garder mon brouillon" keeps the words and closes Trouve-moi
// ça. With nothing found, a signed-in buyer's "Proposer ce produit" keeps the words and opens B06 /
// Produit à suggérer over B05 (part 4d; src/requests/SuggestFlow.tsx). Leaving by either back (the chevron, Android's, a swipe) keeps the words typed, with the
// product the draft already names. Coming back opens it on the draft's words, searched again.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { FailureError, type Fetched } from "../api/query.ts";
import { buyerSearchQuery, countsKept, countsQuery, familyQuery, type BuyerEntry } from "../api/requests.ts";
import { failureOf } from "../prefs/save.ts";
import { useBuyerScope } from "../prefs/scope.ts";
import { FindFamily, FindResults, type FindStopped } from "../screens/Find.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { useFindDraft, type Chosen, type FindDraft } from "./draft.ts";

const HOME = "/accueil";
const COMPOSER = "/trouve-moi-ca/composer";
const SUGGEST = "/trouve-moi-ca/suggerer";

const chosenOf = (entry: BuyerEntry): Chosen => ({
  kind: entry.kind,
  id: entry.id,
  title: entry.title,
  ...(entry.version !== undefined ? { version: entry.version } : {}),
});

/** Whether Trouve-moi ça was closed by a choice or "Garder mon brouillon", from B05 or from the
 * family's page: the draft is kept already, so B05's leaving, under the composer or after it, keeps
 * nothing over it. One Trouve-moi ça is open at a time; B05 sets it back each time it's shown again
 * ("Changer de produit"). */
const closed = { current: false };
/** A choice on its way to the composer: a second tap opens no second composer. */
const choosing = { current: false };

/** Keeps the draft and closes Trouve-moi ça ("Garder mon brouillon"). */
function useClose() {
  const router = useRouter();
  const { keep } = useFindDraft();
  return (draft: Omit<FindDraft, "keptAt">) => {
    closed.current = true;
    void keep({ ...draft, keptAt: new Date().toISOString() }).catch(() => undefined);
    router.dismissTo(HOME);
  };
}

/** Keeps the entry chosen in the draft, then opens the composer (B06) over B05, which stays open
 * under it for "Changer de produit". The composer's fields already kept stay (src/requests/draft.ts);
 * a suggestion the draft waited on doesn't, once it names an entry. "Proposer ce produit" keeps the
 * words the same way, with no entry, and opens B06 / Produit à suggérer. */
function useChoose(to: typeof COMPOSER | typeof SUGGEST = COMPOSER) {
  const router = useRouter();
  const { keep } = useFindDraft();
  return (draft: Omit<FindDraft, "keptAt">) => {
    if (choosing.current) return;
    choosing.current = true;
    closed.current = true;
    void keep({ ...draft, keptAt: new Date().toISOString() })
      .catch(() => undefined)
      .then(() => {
        router.push(to);
      });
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
  const { cacheTag } = useSession();
  const { draft, keep } = useFindDraft();
  const close = useClose();
  const choose = useChoose();
  const suggest = useChoose(SUGGEST);
  // The words typed and the words searched both start from the draft once it's read; words typed
  // before it's read are the buyer's, and the draft's aren't searched under them.
  const [typed, setTyped] = useState<string | null>(null);
  const [searched, setSearched] = useState<string | null>(null);
  const words = typed ?? draft?.words ?? "";
  const current = searched ?? (typed === null ? (draft?.words ?? "") : "");

  // Leaving keeps the words typed, by whichever back: the screen unmounts. Not once the words are
  // kept by a choice, and not into another session's draft (a sign-out meanwhile).
  const leaving = useRef({ words, kept: draft?.words, chosen: draft?.chosen ?? null, keep, tag: cacheTag });
  useEffect(() => {
    leaving.current = { words, kept: draft?.words, chosen: draft?.chosen ?? null, keep, tag: cacheTag };
  });
  // Shown (again): Trouve-moi ça is open, and a choice may go to the composer.
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) return;
    closed.current = false;
    choosing.current = false;
  }, [focused]);
  useEffect(() => {
    const tag = leaving.current.tag;
    return () => {
      const left = leaving.current;
      const text = left.words.trim();
      if (closed.current || left.tag !== tag || text === "" || text === left.kept) return;
      void left.keep({ words: text, chosen: left.chosen, keptAt: new Date().toISOString() }).catch(() => undefined);
    };
  }, []);

  const search = useQuery({
    queryKey: keys.findSearch(current),
    queryFn: buyerSearchQuery(send, current),
    enabled: current !== "",
  });
  const items = search.data?.data.items ?? null;
  const ids = items?.map((one) => one.id) ?? [];
  // Mes zones by id, once the profile is read: the counts are of those zones.
  const zones = scope.me?.zones.map((one) => one.id).join(",") ?? null;
  const counted = scope.signedIn && zones !== null && ids.length > 0;
  const counts = useQuery({
    queryKey: keys.counts(zones ?? "", ids.join(",")),
    queryFn: countsQuery(send, ids),
    enabled: counted,
  });
  const client = useQueryClient();
  const refused = counts.error instanceof FailureError ? counts.error.failure : null;
  const limited = refused?.kind === "rateLimited" ? refused : null;
  // When a kept count last left the window (below): B05 measures the window up to then too.
  const [aged, setAged] = useState(0);
  let countsShown: Record<string, number> | null = null;
  let keptUntil: number | null = null;
  if (scope.signedIn && counts.fetchStatus !== "paused") {
    if (counts.status === "success") countsShown = counts.data.data;
    else if (limited && zones !== null && counts.fetchStatus === "idle") {
      // The limit refused the read, and none is under way: what was read in these zones within its
      // window before stays.
      const reads = client
        .getQueryCache()
        .findAll({ queryKey: keys.countsIn(zones) })
        .map((query) => ({
          counts: (query.state.data as Fetched<Record<string, number>> | undefined)?.data,
          at: query.state.dataUpdatedAt,
        }));
      const kept = countsKept(reads, ids, Math.max(counts.errorUpdatedAt, aged));
      countsShown = kept?.counts ?? null;
      keptUntil = kept?.until ?? null;
    }
  }
  // A kept count goes once its read is 10 minutes old, though B05 stays open.
  useEffect(() => {
    if (keptUntil === null) return;
    const until = keptUntil;
    const timer = setTimeout(
      () => {
        setAged(Math.max(Date.now(), until));
      },
      Math.max(0, until - Date.now()),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [keptUntil]);
  // Read again once the server's wait ends, while B05 is shown (under the composer, when it's shown
  // again) and no read is under way, and only then; with no wait given, with the next read a search,
  // Mes zones or a visit asks.
  const waiting = counted && counts.fetchStatus === "idle" && limited?.waitSeconds;
  const waitEnds = waiting ? counts.errorUpdatedAt + waiting * 1000 : null;
  const readCounts = counts.refetch;
  useEffect(() => {
    if (waitEnds === null || !focused) return;
    const timer = setTimeout(
      () => {
        void readCounts();
      },
      Math.max(0, waitEnds - Date.now()),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [waitEnds, focused, readCounts]);

  const now = new Date().toISOString();
  const loading = current !== "" && !search.data && search.fetchStatus === "fetching";
  let stopped: FindStopped | null = null;
  if (current !== "" && !search.data && !loading) {
    // The kept time only for these words: a keep that failed (a full phone) claims nothing.
    if (offline(search)) stopped = { kind: "offline", keptAt: draft?.words === current ? draft.keptAt : undefined };
    else if (search.error) stopped = { kind: "failed" };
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
      loading={loading}
      stopped={stopped}
      onRetry={() => void search.refetch()}
      counts={countsShown}
      onFamily={(family) => {
        router.push({ pathname: "/trouve-moi-ca/famille", params: { id: family.id } });
      }}
      onChoose={(entry) => {
        choose({ words: current, chosen: chosenOf(entry) });
      }}
      onKeepDraft={() => {
        close({ words: current, chosen: draft?.chosen ?? null });
      }}
      {...(scope.signedIn
        ? {
            onSuggest: () => {
              // A product missing from the catalog: no entry is chosen.
              suggest({ words: current, chosen: null });
            },
          }
        : {})}
      now={now}
    />
  );
}

/** B05 · Modèle à préciser. */
export function FindFamilyScreen() {
  const router = useRouter();
  const send = useApi();
  const { draft } = useFindDraft();
  const choose = useChoose();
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
        choose({ words, chosen: chosenOf(entry) });
      }}
      onKeepAll={(chosen) => {
        choose({ words, chosen: chosenOf(chosen) });
      }}
    />
  );
}
