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
// Stage 2A's slice 3 (docs/plans/stage-2a-app-guidance.md): for a signed-in buyer, B05 is guided by
// their words (`useGuide`): a Trouve-moi ça session created when B05 opens, or the draft's read again
// with no model call (B05 / Reprise); the search key sends the words as one message in place of the
// catalog's search, under one id across its retries (T54); each step drawn only through the app's own
// components and strings (src/requests/guided.ts, src/screens/Guided.tsx; T67): a question, the
// candidates as B05 / Résultats draws a search's, or what was understood, each value to confirm or
// remove before "Continuer" opens B06 with the product and the values the buyer confirmed. An answer
// to anything but the buyer's last action on this B05 is dropped (T67). Without the guidance (off,
// over budget, unreachable, a route not served yet), or when its answer can't be used, B05 is the
// catalog's search as above, with one line (T69). The session stays in this screen's memory; the
// draft keeps its id and version alone (T68).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { newCommand, useCommand } from "../api/commands.ts";
import {
  answerGuidance,
  createGuidance,
  discardGuidance,
  MOST_MESSAGE,
  readGuidance,
  sendGuidanceMessage,
} from "../api/guidance.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { categoriesQuery } from "../api/profile.ts";
import { FailureError, type Fetched } from "../api/query.ts";
import {
  buyerSearchQuery,
  categorySchemaQuery,
  composeEntryQuery,
  countsKept,
  countsQuery,
  familyQuery,
  type BuyerEntry,
} from "../api/requests.ts";
import type { GuidanceAnswerBody, IntentGuidanceBody } from "../api/shapes.ts";
import { failureOf } from "../prefs/save.ts";
import { useBuyerScope } from "../prefs/scope.ts";
import { FindFamily, FindResults, type FindStopped } from "../screens/Find.tsx";
import { FindGuided, GuideNote, GuideTapStop, type GuidedView, type TapStop } from "../screens/Guided.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { MOST_WORDS, useFindDraft, type Chosen, type FindDraft } from "./draft.ts";
import {
  categoryOf,
  clearOf,
  composedOf,
  confirmOf,
  needsOf,
  readyToGo,
  rowsOf,
  stepOf,
  type Row,
  type Step,
} from "./guided.ts";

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

/** What B05 shows of the guidance (Stage 2A slice 3): the session being started, none yet (offline
 * at the opening, or after a discard), its last answer, a message on its way, a stop, an expired
 * session, or the catalog's search instead (a guest's, the guidance unavailable, or the manual
 * form). */
type Guide = {
  view: "starting" | "pending" | "ready" | "waiting" | "interrupted" | "limited" | "expired" | "catalog";
  /** The session as last answered, in memory alone (T68). */
  session: IntentGuidanceBody | null;
  /** In the catalog's search: why, or null for a guest's B05 as it was. */
  note?: "unavailable" | "manual" | "spent" | null | undefined;
  resumed?: boolean | undefined;
  offline?: boolean | undefined;
  wait?: number | null | undefined;
};

/** A session's states that take no message or answer (the contract's GuidanceStatus). */
const ENDED = ["completed", "discarded", "expired", "failed"];

/** Whether a session holds anything the buyer would lose by clearing it. */
const holds = (session: IntentGuidanceBody) => {
  const { terms } = session;
  return (
    terms.category !== undefined ||
    terms.product !== undefined ||
    terms.requirements.length > 0 ||
    terms.condition !== undefined ||
    terms.max_total_xof !== undefined
  );
};

/** A model or family chosen on B05 / Modèle à préciser while the guidance asked for the product:
 * B05 answers the session with it when it's shown again. */
const pickedRef: { current: BuyerEntry | null } = { current: null };
const pickForGuide = (entry: BuyerEntry) => {
  pickedRef.current = entry;
};

/** B05's guidance for a signed-in buyer (docs/plans/stage-2a-app-guidance.md, section 2): the
 * session created when B05 opens or read again from the draft (B05 / Reprise), one message per
 * search key under one id across its retries (T54), a tap per answer, each answer drawn only if it's
 * the answer to the last thing the buyer did on this B05 (T67), and the catalog's search whenever the
 * guidance can't serve (T69). */
