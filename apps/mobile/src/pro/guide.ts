// M07's guided search (Stage 2A slice 5; ai §3, §4.2, §13.1, §19; T20, T54, T65, T67 to T69;
// docs/plans/stage-2a-app-pro-search.md section 2): a session for the active branch opened when
// M07's search opens, one message per search key under one id across its retries (T54), one tap per
// answer, each answer drawn only if it answers the last thing the shop did on this screen (T67), and
// the catalog's search whenever the guidance can't serve (T69). The session lives in this hook's
// memory alone (T13, T14, T68), and is discarded when the screen closes, a branch switch included.
import { useEffect, useRef, useState } from "react";

import { newCommand, useCommand } from "../api/commands.ts";
import { FailureError } from "../api/query.ts";
import {
  answerSelection,
  createSelection,
  discardSelection,
  readSelection,
  sendSelectionMessage,
} from "../api/selection.ts";
import type { Send } from "../api/session.ts";
import type { ProductSelectionGuidanceBody, SelectionAnswerBody } from "../api/shapes.ts";
import type { FromVoice } from "../requests/dictation.ts";

type Session = ProductSelectionGuidanceBody;

/** What M07 draws of the guidance. */
export type ProGuideView =
  /** The session opening: the field, nothing to search yet. */
  | { kind: "opening" }
  /** The session's step (src/pro/guided.ts). */
  | { kind: "ready" }
  /** Words on their way: « Mon Bro lit votre recherche… », with « Annuler ». */
  | { kind: "waiting" }
  /** No answer came, or the session couldn't be read: « Réessayer » sends the same words (or tap)
   * under the same key. `tap` when it was a choice. */
  | { kind: "interrupted"; offline: boolean; tap: boolean }
  /** RATE_LIMITED: the server's wait, nothing sent. */
  | { kind: "limited"; wait: number | null }
  /** M07 / Guidage indisponible (`note`), or the search as today, offline at the opening. */
  | { kind: "catalog"; note: boolean };

export type ProGuide = { view: ProGuideView; session: Session | null };

/** How an opening ended: its session, the catalog's search (`note` for M07 / Guidage indisponible's
 * line), or null when the screen closed or the branch changed meanwhile. */
type Opened = { session: Session } | { catalog: boolean } | null;

const ENDED = ["completed", "discarded", "expired", "failed"];
/** A session's states while one of its messages is processed (a try whose answer was lost). */
const BUSY = ["understanding", "retrieving_matches"];
/** A session still processed is read again every 2 seconds, 5 times at most, before M07 stops. */
const REREAD_MS = 2000;
const MOST_REREADS = 5;

const pause = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

const failureOf = (error: unknown) => (error instanceof FailureError ? error.failure : null);

