// B05's flow (docs/plans/stage-6-app-listed-first.md; ADR-097; src/screens/Listed.tsx draws it): what the buyer looks for,
// what they'd pay at most and where, kept in Trouve-moi ça's draft on the phone (src/requests/draft.ts), then « Chercher »,
// which opens what shops list at that price (src/requests/ListedFlow.tsx). Nothing is sent as they type. Leaving by either
// back (the chevron, Android's, a swipe) keeps what was typed; coming back opens it filled in.
// Stage 2A's slice 3 (docs/plans/stage-2a-app-guidance.md), for a signed-in buyer: a Trouve-moi ça session is created when
// the page opens, or the draft's read again with no model call (B05 / Reprise), and with it the microphone. What's typed is
// searched as it's written; what's said is guided by Mon Bro (`useGuide`): one message under one id across its retries
// (T54); each step drawn only through the app's own components and strings (src/requests/guided.ts, src/screens/Guided.tsx;
// T67): a question, the candidates, or what was understood, each value to confirm or remove before « Continuer » opens the
// same results with the product and the values the buyer confirmed. An answer to anything but the buyer's last action on this
// B05 is dropped (T67). Without the guidance (off, over budget, unreachable, a route not served yet), or when its answer
// can't be used, the page is the form, with the words said (T69). The session stays in this screen's memory; the draft keeps
// its id and version alone (T68).
import { formatAmount } from "@monbro/domain/format";
import { useQuery } from "@tanstack/react-query";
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
import { categorySchemaQuery, familyQuery, type BuyerEntry } from "../api/requests.ts";
import type { GuidanceAnswerBody, IntentGuidanceBody } from "../api/shapes.ts";
import { intentVoice } from "../api/voice.ts";
import { tb } from "../copy/index.ts";
import { failureOf } from "../prefs/save.ts";
import { useBuyerScope } from "../prefs/scope.ts";
import { FindFamily, FindResults } from "../screens/Find.tsx";
import { FindGuided, GuideResumed, GuideTapStop, type GuidedView, type TapStop } from "../screens/Guided.tsx";
import { AskForm } from "../screens/Listed.tsx";
import { FindVoice, type VoiceSlot } from "../screens/Voice.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { useWaitDown } from "../ui/useWaitDown.ts";
import { useVoice, type FromVoice } from "./dictation.ts";
import { offline } from "./asked.ts";
import { MOST_WORDS, priceOf, searchWords, useFindDraft, type Chosen, type FindDraft } from "./draft.ts";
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
import { priceIn } from "./listedWords.ts";
import { useSearchZones } from "./searchZones.ts";
import { budgetGrouped, budgetOf, countText, CURRENCY, MOST_BUDGET, quantityOf } from "./terms.ts";

const HOME = "/accueil";
const RESULTS = "/trouve-moi-ca/resultats";
const COMPOSER = "/trouve-moi-ca/composer";
const ZONES = "/trouve-moi-ca/zones";
const SUGGEST = "/trouve-moi-ca/suggerer";

const chosenOf = (entry: BuyerEntry): Chosen => ({
  kind: entry.kind,
  id: entry.id,
  title: entry.title,
  ...(entry.version !== undefined ? { version: entry.version } : {}),
});

/** Whether B05's draft was kept by a press that went on, or by "Garder mon brouillon", here or from the
 * family's page: B05's leaving, under the next page or after it, keeps nothing over it. One Trouve-moi ça is
 * open at a time; B05 sets it back each time it's shown again. */
const closed = { current: false };
/** A press on its way to the next page: a second one opens nothing more. */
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

/** Keeps the draft, then opens the next page over B05, which stays open under it: the results, the composer when the
 * results lack what they need, or B06 / Produit à suggérer. */