function useGuide({
  signedIn,
  draft,
  keepGuidance,
  toCatalogSearch,
}: {
  signedIn: boolean;
  draft: FindDraft | null | undefined;
  /** Keeps the session's id and version in the draft, or lets it go (null). */
  keepGuidance: (session: IntentGuidanceBody | null) => void;
  /** The catalog searches these words, as B05 does without guidance. */
  toCatalogSearch: (words: string | null) => void;
}) {
  const send = useApi();
  const online = useOnline();
  const [guide, setShown] = useState<Guide>({ view: "starting", session: null, note: null });
  const [busy, setBusy] = useState(false);
  const [tapStop, setTapStop] = useState<TapStop | null>(null);
  const opening = useCommand();
  const message = useCommand();
  const tapping = useCommand();
  // Each thing the buyer does on this B05 is a turn: an answer to an earlier turn is dropped (T67).
  const turn = useRef(0);
  const mounted = useRef(true);
  // The guide as last set, which an answer that comes later reads (the render's may be older).
  const latest = useRef<Guide>(guide);
  const setGuide = (next: Guide) => {
    latest.current = next;
    setShown(next);
  };
  const lastWords = useRef<string | null>(null);
  const lastTap = useRef<GuidanceAnswerBody | null>(null);
  const inFlight = useRef(false);
  useEffect(
    () => () => {
      mounted.current = false;
      turn.current += 1;
    },
    [],
  );
  const next = () => {
    turn.current += 1;
    return turn.current;
  };
  const stale = (at: number) => !mounted.current || at !== turn.current;

  const toCatalog = (note: "unavailable" | "manual" | "spent", words: string | null) => {
    setGuide({ view: "catalog", session: latest.current.session, note });
    toCatalogSearch(words);
  };

  /** The session as it now stands, by its status. */
  const apply = (session: IntentGuidanceBody, resumed = false): IntentGuidanceBody | null => {
    switch (session.status) {
      case "expired":
        setGuide({ view: "expired", session });
        return null;
      case "failed":
        keepGuidance(null);
        toCatalog("unavailable", lastWords.current);
        return null;
      case "completed":
      case "discarded":
        // Published or cleared elsewhere: a new session for these words.
        keepGuidance(null);
        void open();
        return null;
      default:
        keepGuidance(session);
        setGuide({ view: "ready", session, resumed });
        return session;
    }
  };

  /** A new session (`createIntentGuidance`), with the zones the draft added. */
  const open = async (): Promise<IntentGuidanceBody | null> => {
    const at = next();
    if (latest.current.view !== "starting") setGuide({ view: "starting", session: null });
    const zones = latest.current.session ? [] : (draft?.extraZones ?? []).map((zone) => zone.id);
    try {
      const answer = await createGuidance(send, opening.key(), zones.length > 0 ? { extra_zone_ids: zones } : {});
      opening.settle();
      if (stale(at)) return null;
      if (answer.kind === "unusable") {
        toCatalog("manual", lastWords.current);
        return null;
      }
      return apply(answer.session);
    } catch (error) {
      opening.settle(error);
      if (stale(at)) return null;
      if (failureOf(error).kind === "offline") setGuide({ view: "pending", session: null });
      // Off, over budget, unreachable, or a route the server doesn't serve yet: B05 as today (T69).
      else toCatalog("unavailable", lastWords.current);
      return null;
    }
  };

  /** The session read again, with no model call (B05 / Reprise, or after a conflict). */
  const read = async (id: string, resumed: boolean): Promise<IntentGuidanceBody | null> => {
    const at = next();
    try {
      const answer = await readGuidance(send, id);
      if (stale(at)) return null;
      if (answer.kind === "unusable") {
        toCatalog("manual", lastWords.current);
        return null;
      }
      return apply(answer.session, resumed);
    } catch (error) {
      if (stale(at)) return null;
      const failure = failureOf(error);
      if (failure.kind === "missing") {
        keepGuidance(null);
        return open();
      }
      setGuide({
        view: failure.kind === "offline" || failure.kind === "unavailable" ? "interrupted" : "catalog",
        session: latest.current.session,
        offline: failure.kind === "offline",
      });
      if (failure.kind !== "offline" && failure.kind !== "unavailable") toCatalogSearch(lastWords.current);
      return null;
    }
  };

  // B05 opens: the draft's session read again, or a new one, once the draft is read.
  const began = useRef(false);
  const begin = () => {
    if (draft?.guidance) void read(draft.guidance.id, true);
    else void open();
  };
  useEffect(() => {
    if (!signedIn || draft === undefined || began.current) return;
    began.current = true;
    // Its answer sets what B05 shows when it comes, as any request's does.
    void Promise.resolve().then(begin);
  });

  /** A session that takes the buyer's words now: the one held, the draft's read again, or a new one. */
  const usable = async (): Promise<IntentGuidanceBody | null> => {
    const held = latest.current.session;
    if (held && !ENDED.includes(held.status) && latest.current.view !== "expired") return held;
    if (held === null && latest.current.view === "pending" && draft?.guidance) return read(draft.guidance.id, false);
    return open();
  };

  /** The words, as one message (ai §4.2): its id held for these words at this version (T54). */
  const say = async (words: string) => {
    lastWords.current = words;
    setTapStop(null);
    if (!online) {
      next();
      setGuide({ view: "interrupted", session: latest.current.session, offline: true });
      return;
    }
    const session = await usable();
    if (!session) return;
    if (session.messages_left === 0) {
      toCatalog("spent", words);
      return;
    }
    const at = next();
    setGuide({ view: "waiting", session });
    const key = message.key(`${session.id}\n${String(session.version)}\n${words}`);
    try {
      const answer = await sendGuidanceMessage(send, session.id, key, session.version, words);
      message.settle();
      if (stale(at)) return;
      if (answer.kind === "unusable") toCatalog("manual", words);
      else apply(answer.session);
    } catch (error) {
      message.settle(error);
      if (stale(at)) return;
      const failure = failureOf(error);
      if (failure.kind === "offline" || failure.kind === "unavailable")
        setGuide({ view: "interrupted", session, offline: failure.kind === "offline" });
      else if (failure.kind === "rateLimited") setGuide({ view: "limited", session, wait: failure.waitSeconds });
      else if (failure.kind === "rule" && failure.code === "AI_UNAVAILABLE") toCatalog("unavailable", words);
      else if (failure.kind === "rule" && failure.code === "SESSION_EXPIRED")
        setGuide({ view: "expired", session: { ...session, status: "expired" } });
      else if (failure.kind === "versionConflict") void read(session.id, false);
      else if (failure.kind === "stateConflict") {
        const now = await read(session.id, false);
        if (now?.messages_left === 0) toCatalog("spent", words);
      } else if (failure.kind === "missing") {
        keepGuidance(null);
        void open();
      } else if (failure.kind !== "signedOut") toCatalog("manual", words);
    }
  };

  /** A tap, applied with no model call (ai §4.2), under its own key at the version read. */
  const tap = async (body: GuidanceAnswerBody) => {
    const session = latest.current.session;
    // One tap at a time: a second press before the first's answer sends nothing (T54).
    if (!session || latest.current.view !== "ready" || inFlight.current) return;
    lastTap.current = body;
    setTapStop(null);
    if (!online) {
      setTapStop({ offline: true });
      return;
    }
    const at = next();
    inFlight.current = true;
    setBusy(true);
    const key = tapping.key(`${session.id}\n${String(session.version)}\n${JSON.stringify(body)}`);
    try {
      const answer = await answerGuidance(send, session.id, key, session.version, body);
      tapping.settle();
      if (stale(at)) return;
      if (answer.kind === "unusable") toCatalog("manual", lastWords.current);
      else apply(answer.session);
    } catch (error) {
      tapping.settle(error);
      if (stale(at)) return;
      const failure = failureOf(error);
      if (failure.kind === "offline" || failure.kind === "unavailable")
        setTapStop({ offline: failure.kind === "offline" });
      else if (failure.kind === "rule" && failure.code === "SESSION_EXPIRED")
        setGuide({ view: "expired", session: { ...session, status: "expired" } });
      // A stale version, a session ended, an entry no longer published or a value the schema no longer
      // takes: the session as it now stands.
      else if (failure.kind !== "signedOut") void read(session.id, false);
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  /** "Annuler": B05 stops waiting and keeps the words; the answer is dropped when it comes (T67). */
  const cancel = () => {
    next();
    const { session } = latest.current;
    setGuide({ view: session ? "ready" : "pending", session });
  };

  /** The search key on an emptied field: the session cleared, and a new one (ai §13's discard). */
  const clear = () => {
    const { session } = latest.current;
    if (!session || ENDED.includes(session.status) || !holds(session)) return;
    void discardGuidance(send, session.id, newCommand().key).catch(() => undefined);
    keepGuidance(null);
    lastWords.current = null;
    void open();
  };

  return {
    guide,
    busy,
    tapStop,
    say,
    tap,
    cancel,
    clear,
    retry: () => {
      if (lastWords.current !== null) void say(lastWords.current);
    },
    retryTap: () => {
      if (lastTap.current) void tap(lastTap.current);
    },
    manual: () => {
      next();
      toCatalog("manual", lastWords.current);
    },
  };
}

/** The draft's session, kept or let go, over the draft as last kept. */
function useKeepGuidance() {
  const { keep, now } = useFindDraft();
  return (session: IntentGuidanceBody | null) => {
    const kept = now();
    const guidance = session ? { id: session.id, version: session.version } : undefined;
    if (kept?.guidance?.id === guidance?.id && kept?.guidance?.version === guidance?.version) return;
    void keep({
      words: kept?.words ?? "",
      chosen: kept?.chosen ?? null,
      ...(kept ?? {}),
      keptAt: new Date().toISOString(),
      guidance,
    }).catch(() => undefined);
  };
}

/** B05 · Résultats, Aucun résultat, Brouillon hors ligne, and for a signed-in buyer the guidance's
 * states (src/screens/Guided.tsx). */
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
  const keepGuidance = useKeepGuidance();
  const guidance = useGuide({
    signedIn: scope.signedIn,
    draft,
    keepGuidance,
    toCatalogSearch: (text) => {
      const kept = (text ?? words).slice(0, MOST_WORDS);
      setTyped(kept);
      setSearched(kept);
    },
  });
  const { guide } = guidance;
  // The catalog's search, as before the guidance: a guest's, or the guidance's fallback (T69).
  const catalog = !scope.signedIn || guide.view === "catalog";
  const current = catalog ? (searched ?? (typed === null ? (draft?.words ?? "").slice(0, MOST_WORDS) : "")) : "";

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

  const keepWords = (next: string) => {
    const same = next === draft?.words;
    void keep({ words: next, chosen: same ? draft.chosen : null, keptAt: new Date().toISOString() }).catch(
      () => undefined,
    );
  };
  const onBack = () => {
    if (router.canGoBack()) router.back();
    else router.dismissTo(HOME);
  };

  // The guidance's step, drawn only through the app's components (T67): its schema's labels and
  // choices, or the catalog's categories, read first when it asks by them.
  const session = scope.signedIn && guide.view === "ready" ? guide.session : null;
  const needs = session ? needsOf(session) : null;
  const categoryId = session ? categoryOf(session) : null;
  const schema = useQuery({
    queryKey: keys.categorySchema(categoryId ?? ""),
    queryFn: categorySchemaQuery(send, categoryId ?? ""),
    enabled: needs === "schema" && categoryId !== null,
  });
  const categories = useQuery({
    queryKey: keys.categories(),
    queryFn: categoriesQuery(send),
    enabled: needs === "categories",
  });
  const unread = (query: { error: unknown; fetchStatus: string }) =>
    query.error !== null && query.fetchStatus !== "fetching";
  const step: Step | null = session
    ? (needs === "schema" && (categoryId === null || unread(schema))) || (needs === "categories" && unread(categories))
      ? { kind: "manual" }
      : stepOf(session, { categories: categories.data?.data.items, schema: schema.data?.data })
    : null;
  // The manual form: B05 as today, its search by the words (B05 / Remplir moi-même).
  const manual = step?.kind === "manual";
  const toManual = guidance.manual;
  useEffect(() => {
    if (manual) toManual();
  }, [manual, toManual]);
  // A model or family chosen on B05 / Modèle à préciser for the guidance: the session's product, at
  // the version read (a model listed in its family's read has none, so it's read first).
  const tap = guidance.tap;
  useEffect(() => {
    if (!focused || !pickedRef.current || guide.view !== "ready") return;
    const picked = pickedRef.current;
    pickedRef.current = null;
    if (picked.version !== undefined) {
      void tap({ kind: "product", entry_id: picked.id, version: picked.version });
      return;
    }
    void composeEntryQuery(send, picked.id)()
      .then((read) => {
        if (read.data) void tap({ kind: "product", entry_id: read.data.id, version: read.data.version });
      })
      .catch(() => undefined);
  }, [focused, guide.view, tap, send]);

  const onSearch = () => {
    const next = words.trim();
    if (!catalog) {
      if (next === "") {
        guidance.clear();
        return;
      }
      setTyped(next);
      keepWords(next);
      void guidance.say(next);
      return;
    }
    const searchable = next.slice(0, MOST_WORDS);
    if (searchable === "") return;
    setTyped(searchable);
    setSearched(searchable);
    keepWords(searchable);
    if (searchable === current) void search.refetch();
  };
  /** "Continuer": the product and the values the buyer confirmed go to B06 (T67), with the session. */
  const go = (from: IntentGuidanceBody) => {
    const composed = composedOf(from.terms, draft?.terms);
    if (!composed) return;
    choose({
      words: words.trim(),
      chosen: composed.chosen,
      terms: composed.terms,
      guidance: { id: from.id, version: from.version },
    });
  };

  if (scope.signedIn && !catalog) {
    const shared = {
      onBack,
      words,
      onWords: setTyped,
      onSearch,
      zones: scope.zones,
      resumed: guide.resumed,
      busy: guidance.busy,
      tapStop: guidance.tapStop,
      onCancel: guidance.cancel,
      onRetry: guidance.retry,
      onTapRetry: guidance.retryTap,
      onAnswer: (body: GuidanceAnswerBody) => void guidance.tap(body),
      onConfirm: (row: Row) => void guidance.tap(confirmOf(row)),
      onClear: (row: Row) => void guidance.tap(clearOf(row)),
      onManual: guidance.manual,
    };
    // The candidates and no_match, as B05 draws a search's (B05 / Résultats, Aucun résultat).
    if (session && (step?.kind === "product" || step?.kind === "none")) {
      const tapStopped = guidance.tapStop ? <GuideTapStop stop={guidance.tapStop} onRetry={guidance.retryTap} /> : null;
      return (
        <FindResults
          onBack={onBack}
          words={words}
          onWords={setTyped}
          onSearch={onSearch}
          maxLength={MOST_MESSAGE}
          zones={scope.zones}
          results={step.kind === "product" ? step.entries : []}
          counts={step.kind === "product" ? step.counts : null}
          onRetry={guidance.retryTap}
          onFamily={(family) => {
            router.push({ pathname: "/trouve-moi-ca/famille", params: { id: family.id, guide: "1" } });
          }}
          onChoose={(entry) => {
            if (entry.version !== undefined)
              void guidance.tap({ kind: "product", entry_id: entry.id, version: entry.version });
          }}
          onKeepDraft={() => {
            close({ words: words.trim(), chosen: draft?.chosen ?? null });
          }}
          onSuggest={() => {
            suggest({ words: words.trim(), chosen: null });
          }}
          guide={
            <>
              {guide.resumed ? <GuideNote kind="resumed" /> : null}
              {tapStopped}
            </>
          }
          now={new Date().toISOString()}
        />
      );
    }
    const view: GuidedView =
      guide.view === "waiting"
        ? { kind: "waiting" }
        : guide.view === "interrupted"
          ? { kind: "interrupted", offline: guide.offline === true }
          : guide.view === "limited"
            ? { kind: "limited", wait: guide.wait ?? null }
            : guide.view === "expired"
              ? { kind: "expired", canContinue: guide.session ? composedOf(guide.session.terms, null) !== null : false }
              : guide.view === "pending"
                ? { kind: "describe" }
                : !session || step === null || step.kind === "manual"
                  ? { kind: "starting" }
                  : step.kind === "describe"
                    ? { kind: "describe" }
                    : step.kind === "review"
                      ? { kind: "review", rows: rowsOf(session.terms), ready: readyToGo(session.terms) }
                      : step.kind === "product" || step.kind === "none"
                        ? { kind: "starting" }
                        : { kind: "question", question: step, turn: session.version };
    return (
      <FindGuided
        {...shared}
        view={view}
        onContinue={() => {
          if (session) go(session);
        }}
        {...(guide.view === "expired" && guide.session
          ? {
              onContinueExpired: () => {
                if (guide.session) go(guide.session);
              },
            }
          : {})}
      />
    );
  }

  const now = new Date().toISOString();
  const loading = current !== "" && !search.data && search.fetchStatus === "fetching";
  let stopped: FindStopped | null = null;
  if (current !== "" && !search.data && !loading) {
    // The kept time only for these words: a keep that failed (a full phone) claims nothing.
    if (offline(search)) stopped = { kind: "offline", keptAt: draft?.words === current ? draft.keptAt : undefined };
    else if (search.error) stopped = { kind: "failed" };
  }

  return (
    <FindResults
      onBack={onBack}
      words={words}
      onWords={setTyped}
      onSearch={onSearch}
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
      {...(scope.signedIn && guide.note ? { guide: <GuideNote kind={guide.note} /> } : {})}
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
  const { id, guide } = useLocalSearchParams<{ id?: string; guide?: string }>();
  const familyId = typeof id === "string" ? id : "";
  // Opened from the guidance's candidates: the choice goes back to B05, which answers the session.
  const guided = guide === "1";
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.dismissTo(HOME);
  };
  const pick = (entry: BuyerEntry) => {
    if (guided) {
      pickForGuide(entry);
      back();
    } else choose({ words, chosen: chosenOf(entry) });
  };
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
      onChoose={pick}
      onKeepAll={pick}
    />
  );
}