export function useSelectionGuide({
  send,
  branchId,
  enabled,
  online,
}: {
  send: Send;
  branchId: string;
  /** M07's search is open for this branch, for staff it lets search (`mayRegister`). */
  enabled: boolean;
  online: boolean;
}) {
  const [guide, setShown] = useState<ProGuide>({ view: { kind: "opening" }, session: null });
  const latest = useRef(guide);
  const setGuide = (next: ProGuide) => {
    latest.current = next;
    setShown(next);
  };
  const message = useCommand();
  const tapping = useCommand();
  const known = useRef({ online });
  useEffect(() => {
    known.current = { online };
  });
  // Each thing the shop does on this screen is a turn: an answer to an earlier turn is dropped (T67).
  const turn = useRef(0);
  const mounted = useRef(true);
  // The newest session the server answered, drawn or not: the one the next words go to.
  const fresh = useRef<Session | null>(null);
  // The opening under way, which words wait on, and the screen's life for the branch it opened for:
  // an opening answered after the screen closed or the branch changed is discarded, never drawn.
  const opening = useRef<Promise<Opened> | null>(null);
  const epoch = useRef(0);
  // The words on their way, and the newest other words sent meanwhile, with their own turn: they go
  // once those are answered, unless the shop did something else since.
  const flight = useRef<{ words: string; at: { current: number } } | null>(null);
  const queued = useRef<{ words: string; at: number; from: FromVoice | undefined } | null>(null);
  // Words answered after « Annuler »: the same words again draw that answer, with no second message.
  const heard = useRef<{ words: string; session: Session } | null>(null);
  // What « Réessayer » does again.
  const again = useRef<(() => void) | null>(null);

  const next = () => {
    turn.current += 1;
    return turn.current;
  };
  const stale = (at: number) => !mounted.current || at !== turn.current;
  const inCatalog = () => latest.current.view.kind === "catalog";
  /** The words sent while others were on their way, taken once. */
  const takeQueued = () => {
    const waiting = queued.current;
    queued.current = null;
    return waiting;
  };

  /** Whether an answer is of the session M07 holds (or the first), kept as the newest when it is. */
  const current = (session: Session) => {
    const held = fresh.current;
    if (held && held.id !== session.id) return false;
    if (!held || session.version >= held.version) fresh.current = session;
    return true;
  };

  const toCatalog = (note: boolean) => {
    again.current = null;
    setGuide({ view: { kind: "catalog", note }, session: latest.current.session });
  };

  const discard = (session: Session | null) => {
    if (!session || ENDED.includes(session.status)) return;
    // Once, never retried: a session nobody discards expires 24 hours after its last change (FQ98).
    void discardSelection(send, branchId, session.id, newCommand().key).catch(() => undefined);
  };

  /** The session opening for the branch, one at a time: the one under way if there is one. */
  const start = (): Promise<Opened> => {
    if (opening.current) return opening.current;
    const life = epoch.current;
    const going = (async (): Promise<Opened> => {
      try {
        const answer = await createSelection(send, branchId, newCommand().key);
        if (life !== epoch.current || !mounted.current) {
          if (answer.kind === "session") discard(answer.session);
          return null;
        }
        if (answer.kind === "unusable" || answer.session.status === "failed") return { catalog: true };
        fresh.current = answer.session;
        return { session: answer.session };
      } catch (error) {
        if (life !== epoch.current) return null;
        const failure = failureOf(error);
        return { catalog: failure?.kind !== "offline" && failure?.kind !== "signedOut" };
      }
    })();
    opening.current = going;
    void going.finally(() => {
      if (opening.current === going) opening.current = null;
    });
    return going;
  };

  /** A session for the branch, drawn for the turn that asked: its step, or the catalog's search when
   * it can't serve (T69). */
  const open = async (at: number): Promise<Opened> => {
    const opened = await start();
    if (opened && !stale(at)) {
      if ("session" in opened) setGuide({ view: { kind: "ready" }, session: opened.session });
      else toCatalog(opened.catalog);
    }
    return opened;
  };

  /** The session read again until none of its messages is processed, a few times at most: null when
   * a read stops, when it's still processed, or when the shop did something else meanwhile. */
  const settledRead = async (id: string, at: number) => {
    const quiet = async () => {
      try {
        const answer = await readSelection(send, branchId, id);
        return answer.kind === "session" ? answer.session : null;
      } catch {
        return null;
      }
    };
    let now = await quiet();
    for (let tries = 0; now && BUSY.includes(now.status); tries += 1) {
      if (tries >= MOST_REREADS || stale(at)) return null;
      await pause(REREAD_MS);
      if (stale(at)) return null;
      now = await quiet();
    }
    return now && current(now) ? now : null;
  };

  /** The session as it now stands, drawn when it answers the shop's last action. "again" when it
   * ended and the words should go to a new one. */
  const apply = (session: Session, at: number): "again" | undefined => {
    if (!current(session) || stale(at)) return undefined;
    if (session.status === "failed") {
      toCatalog(true);
      return undefined;
    }
    if (ENDED.includes(session.status)) return "again";
    setGuide({ view: { kind: "ready" }, session });
    return undefined;
  };

  /** The words sent as one message, under one key for these words to this session until it's
   * answered (T54); after a conflict, the session read again and the same key sent once more. */
  const deliver = async (
    session: Session,
    words: string,
    from: FromVoice | undefined,
    mine: { current: number },
    retryKey?: string,
  ): Promise<"again" | undefined> => {
    // A transcript names its recording, the session's own (T70); words typed name none.
    const recordingId = from?.sessionId === session.id ? from.recordingId : undefined;
    const key = retryKey ?? message.key(`${session.id}\n${words}\n${recordingId ?? ""}`);
    try {
      const answer = await sendSelectionMessage(send, branchId, session.id, key, session.version, words, recordingId);
      message.settle();
      if (answer.kind === "unusable") {
        if (!stale(mine.current)) toCatalog(true);
        return undefined;
      }
      if (stale(mine.current) && current(answer.session)) heard.current = { words, session: answer.session };
      return apply(answer.session, mine.current);
    } catch (error) {
      const failure = failureOf(error);
      if (retryKey === undefined && (failure?.kind === "stateConflict" || failure?.kind === "versionConflict")) {
        // Still processed, or the session moved on: read again, then the same key once more.
        const now = await settledRead(session.id, mine.current);
        if (stale(mine.current)) return undefined;
        if (!now) {
          setGuide({ view: { kind: "interrupted", offline: false, tap: false }, session: latest.current.session });
          again.current = () => void say(words, from);
          return undefined;
        }
        if (ENDED.includes(now.status)) {
          message.settle(error);
          return apply(now, mine.current);
        }
        if (now.messages_left === 0) {
          message.settle(error);
          toCatalog(true);
          return undefined;
        }
        return deliver(now, words, from, mine, key);
      }
      message.settle(error);
      if (stale(mine.current)) return undefined;
      if (failure?.kind === "offline" || failure?.kind === "unavailable") {
        setGuide({ view: { kind: "interrupted", offline: failure.kind === "offline", tap: false }, session });
        again.current = () => void say(words, from);
      } else if (failure?.kind === "rateLimited") {
        setGuide({ view: { kind: "limited", wait: failure.waitSeconds }, session });
        again.current = null;
      } else if ((failure?.kind === "rule" && failure.code === "SESSION_EXPIRED") || failure?.kind === "missing") {
        // The session is gone: the next words, these included, go to a new one.
        if (fresh.current?.id === session.id) fresh.current = null;
        return "again";
      } else if (failure?.kind === "stateConflict" || failure?.kind === "versionConflict") {
        setGuide({ view: { kind: "interrupted", offline: false, tap: false }, session });
        again.current = () => void say(words, from);
      } else if (failure?.kind !== "signedOut") toCatalog(true);
    }
    return undefined;
  };

  /** The session the words go to: the newest answered, else the opening under way, else a new one. */
  const usable = (): Promise<Opened> => {
    const held = fresh.current;
    return held && !ENDED.includes(held.status) ? Promise.resolve({ session: held }) : start();
  };

  /** The shop's words, as one message (ai §4.2); a transcript's with the recording it came from. */
  const say = async (words: string, from?: FromVoice, depth = 0): Promise<void> => {
    if (inCatalog()) return;
    const at = next();
    queued.current = null;
    const going = flight.current;
    if (going) {
      // Words on their way: the same words wait for their answer, other words go after it, with this
      // turn, so they go only if the shop does nothing else meanwhile.
      setGuide({ view: { kind: "waiting" }, session: latest.current.session });
      if (going.words === words) going.at.current = at;
      else queued.current = { words, at, from };
      return;
    }
    if (!known.current.online) {
      setGuide({ view: { kind: "interrupted", offline: true, tap: false }, session: latest.current.session });
      again.current = () => void say(words, from);
      return;
    }
    const answered = heard.current;
    heard.current = null;
    // These words were answered after « Annuler »: that answer, with no second message.
    if (answered?.words === words && fresh.current === answered.session && apply(answered.session, at) !== "again")
      return;
    setGuide({ view: { kind: "waiting" }, session: latest.current.session });
    const opened = await usable();
    if (stale(at) || !opened) return;
    if ("catalog" in opened) {
      // The opening the words waited on can't serve: the catalog's search by the words (T69).
      toCatalog(opened.catalog);
      return;
    }
    const { session } = opened;
    if (session.messages_left === 0) {
      toCatalog(true);
      return;
    }
    const mine = { words, at: { current: at } };
    flight.current = mine;
    let then: "again" | undefined;
    try {
      then = await deliver(session, words, from, mine.at);
    } finally {
      if (flight.current === mine) flight.current = null;
    }
    if (then === "again" && !stale(mine.at.current)) {
      // Expired, ended or gone: a new session, and the same words to it, once (plan section 3); the
      // recording was the old session's, so they go as words alone (T70).
      fresh.current = null;
      if (depth === 0) void say(words, undefined, depth + 1);
      else toCatalog(true);
      return;
    }
    const waiting = takeQueued();
    if (waiting && !stale(waiting.at)) void say(waiting.words, waiting.from);
  };

  /** A tap, answered with no model call, at the version drawn (ai §4.2). */
  const answer = async (body: SelectionAnswerBody): Promise<void> => {
    const session = latest.current.session;
    if (!session || latest.current.view.kind === "catalog") return;
    const at = next();
    if (!known.current.online) {
      setGuide({ view: { kind: "interrupted", offline: true, tap: true }, session });
      again.current = () => void answer(body);
      return;
    }
    setGuide({ view: { kind: "waiting" }, session });
    const key = tapping.key(`${session.id}\n${String(session.version)}\n${JSON.stringify(body)}`);
    try {
      const answered = await answerSelection(send, branchId, session.id, key, session.version, body);
      tapping.settle();
      if (answered.kind === "unusable") {
        if (!stale(at)) toCatalog(true);
        return;
      }
      if (apply(answered.session, at) === "again") {
        fresh.current = null;
        await open(at);
      }
    } catch (error) {
      tapping.settle(error);
      if (stale(at)) return;
      const failure = failureOf(error);
      if (failure?.kind === "versionConflict" || failure?.kind === "stateConflict") {
        // The session moved on: its latest state is drawn, and the shop chooses again from it.
        const now = await settledRead(session.id, at);
        if (stale(at)) return;
        if (now && apply(now, at) === undefined) return;
        if (now) {
          fresh.current = null;
          await open(at);
          return;
        }
      }
      if (failure?.kind === "rule" && failure.code === "SESSION_EXPIRED") {
        fresh.current = null;
        await open(at);
        return;
      }
      if (failure?.kind === "rateLimited") {
        setGuide({ view: { kind: "limited", wait: failure.waitSeconds }, session });
        return;
      }
      if (failure?.kind === "signedOut") return;
      if (
        failure?.kind === "offline" ||
        failure?.kind === "unavailable" ||
        failure?.kind === "versionConflict" ||
        failure?.kind === "stateConflict"
      ) {
        // Lost, or the session couldn't be read again: « Réessayer » sends the same tap, same key.
        setGuide({ view: { kind: "interrupted", offline: failure.kind === "offline", tap: true }, session });
        again.current = () => void answer(body);
        return;
      }
      // A refusal the same tap would meet again (not allowed, gone, refused, another body under its
      // key): the catalog's search, with its line.
      toCatalog(true);
    }
  };

  // The session opens with the screen, for the branch and the staff it serves; it's discarded as
  // the screen closes or the branch changes (T20).
  useEffect(() => {
    mounted.current = true;
    if (!enabled || branchId === "") return undefined;
    // A branch switched back, or the search let again: nothing of the session discarded is drawn.
    if (latest.current.view.kind !== "opening" || latest.current.session !== null)
      setGuide({ view: { kind: "opening" }, session: null });
    const at = next();
    if (known.current.online) void open(at);
    else toCatalog(false);
    return () => {
      mounted.current = false;
      epoch.current += 1;
      turn.current += 1;
      const held = fresh.current;
      fresh.current = null;
      opening.current = null;
      flight.current = null;
      queued.current = null;
      heard.current = null;
      again.current = null;
      discard(held);
    };
    // Opened once per branch: `open` and `toCatalog` read the latest state through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, branchId]);

  return {
    guide,
    say: (words: string, from?: FromVoice) => {
      const trimmed = words.trim();
      if (trimmed !== "") void say(trimmed, from);
    },
    answer: (body: SelectionAnswerBody) => void answer(body),
    /** « Annuler »: M07 stops waiting, keeps the words, and drops the answer when it comes. An opening
     * the words waited on is drawn when it comes. */
    cancel: () => {
      const at = next();
      queued.current = null;
      const shown = latest.current.session ?? fresh.current;
      if (shown) setGuide({ view: { kind: "ready" }, session: shown });
      else {
        setGuide({ view: { kind: "opening" }, session: null });
        void open(at);
      }
    },
    /** « Chercher moi-même dans le catalogue »: today's search by the words, with no line. */
    browse: () => {
      next();
      queued.current = null;
      toCatalog(false);
    },
    retry: () => {
      const doing = again.current;
      again.current = null;
      if (doing) doing();
    },
    /** A step M07 can't draw (src/pro/guided.ts `selectionStepOf`): M07 / Guidage indisponible. */
    unusable: () => {
      next();
      if (!inCatalog()) toCatalog(true);
    },
    /** SESSION_EXPIRED on a recording (the voice's): a new session, quietly, or the one opening. */
    expired: () => {
      fresh.current = null;
      void open(next());
    },
  };
}
