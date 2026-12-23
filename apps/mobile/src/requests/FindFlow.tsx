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
  countsKept,
  countsQuery,
  familyQuery,
  type BuyerEntry,
} from "../api/requests.ts";
import type { GuidanceAnswerBody, IntentGuidanceBody } from "../api/shapes.ts";
import { intentVoice } from "../api/voice.ts";
import { failureOf } from "../prefs/save.ts";
import { useBuyerScope } from "../prefs/scope.ts";
import { FindFamily, FindResults, type FindStopped } from "../screens/Find.tsx";
import { FindGuided, GuideNote, GuideTapStop, type GuidedView, type TapStop } from "../screens/Guided.tsx";
import { FindVoice, type VoiceSlot } from "../screens/Voice.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { secondsLeft } from "../signin/clock.ts";
import { useWaitDown } from "../ui/useWaitDown.ts";
import { useVoice, type FromVoice } from "./dictation.ts";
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
 * at the opening, or after a discard), its last answer, words on their way, a stop, the words held
 * with the phone known offline before they went (B05 / Brouillon hors ligne), an expired session, or
 * the catalog's search instead (a guest's, the guidance unavailable, or the manual form). */
type Guide = {
  view: "starting" | "pending" | "ready" | "waiting" | "interrupted" | "offline" | "limited" | "expired" | "catalog";
  /** The session as last drawn, in memory alone (T68). */
  session: IntentGuidanceBody | null;
  /** In the catalog's search: why, or none for a guest's B05 as it was and the buyer's own "Remplir
   * moi-même". */
  note?: "unavailable" | "manual" | "spent" | null | undefined;
  resumed?: boolean | undefined;
  offline?: boolean | undefined;
  /** Guidage · trop d'essais: the server's wait in seconds, counted down from when it's drawn; null
   * when it gave none. */
  wait?: number | null | undefined;
};

/** A session's states that take no message or answer (the contract's GuidanceStatus). */
/** A tap that wasn't taken, as the hook keeps it: the session it was made on, the server's wait, and
 * whether the same tap went before with no answer. */
type TapStopped = { kind: TapStop["kind"]; of: string; wait?: number | undefined; doubt?: boolean | undefined };

const ENDED = ["completed", "discarded", "expired", "failed"];
/** A session's states while one of its messages is processed (a try whose answer was lost, or
 * another phone's). */
const BUSY = ["understanding", "retrieving_matches"];
/** A session still processed is read again every 2 seconds, 5 times at most, before B05 stops. */
const REREAD_MS = 2000;
const MOST_REREADS = 5;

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

/** Whether the draft keeps the session: once it holds a value or took the buyer's words or taps. A
 * session B05 opened and the buyer never used is let go, and no Reprise names it. */
const worthKeeping = (session: IntentGuidanceBody) => holds(session) || session.version > 1;

const pause = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/** Whom an opening, a read or words answer: the turn that draws the answer, and whether the buyer's
 * words wait on it (an opening or read they wait on draws only its stops, and the words go on). */
type Mine = { at: number; waited: boolean };