function useGo() {
  const router = useRouter();
  const { keep } = useFindDraft();
  return (to: typeof RESULTS | typeof COMPOSER | typeof SUGGEST, draft: Omit<FindDraft, "keptAt">) => {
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

/** What B05 shows of the guidance (Stage 2A slice 3): the session being started, none yet (offline
 * at the opening, or after a discard), its last answer, words on their way, a stop, the words held
 * with the phone known offline before they went (B05 / Brouillon hors ligne), an expired session, or
 * the catalog's search instead (a guest's, the guidance unavailable, or the manual form). */
type Guide = {
  view: "starting" | "pending" | "ready" | "waiting" | "interrupted" | "offline" | "limited" | "expired" | "catalog";
  /** The session as last drawn, in memory alone (T68). */
  session: IntentGuidanceBody | null;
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
  const [guide, setShown] = useState<Guide>({ view: "starting", session: null });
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

  const toCatalog = (said: string | null) => {
    again.current = null;
    setGuide({ view: "catalog", session: latest.current.session });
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
        if (draw) toCatalog(lastWords.current);
        return null;
      case "completed":
      case "discarded":
        // Published or cleared elsewhere: a new session, once (an opening answered so is a stop).
        keepGuidance(null);
        fresh.current = null;
        if (how.opened) {
          if (draw) toCatalog(lastWords.current);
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
        if (!stale(mine.at)) toCatalog(lastWords.current);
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
      else if (failure.kind !== "signedOut") toCatalog(lastWords.current);
      return null;
    }
  };

  /** The session read again, with no model call (B05 / Reprise, or "Réessayer" after a stop). */
  const reading = async (id: string, mine: Mine, resumed: boolean): Promise<IntentGuidanceBody | null> => {
    try {
      const answer = await readGuidance(send, id);
      if (answer.kind === "unusable") {
        if (!stale(mine.at)) toCatalog(lastWords.current);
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
      } else if (failure.kind !== "signedOut") toCatalog(lastWords.current);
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
        if (!stale(mine.at)) toCatalog(words);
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
          toCatalog(words);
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
      } else if (failure.kind === "rule" && failure.code === "AI_UNAVAILABLE") toCatalog(words);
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
        toCatalog(words);
      } else if (failure.kind !== "signedOut") toCatalog(words);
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
      toCatalog(words);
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
        if (!stale(at)) toCatalog(lastWords.current);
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
      // The same words are still the transcript they were, under the same key (T54, T70).
      const from = words === lastWords.current ? lastFrom.current : undefined;
      lastWords.current = words;
      lastFrom.current = from;
      again.current = () => void say(words, 0, from);
    },
    /** The buyer's own "Remplir moi-même": the catalog's search, with no line. */
    manual: () => {
      next();
      toCatalog(lastWords.current);
    },
    /** The voice heard SESSION_EXPIRED: B05 / Session expirée, as a message's would. */
    expired: (session: IntentGuidanceBody) => {
      next();
      expire(session);
    },
    /** A step B05 can't draw: the catalog's search, with its line. */
    unusable: () => {
      next();
      toCatalog(lastWords.current);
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

/** What's wrong with a price, as typed; null for one a search can use. */
function priceRefused(typed: string): string | null {
  if (typed.includes(",")) return tb("compose.budgetWhole", { currency: CURRENCY });
  if (priceIn(typed) === null) return tb("listed.noPrice");
  return (budgetOf(typed) ?? 0) > MOST_BUDGET
    ? tb("compose.budgetTooBig", { amount: formatAmount(MOST_BUDGET) })
    : null;
}

/** The draft for these words at that price. The same words keep what the buyer already chose and said of the product, at
 * the new price; other words start afresh, in the same zones. */
function searchOf(draft: FindDraft | null | undefined, words: string, price: string): FindDraft {
  const same = draft?.words === words ? draft : null;
  const terms = same?.terms;
  return {
    words,
    price,
    chosen: same?.chosen ?? null,
    keptAt: new Date().toISOString(),
    terms: terms && (terms.budget === price ? terms : { ...terms, budget: price, budgetFor: terms.quantity }),
    ...(same ? {} : { guidance: undefined }),
  };
}

/** B05 · Que cherches-tu ?, and for a signed-in buyer who speaks, the guidance's states (src/screens/Guided.tsx). */
export function FindSearch() {
  const router = useRouter();
  const send = useApi();
  const scope = useBuyerScope();
  const zones = useSearchZones();
  const { cacheTag } = useSession();
  const { draft, keep, now: kept, drop } = useFindDraft();
  const close = useClose();
  const goTo = useGo();
  const online = useOnline();
  // What's typed starts from the draft once it's read; typed before that, it's the buyer's.
  const [typed, setTyped] = useState<string | null>(null);
  const [typedPrice, setTypedPrice] = useState<string | null>(null);
  const words = typed ?? draft?.words ?? "";
  const price = typedPrice ?? priceOf(draft);
  const [refused, setRefused] = useState<{ words: string | null; price: string | null }>({ words: null, price: null });
  const [attempt, setAttempt] = useState(0);
  // Opened to say something new: the field is ready to type in, as Accueil's search promises (ADR-086). Not once they
  // chose to speak: the page comes back without the keyboard, which a touch of the field brings.
  const [spoke, setSpoke] = useState(false);
  // What was said is Mon Bro's to understand; what's typed is searched as it's written.
  const [said, setSaid] = useState(false);
  const blank = draft === null && !spoke;
  const keepGuidance = useKeepGuidance();
  const guidance = useGuide({
    signedIn: scope.signedIn,
    draft,
    keepGuidance,
    // The words said, or those typed, in the form. Nothing here reads the render's words, which an answer that comes late
    // would find old.
    toCatalogSearch: (heard) => {
      setTyped((now) => (heard ?? now)?.slice(0, MOST_WORDS) ?? null);
    },
  });
  const { guide } = guidance;
  // Guidage · trop d'essais counts the server's wait down on the screen (handoff 4's part 1 F09),
  // each refusal on its own.
  const waitLeft = useWaitDown(guide.view === "limited" ? guide : null);
  const catalog = !scope.signedIn || guide.view === "catalog";
  // What stopped the microphone they pressed is told, its session's end included.
  const guided = !catalog && (said || Boolean(draft?.guidance) || (spoke && guide.view === "expired"));

  // Leaving keeps what was typed, by whichever back: the screen unmounts. Not once it's kept by a press that went on, and
  // not into another session's draft (a sign-out meanwhile). A field emptied empties the draft. Words that aren't those of
  // the draft's guidance any more let its session go, once (ai §13).
  const leaving = useRef({ words, price, draft, keep, drop, send, tag: cacheTag });
  useEffect(() => {
    leaving.current = { words, price, draft, keep, drop, send, tag: cacheTag };
  });
  // Shown (again): Trouve-moi ça is open, and a press may go on.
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
      const same = text === (left.draft?.words ?? "");
      if (closed.current || left.tag !== tag || (same && left.price === priceOf(left.draft))) return;
      const session = same ? undefined : left.draft?.guidance;
      if (session) void discardGuidance(left.send, session.id, newCommand().key).catch(() => undefined);
      const done = text === "" && left.price === "" ? left.drop() : left.keep(searchOf(left.draft, text, left.price));
      void done.catch(() => undefined);
    };
  }, []);

  const keepWords = (next: string) => {
    void keep(searchOf(kept() ?? draft, next, price)).catch(() => undefined);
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
      setSaid(true);
      keepWords(text);
      void guidance.say(text, 0, from);
    },
    onExpired: guidance.expired,
  });
  const voiceSlot: VoiceSlot = {
    mic: voice.mic,
    refused: voice.view.kind === "refused",
    onMic: () => {
      setSpoke(true);
      voice.start();
    },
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
  /** The guided page's search key: the words it shows, sent as one message. */
  const onSearch = () => {
    const next = words.trim();
    if (next === "") {
      guidance.clear();
      return;
    }
    // Sent from a guided page: guided still, whatever the draft has of its session meanwhile.
    setSaid(true);
    setTyped(next);
    keepWords(next);
    // Nothing is sent while the server's wait runs, the search key included (F09).
    if (waitLeft !== null && waitLeft > 0) guidance.hold(next);
    else void guidance.say(next);
  };
  /** "Continuer": the product and the values the buyer confirmed (T67), with the session, go to the results; to the composer
   * first when no price was said. */
  const go = (from: IntentGuidanceBody) => {
    const composed = composedOf(from.terms, draft?.terms);
    if (!composed) return;
    goTo(priceIn(composed.terms.budget) === null ? COMPOSER : RESULTS, {
      words: words.trim(),
      chosen: composed.chosen,
      terms: composed.terms,
      guidance: { id: from.id, version: from.version },
    });
  };

  // A voice step, over B05: the consent, the recording, its transcription and their stops.
  if (!catalog && voice.view.kind !== "idle" && voice.view.kind !== "refused") {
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
  if (guided) {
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
            close({ words: held, chosen: same(draft, held) ? (draft?.chosen ?? null) : null });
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
            close({ words: words.trim(), chosen: same(draft, words) ? (draft?.chosen ?? null) : null });
          }}
          onSuggest={() => {
            goTo(SUGGEST, { words: words.trim(), chosen: null });
          }}
          guide={
            <>
              {guide.resumed ? <GuideResumed /> : null}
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
        autoFocus={false}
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

  const quantity = same(draft, words) ? quantityOf(draft?.terms?.quantity ?? "1") : 1;
  return (
    <AskForm
      onBack={onBack}
      words={words.slice(0, MOST_WORDS)}
      onWords={(next) => {
        setTyped(next);
        setRefused((was) => ({ ...was, words: null }));
      }}
      price={budgetGrouped(price)}
      onPrice={(next) => {
        setTypedPrice(next);
        setRefused((was) => ({ ...was, price: null }));
      }}
      priceHint={quantity !== null && quantity > 1 ? tb("compose.budgetFor", { count: countText(quantity) }) : null}
      refused={refused}
      attempt={attempt}
      zones={zones.kind === "ready" ? zones.all.map((zone) => zone.name) : zones.kind === "none" ? [] : null}
      onZones={() => {
        router.push(zones.kind === "none" ? "/mes-zones" : ZONES);
      }}
      onGo={() => {
        const looked = searchWords(words);
        const wrong = { words: looked === "" ? tb("listed.noWords") : null, price: priceRefused(price) };
        setRefused(wrong);
        setAttempt((was) => was + 1);
        if (wrong.words || wrong.price) return;
        // The draft says it from now on, whichever page changes it.
        setTyped(null);
        setTypedPrice(null);
        goTo(RESULTS, searchOf(kept() ?? draft, looked, price));
      }}
      // No microphone that can't be used, unless it stopped under the person's hand: its line says why.
      voice={!catalog && voice.mic && (voice.mic.kind === "ready" || spoke) ? voiceSlot : null}
      autoFocus={blank}
    />
  );
}

/** Whether the words are still those the draft was kept for. */
const same = (draft: FindDraft | null | undefined, words: string) => draft?.words === words.trim();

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