/** B05's guidance for a signed-in buyer (docs/plans/stage-2a-app-guidance.md, section 2): the
 * session created when B05 opens or read again from the draft (B05 / Reprise), one message per
 * search key under one id across its retries (T54), a tap per answer, each answer drawn only if it's
 * the answer to the last thing the buyer did on this B05 (T67), and the catalog's search whenever the
 * guidance can't serve (T69). Words on their way take no second send: the same words wait for that
 * answer, and new words go once it's come, at the version it gave. */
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
  /** The catalog's search, as B05 does without guidance: of the words said, or none yet (null). */
  toCatalogSearch: (said: string | null) => void;
}) {
  const send = useApi();
  const online = useOnline();
  // The phone's state and the draft as last rendered: a retry kept from an earlier render reads them.
  const known = useRef({ online, draft });
  useEffect(() => {
    known.current = { online, draft };
  });
  const [guide, setShown] = useState<Guide>({ view: "starting", session: null, note: null });
  const [busy, setBusy] = useState(false);
  const [tapStopped, setTapStop] = useState<TapStopped | null>(null);
  // Too many taps: the server's wait counted down, then « Réessayer » sends the same one.
  const tapWait = useWaitDown(tapStopped, (ended) => {
    setTapStop((now) => (now === ended ? { kind: "lost", of: ended.of } : now));
  });
  // Said only over the session it was made on: cleared, ended or replaced, the tap is let go with it.
  const tapStop: TapStop | null =
    tapStopped && guide.view === "ready" && guide.session?.id === tapStopped.of
      ? tapStopped.kind === "limited"
        ? { kind: "limited", wait: tapWait, doubt: tapStopped.doubt === true }
        : { kind: tapStopped.kind }
      : null;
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
  // The newest session the server answered, drawn or not: after "Annuler", the session the next
  // words go to, at its version. The session the buyer cleared, whose answers are let go.
  const fresh = useRef<IntentGuidanceBody | null>(null);
  const cleared = useRef<string | null>(null);
  const lastWords = useRef<string | null>(null);
  // The recording the last words came from, so « Réessayer » sends a transcript with it (T70).
  const lastFrom = useRef<FromVoice | undefined>(undefined);
  const lastTap = useRef<{ body: GuidanceAnswerBody; of: string } | null>(null);
  // The tap nobody knows the end of, by what it sends: still so through too many tries (T54).
  const doubted = useRef<string | null>(null);
  const inFlight = useRef(false);
  // What "Réessayer" does again: the read, the opening or the words that stopped.
  const again = useRef<(() => void) | null>(null);
  // The opening or the read under way, which words wait on.
  const starting = useRef<{ promise: Promise<IntentGuidanceBody | null>; mine: Mine } | null>(null);
  // The words on their way; the words typed after them, sent once those are answered; the words
  // answered after "Annuler", drawn with no call when they're searched again.
  const flight = useRef<{ words: string; mine: Mine } | null>(null);
  const queued = useRef<{ words: string; at: number; from: FromVoice | undefined } | null>(null);
  const heard = useRef<{ words: string; session: IntentGuidanceBody } | null>(null);
  const takeQueued = () => {
    const waiting = queued.current;
    queued.current = null;
    return waiting;
  };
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
  const own = (at: number): Mine => ({ at, waited: false });

  /** Whether an answer is of the session B05 holds (or the first), kept as the newest when it is. */
  const current = (session: IntentGuidanceBody) => {
    if (session.id === cleared.current) return false;
    const held = fresh.current;
    if (held && held.id !== session.id) return false;
    if (!held || session.version >= held.version) fresh.current = session;
    return true;
  };

  const toCatalog = (note: Guide["note"], said: string | null) => {
    again.current = null;
    setGuide({ view: "catalog", session: latest.current.session, note });
    toCatalogSearch(said);
  };

  /** The session read again until none of its messages is processed, a few times at most: null when
   * a read stops, when it's still processed, or when the buyer did something else meanwhile. */
  const settledRead = async (id: string, mine: Mine, from?: IntentGuidanceBody) => {
    const quiet = async () => {
      try {
        const answer = await readGuidance(send, id);
        return answer.kind === "session" ? answer.session : null;
      } catch {
        return null;
      }
    };
    let now = from ?? (await quiet());
    for (let tries = 0; now && BUSY.includes(now.status); tries += 1) {
      if (tries >= MOST_REREADS || stale(mine.at)) return null;
      await pause(REREAD_MS);
      if (stale(mine.at)) return null;
      now = await quiet();
    }
    return now && current(now) ? now : null;
  };

  /** The session as it now stands, by its status, drawn when it answers the buyer's last action. */
  const apply = async (
    session: IntentGuidanceBody,
    mine: Mine,
    how: { resumed?: boolean; opened?: boolean } = {},
  ): Promise<IntentGuidanceBody | null> => {
    if (!current(session)) return null;
    const draw = !stale(mine.at);
    switch (session.status) {
      case "expired":
        if (draw) setGuide({ view: "expired", session });
        return null;
      case "failed":
        keepGuidance(null);
        if (draw) toCatalog("unavailable", lastWords.current);
        return null;
      case "completed":
      case "discarded":
        // Published or cleared elsewhere: a new session, once (an opening answered so is a stop).
        keepGuidance(null);
        fresh.current = null;
        if (how.opened) {
          if (draw) toCatalog("unavailable", lastWords.current);
          return null;
        }
        return opened(mine);
      default: {
        if (BUSY.includes(session.status)) {
          // A message still processed: read again shortly, then B05 stops with "Réessayer".
          if (draw && !mine.waited) setGuide({ view: "waiting", session: latest.current.session });
          const now = await settledRead(session.id, mine, session);
          if (stale(mine.at)) return null;
          if (!now) {
            setGuide({ view: "interrupted", session: latest.current.session, offline: false });
            again.current = () => void read(session.id, how.resumed === true);
            return null;
          }
          return apply(now, mine, how);
        }
        const kept = worthKeeping(session);
        if (kept) keepGuidance(session);
        if (draw && !mine.waited) setGuide({ view: "ready", session, resumed: how.resumed === true && kept });
        return session;
      }
    }
  };

  /** A new session (`createIntentGuidance`), with the zones the draft added (none, when one of them
   * is no longer active), under one key while its body is the same (T54). */
  const opened = async (mine: Mine, zones = true): Promise<IntentGuidanceBody | null> => {
    if (!stale(mine.at) && !mine.waited && latest.current.view !== "starting")
      setGuide({ view: "starting", session: null });
    const extra = zones ? (known.current.draft?.extraZones ?? []).map((zone) => zone.id) : [];
    const body = extra.length > 0 ? { extra_zone_ids: extra } : {};
    try {
      const answer = await createGuidance(send, opening.key(JSON.stringify(body)), body);
      opening.settle();
      if (answer.kind === "unusable") {
        if (!stale(mine.at)) toCatalog("manual", lastWords.current);
        return null;
      }
      fresh.current = answer.session;
      if (!stale(mine.at)) again.current = null;
      return await apply(answer.session, mine, { opened: true });
    } catch (error) {
      opening.settle(error);
      const failure = failureOf(error);
      if (extra.length > 0 && failure.kind === "rule" && failure.code === "ZONE_NOT_ACTIVE") return opened(mine, false);
      if (stale(mine.at)) return null;
      if (failure.kind === "offline") {
        // With the draft's words in the field, B05 / Brouillon hors ligne; decided here, so typing
        // doesn't swap the screen under the keyboard.
        const held = known.current.draft?.words.trim() ?? "";
        setGuide({ view: held === "" ? "pending" : "offline", session: null });
        again.current = () => void open();
      }
      // Off, over budget, unreachable, or a route the server doesn't serve yet: B05 as today (T69).
      else if (failure.kind !== "signedOut") toCatalog("unavailable", lastWords.current);
      return null;
    }
  };

  /** The session read again, with no model call (B05 / Reprise, or "Réessayer" after a stop). */
  const reading = async (id: string, mine: Mine, resumed: boolean): Promise<IntentGuidanceBody | null> => {
    try {
      const answer = await readGuidance(send, id);
      if (answer.kind === "unusable") {
        if (!stale(mine.at)) toCatalog("manual", lastWords.current);
        return null;
      }
      if (!stale(mine.at)) again.current = null;
      return await apply(answer.session, mine, { resumed });
    } catch (error) {
      const failure = failureOf(error);
      if (failure.kind === "missing") {
        // The server no longer has it: a new session, unless it was let go or nobody waits on it.
        if (stale(mine.at) || id === cleared.current) return null;
        keepGuidance(null);
        fresh.current = null;
        return opened(mine);
      }
      if (stale(mine.at)) return null;
      if (failure.kind === "offline" || failure.kind === "unavailable") {
        setGuide({ view: "interrupted", session: latest.current.session, offline: failure.kind === "offline" });
        again.current = () => void read(id, resumed);
      } else if (failure.kind !== "signedOut") toCatalog("unavailable", lastWords.current);
      return null;
    }
  };

  /** An opening or read, held while it's under way so the words wait on it, not on a second one. */
  const track = (mine: Mine, work: Promise<IntentGuidanceBody | null>) => {
    const promise = work.finally(() => {
      if (starting.current?.promise === promise) starting.current = null;
    });
    starting.current = { promise, mine };
    return promise;
  };
  const open = (mine?: Mine) => {
    // The opening or read under way, or a new opening, which alone is a new turn.
    if (starting.current) return starting.current.promise;
    const ours = mine ?? own(next());
    return track(ours, opened(ours));
  };
  const read = (id: string, resumed: boolean, mine: Mine = own(next())) => track(mine, reading(id, mine, resumed));

  // B05 opens: the draft's session read again, or a new one, once the draft is read.
  const began = useRef(false);
  useEffect(() => {
    if (!signedIn || draft === undefined || began.current) return;
    began.current = true;
    const kept = draft?.guidance;
    // Its answer sets what B05 shows when it comes, as any request's does.
    void Promise.resolve().then(() => {
      if (kept) void read(kept.id, true);
      else void open();
    });
  });

  /** A session that takes the buyer's words now: the opening or read under way, the one held, the
   * draft's read again, or a new one. */
  const usable = async (at: number): Promise<IntentGuidanceBody | null> => {
    const under = starting.current;
    if (under) {
      under.mine.at = at;
      under.mine.waited = true;
      return under.promise;
    }
    const mine = { at, waited: true };
    // The newest session answered (every session drawn is one), by its status.
    const held = fresh.current;
    if (held && !ENDED.includes(held.status)) return held;
    const kept = known.current.draft?.guidance;
    if (held === null && kept && kept.id !== cleared.current) return read(kept.id, false, mine);
    return open(mine);
  };

  /** The words sent as one message, under one key for these words to this session until it's
   * answered (T54); after a conflict, the session read again and the same key sent once more (the
   * contract's). "again" when the server no longer has the session: the words go to a new one. */
  const deliver = async (
    session: IntentGuidanceBody,
    words: string,
    mine: Mine,
    depth: number,
    from: FromVoice | undefined,
    retryKey?: string,
  ): Promise<"again" | undefined> => {
    // A transcript names its recording, the session's own (T70); words typed name none.
    const recordingId = from?.sessionId === session.id ? from.recordingId : undefined;
    const key = retryKey ?? message.key(`${session.id}\n${words}\n${recordingId ?? ""}`);
    try {
      const answer = await sendGuidanceMessage(send, session.id, key, session.version, words, recordingId);
      message.settle();
      if (answer.kind === "unusable") {
        if (!stale(mine.at)) toCatalog("manual", words);
        return;
      }
      if (stale(mine.at)) {
        // Not drawn (T67): the session the next words go to, and these words' answer if they're
        // searched again.
        if (current(answer.session)) {
          heard.current = { words, session: answer.session };
          if (worthKeeping(answer.session)) keepGuidance(answer.session);
        }
        return;
      }
      await apply(answer.session, mine);
    } catch (error) {
      const failure = failureOf(error);
      if (retryKey === undefined && (failure.kind === "stateConflict" || failure.kind === "versionConflict")) {
        // Still processed, or the session moved on: read again, then the same key once more.
        const now = await settledRead(session.id, mine);
        if (stale(mine.at)) return;
        // The key stays held until the retry's own answer: a retry that gets none sends it again.
        if (!now) {
          setGuide({ view: "interrupted", session: latest.current.session, offline: false });
          again.current = () => void say(words, 0, from);
          return;
        }
        if (ENDED.includes(now.status)) {
          message.settle(error);
          await apply(now, mine);
          return;
        }
        if (now.messages_left === 0) {
          message.settle(error);
          toCatalog("spent", words);
          return;
        }
        return deliver(now, words, mine, depth, from, key);
      }
      message.settle(error);
      if (stale(mine.at)) return;
      if (failure.kind === "offline" || failure.kind === "unavailable") {
        setGuide({ view: "interrupted", session, offline: failure.kind === "offline" });
        again.current = () => void say(words, 0, from);
      } else if (failure.kind === "rateLimited") {
        // Refused before the server's transaction (the api lane's promise): "Réessayer", once the
        // wait ends, sends the same words under the same key.
        setGuide({ view: "limited", session, wait: failure.waitSeconds });
        again.current = () => void say(words, 0, from);
      } else if (failure.kind === "rule" && failure.code === "AI_UNAVAILABLE") toCatalog("unavailable", words);
      else if (failure.kind === "rule" && failure.code === "SESSION_EXPIRED") expire(session);
      else if (failure.kind === "stateConflict" || failure.kind === "versionConflict") {
        setGuide({ view: "interrupted", session, offline: false });
        again.current = () => void say(words, 0, from);
      } else if (failure.kind === "missing") {
        // The server no longer has it: let go, and the words go to a new session, once.
        keepGuidance(null);
        cleared.current = session.id;
        fresh.current = null;
        if (depth === 0) return "again";
        toCatalog("manual", words);
      } else if (failure.kind !== "signedOut") toCatalog("manual", words);
    }
    return undefined;
  };

  /** Session expirée, the session held as expired: the next words open a new one. */
  const expire = (session: IntentGuidanceBody) => {
    const expired = { ...session, status: "expired" as const };
    if (fresh.current?.id === session.id) fresh.current = expired;
    setGuide({ view: "expired", session: expired });
  };

  /** The words, as one message (ai §4.2); a transcript's with the recording it came from. */
  const say = async (words: string, depth = 0, from?: FromVoice) => {
    lastWords.current = words;
    lastFrom.current = from;
    setTapStop(null);
    const at = next();
    queued.current = null;
    const going = flight.current;
    if (going) {
      // Words on their way: the same words wait for their answer, new words go after it.
      setGuide({ view: "waiting", session: latest.current.session });
      if (going.words === words) going.mine.at = at;
      else queued.current = { words, at, from };
      return;
    }
    if (!known.current.online) {
      // Known offline before they go: nothing is sent, and the words stay (B05 / Brouillon hors ligne).
      setGuide({ view: "offline", session: latest.current.session });
      again.current = () => void say(words, 0, from);
      return;
    }
    const answered = heard.current;
    heard.current = null;
    if (answered?.words === words && fresh.current === answered.session) {
      // These words were answered after "Annuler": that answer, with no second call.
      await apply(answered.session, own(at));
      return;
    }
    setGuide({ view: "waiting", session: latest.current.session });
    const session = await usable(at);
    if (stale(at)) return;
    if (!session) {
      // The opening or the read stopped: "Réessayer" sends these words once they can go.
      const { view } = latest.current;
      if (view === "pending" || view === "offline" || view === "interrupted" || view === "waiting") {
        setGuide({
          view: "interrupted",
          session: latest.current.session,
          offline: view === "pending" || view === "offline" || latest.current.offline === true,
        });
        again.current = () => void say(words, 0, from);
      }
      return;
    }
    if (session.messages_left === 0) {
      toCatalog("spent", words);
      return;
    }
    // Taking words, the session is the draft's: a Reprise reads it, whatever became of the answer.
    keepGuidance(session);
    const mine = own(at);
    const mineGoing = { words, mine };
    flight.current = mineGoing;
    let then: "again" | undefined;
    try {
      then = await deliver(session, words, mine, depth, from);
    } finally {
      if (flight.current === mineGoing) flight.current = null;
    }
    if (then === "again" && !stale(mine.at)) {
      void say(words, depth + 1);
      return;
    }
    const waiting = takeQueued();
    if (waiting && !stale(waiting.at)) void say(waiting.words, 0, waiting.from);
  };

  /** A tap, applied with no model call (ai §4.2), under its own key at the version read. */
  const tap = async (body: GuidanceAnswerBody) => {
    const session = latest.current.session;
    // One tap at a time: a second press before the first's answer sends nothing (T54).
    if (!session || latest.current.view !== "ready" || inFlight.current) return;
    const of = session.id;
    lastTap.current = { body, of };
    setTapStop(null);
    if (!known.current.online) {
      setTapStop({ kind: "offline", of });
      return;
    }
    const at = next();
    inFlight.current = true;
    setBusy(true);
    const what = `${session.id}\n${String(session.version)}\n${JSON.stringify(body)}`;
    const doubt = doubted.current === what;
    doubted.current = null;
    const key = tapping.key(what);
    try {
      const answer = await answerGuidance(send, session.id, key, session.version, body);
      tapping.settle();
      if (answer.kind === "unusable") {
        if (!stale(at)) toCatalog("manual", lastWords.current);
      } else await apply(answer.session, own(at));
    } catch (error) {
      tapping.settle(error);
      if (stale(at)) return;
      const failure = failureOf(error);
      if (failure.kind === "offline" || failure.kind === "unavailable") {
        doubted.current = what;
        setTapStop({ kind: failure.kind === "offline" ? "offline" : "lost", of });
      } else if (failure.kind === "rateLimited") {
        // Too many tries judged nothing, and the tap keeps its key (T54): said, never dropped in silence.
        if (doubt) doubted.current = what;
        setTapStop({ kind: "limited", of, wait: failure.waitSeconds ?? undefined, doubt });
      } else if (failure.kind === "rule" && failure.code === "SESSION_EXPIRED") expire(session);
      // A stale version, a session ended, an entry no longer published or a value the schema no longer
      // takes: the session as it now stands.
      else if (failure.kind !== "signedOut") void read(session.id, false, own(at));
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  /** "Annuler": B05 stops waiting and keeps the words; the answer is dropped when it comes (T67),
   * though the next words go to the session it gave. An opening the words waited on is B05's own
   * again, and draws when it comes. */
  const cancel = () => {
    const at = next();
    queued.current = null;
    const under = starting.current;
    if (under) {
      under.mine.at = at;
      under.mine.waited = false;
    }
    const shown = [latest.current.session, fresh.current].find(
      (one) => one && one.id === fresh.current?.id && !ENDED.includes(one.status) && !BUSY.includes(one.status),
    );
    setGuide(shown ? { view: "ready", session: shown } : { view: "starting", session: null });
  };

  /** The search key on an emptied field: the session cleared, and a new one (ai §13's discard). */
  const clear = () => {
    const session = fresh.current;
    if (!session || ENDED.includes(session.status) || !holds(session)) return;
    void discardGuidance(send, session.id, newCommand().key).catch(() => undefined);
    keepGuidance(null);
    cleared.current = session.id;
    fresh.current = null;
    heard.current = null;
    queued.current = null;
    lastWords.current = null;
    lastFrom.current = undefined;
    // Anything under way was the cleared session's (a read after a tap): let go, and a new opening.
    starting.current = null;
    const at = next();
    setGuide({ view: "starting", session: null });
    void open(own(at));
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
      const action = again.current;
      again.current = null;
      if (action) action();
      else if (lastWords.current !== null) void say(lastWords.current, 0, lastFrom.current);
    },
    retryTap: () => {
      const last = lastTap.current;
      if (last && last.of === latest.current.session?.id) void tap(last.body);
    },
    /** Words searched while the server's wait runs (Guidage · trop d'essais): nothing goes, and
     * « Réessayer » sends these once the wait ends. */
    hold: (words: string) => {
      lastWords.current = words;
      lastFrom.current = undefined;
      again.current = () => void say(words);
    },
    /** The buyer's own "Remplir moi-même": the catalog's search, with no line. */
    manual: () => {
      next();
      toCatalog(null, lastWords.current);
    },
    /** The voice heard SESSION_EXPIRED: B05 / Session expirée, as a message's would. */
    expired: (session: IntentGuidanceBody) => {
      next();
      expire(session);
    },
    /** A step B05 can't draw: the catalog's search, with its line. */
    unusable: () => {
      next();
      toCatalog("manual", lastWords.current);
    },
  };
}

/** The draft's session, kept or let go, over the draft as last kept; never while a publish of it
 * waits for its answer (B07), whose body names the session it was sent with. */
function useKeepGuidance() {
  const { keep, now } = useFindDraft();
  return (session: IntentGuidanceBody | null) => {
    const kept = now();
    // No draft (deleted, or published): a late answer doesn't make one. A publish waiting: unchanged.
    if (!kept || kept.pending) return;
    const guidance = session ? { id: session.id, version: session.version } : undefined;
    if (kept.guidance?.id === guidance?.id && kept.guidance?.version === guidance?.version) return;
    void keep({ ...kept, keptAt: new Date().toISOString(), guidance }).catch(() => undefined);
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
  const online = useOnline();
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
    // The words typed stay, as the catalog's field takes them; the words said, if any, are searched.
    // Nothing here reads the render's words, which an answer that comes late would find old.
    toCatalogSearch: (said) => {
      setTyped((now) => (now === null ? now : now.slice(0, MOST_WORDS)));
      if (said !== null) setSearched(said.slice(0, MOST_WORDS));
    },
  });
  const { guide } = guidance;
  // Guidage · trop d'essais counts the server's wait down on the screen (handoff 4's part 1 F09),
  // from when it's drawn, ticking only while it runs; each refusal is counted on its own.
  const tooMany = guide.view === "limited" && guide.wait != null ? guide : null;
  const [countdown, setCountdown] = useState<{ of: Guide; left: number } | null>(null);
  useEffect(() => {
    if (tooMany?.wait == null) return;
    const ends = Date.now() + tooMany.wait * 1000;
    const timer = setInterval(() => {
      const left = secondsLeft(ends, Date.now());
      setCountdown({ of: tooMany, left });
      if (left === 0) clearInterval(timer);
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [tooMany]);
  const waitLeft = tooMany ? (countdown?.of === tooMany ? countdown.left : (tooMany.wait ?? null)) : null;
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
  // choices, or the catalog's categories, read first when it asks by them or holds requirements.
  const session = scope.signedIn && guide.view === "ready" ? guide.session : null;
  // B05's voice (slice 4): beside the words while the guidance draws a step; its transcript, once
  // the buyer continues, goes to the session as typed words do.
  const voice = useVoice({
    send,
    online,
    session,
    place: intentVoice,
    onHeard: (text, from) => {
      setTyped(text);
      keepWords(text);
      void guidance.say(text, 0, from);
    },
    onExpired: guidance.expired,
  });
  const voiceSlot: VoiceSlot = {
    mic: voice.mic,
    refused: voice.view.kind === "refused",
    onMic: voice.start,
    onSettings: voice.openSettings,
  };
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
  // A read that stopped is Analyse interrompue, whose "Réessayer" reads it again: the guidance goes
  // on once it's read. A step naming no category to read by is the manual form.
  const readStopped =
    needs === "schema" && categoryId !== null && unread(schema)
      ? schema
      : needs === "categories" && unread(categories)
        ? categories
        : null;
  const step: Step | null = session
    ? needs === "schema" && categoryId === null
      ? { kind: "manual" }
      : readStopped
        ? null
        : stepOf(session, { categories: categories.data?.data.items, schema: schema.data?.data })
    : null;
  // The manual form: B05 as today, its search by the words (B05 / Remplir moi-même).
  const manual = step?.kind === "manual";
  const toManual = guidance.unusable;
  useEffect(() => {
    if (manual) toManual();
  }, [manual, toManual]);
  const onSearch = () => {
    const next = words.trim();
    if (!catalog) {
      if (next === "") {
        guidance.clear();
        return;
      }
      setTyped(next);
      keepWords(next);
      // Nothing is sent while the server's wait runs, the search key included (F09).
      if (waitLeft !== null && waitLeft > 0) guidance.hold(next);
      else void guidance.say(next);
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
      busy: guidance.busy,
      tapStop: guidance.tapStop,
      onCancel: guidance.cancel,
      onRetry: readStopped
        ? () => {
            void readStopped.refetch();
          }
        : guidance.retry,
      onTapRetry: guidance.retryTap,
      onAnswer: (body: GuidanceAnswerBody) => void guidance.tap(body),
      onConfirm: (row: Row) => void guidance.tap(confirmOf(row)),
      onClear: (row: Row) => void guidance.tap(clearOf(row)),
      onManual: guidance.manual,
      voice: voiceSlot,
    };
    // A voice step, over B05: the consent, the recording, its transcription and their stops.
    if (voice.view.kind !== "idle" && voice.view.kind !== "refused") {
      return (
        <FindVoice
          view={voice.view}
          words={words}
          onWords={setTyped}
          onSearch={onSearch}
          voice={voiceSlot}
          onAccept={voice.accept}
          onStop={voice.stop}
          onWrite={voice.write}
          onRetry={voice.retry}
          onAgain={voice.start}
          onEdit={voice.edit}
          onGo={voice.go}
        />
      );
    }
    // The phone known offline before the words went, or at the opening with the draft's words: B05 /
    // Brouillon hors ligne, with the time the draft kept them, and "Réessayer" opens or sends once.
    if (guide.view === "offline") {
      const held = words.trim();
      return (
        <FindResults
          onBack={onBack}
          words={words}
          onWords={setTyped}
          onSearch={onSearch}
          maxLength={MOST_MESSAGE}
          zones={scope.zones}
          results={null}
          stopped={{ kind: "offline", keptAt: draft?.words === held ? draft.keptAt : undefined }}
          onRetry={guidance.retry}
          counts={null}
          onChoose={() => undefined}
          onKeepDraft={() => {
            close({ words: held, chosen: draft?.chosen ?? null });
          }}
          now={new Date().toISOString()}
        />
      );
    }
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
          voice={voiceSlot}
          now={new Date().toISOString()}
        />
      );
    }
    const expiredReady = guide.view === "expired" && guide.session ? readyToGo(guide.session.terms) : false;
    const view: GuidedView =
      guide.view === "waiting"
        ? { kind: "waiting" }
        : guide.view === "interrupted" || readStopped
          ? { kind: "interrupted", offline: readStopped ? offline(readStopped) : guide.offline === true }
          : guide.view === "limited"
            ? { kind: "limited", wait: waitLeft }
            : guide.view === "expired"
              ? {
                  kind: "expired",
                  canContinue: expiredReady,
                  rows: expiredReady && guide.session ? rowsOf(guide.session.terms, schema.data?.data) : [],
                }
              : guide.view === "pending"
                ? { kind: "describe" }
                : !session || step === null || step.kind === "manual"
                  ? { kind: "starting" }
                  : step.kind === "describe"
                    ? { kind: "describe" }
                    : step.kind === "review"
                      ? {
                          kind: "review",
                          rows: rowsOf(session.terms, schema.data?.data),
                          ready: readyToGo(session.terms),
                        }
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
      search={{ held: loading }}
      capped={current !== "" && Boolean(search.data?.data.capped)}
      stopped={stopped}
      onRetry={() => void search.refetch()}
      counts={countsShown}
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

/** B05 · Modèle à préciser, opened from B06 over it: the model chosen, or the family kept, goes to
 * the draft with every other field as it was, the answers the model still asks for with them
 * (`termsFor`), and B06 is shown again on it. */
export function FindFamilyScreen() {
  const router = useRouter();
  const send = useApi();
  const { draft, keep } = useFindDraft();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const familyId = typeof id === "string" ? id : "";
  // A choice on its way: a second tap changes nothing.
  const picking = useRef(false);
  const pick = (entry: BuyerEntry) => {
    if (picking.current) return;
    picking.current = true;
    closed.current = true;
    // The answers given for the family are the model's now; another product's stay another's.
    const terms = draft?.terms?.entryId === familyId ? { ...draft.terms, entryId: entry.id } : draft?.terms;
    void keep({
      words: draft?.words ?? "",
      chosen: chosenOf(entry),
      keptAt: new Date().toISOString(),
      ...(terms ? { terms } : {}),
    })
      .catch(() => undefined)
      .then(() => {
        router.dismissTo(COMPOSER);
      });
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
