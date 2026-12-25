// B10's search in the buyer's own words (Stage 3; ai §4.2, §8.1, §13.1; T54, T66 to T69;
// docs/plans/stage-3-app-price-guidance.md): one session a search, for the zones compared, started by the
// words sent or by the microphone, never by opening the page. Other words, or the same ones asked again, start
// afresh, so nothing tapped before narrows what's found. One call goes at a time, in order, and an answer is
// drawn only if the buyer did nothing since (T67). Words sent and never answered go again under their own key
// (T54). Whenever the server can't answer, B10 keeps its own search (T69). A session lives in this hook's
// memory alone (T14, T68), and is discarded as another starts, as the page closes or as its zones change.
import { useEffect, useRef, useState } from "react";

import { newCommand, useCommand } from "../api/commands.ts";
import {
  answerDayGuidance,
  createDayGuidance,
  discardDayGuidance,
  readDayGuidance,
  sendDayMessage,
  type DayGuided,
} from "../api/dayGuidance.ts";
import type { Failure } from "../api/failures.ts";
import { FailureError } from "../api/query.ts";
import type { Send } from "../api/session.ts";
import type { DailyPriceAnswerBody, DailyPriceGuidanceBody } from "../api/shapes.ts";
import type { FromVoice, Opened } from "../requests/dictation.ts";

type Session = DailyPriceGuidanceBody;

export type DayGuideView =
  /** Nothing sent, or the words changed since: B10's own search. */
  | { kind: "off" }
  /** Words on their way: « Mon Bro lit ta recherche… », with « Annuler ». */
  | { kind: "waiting" }
  /** The session's answer (src/daily/dayGuided.ts); `busy` while a tap on it is on its way, `tapped` once a
   * choice narrowed it: « Changer mon choix ». */
  | { kind: "answered"; session: Session; busy: boolean; tapped: boolean }
  /** No answer, or too many tries with the server's wait: « Réessayer » does the same again. A choice's keeps
   * the `session` it was made on, whose packs stay. */
  | { kind: "stopped"; why: "offline" | "lost" | "limited"; wait: number | null; session: Session | null };

const ENDED = ["completed", "discarded", "expired", "failed"];
const OFF: DayGuideView = { kind: "off" };

const failureOf = (error: unknown): Failure | null => (error instanceof FailureError ? error.failure : null);
const conflicts = (error: unknown) => ["stateConflict", "versionConflict"].includes(failureOf(error)?.kind ?? "");
/** The session is over, or isn't there. */
const gone = (error: unknown) => {
  const failure = failureOf(error);
  return failure?.kind === "missing" || (failure?.kind === "rule" && failure.code === "SESSION_EXPIRED");
};
/** The server reads no words now, or couldn't read these (T69). */
const unavailable = (error: unknown) => {
  const failure = failureOf(error);
  return failure?.kind === "rule" && failure.code === "AI_UNAVAILABLE";
};

/** The search a session holds: the words sent, the recording they came from, and what became of them.
 * `unseen`: answered once the buyer had moved on, so the same words draw it with no second message. */
type Search = {
  session: Session;
  words: string;
  from: FromVoice | undefined;
  state: "sent" | "unseen" | "seen";
  tapped: boolean;
};

type State = { place: string; view: DayGuideView; voice: Session | null };
const opened = (place: string): State => ({ place, view: OFF, voice: null });

/** `place`: the zones compared, as the page's reads name them; empty while words can't be sent.
 * `onUnserved`: the server couldn't answer (T69), these words when some were sent, so the page keeps its own
 * search, and reads again whether words are served at all. */
export function useDayGuide(send: Send, place: string, onUnserved: (words: string | null) => void) {
  const [state, setState] = useState(() => opened(place));
  // Other zones, or words served again: nothing of the last session is drawn.
  if (state.place !== place) setState(opened(place));
  const change = (next: Partial<State>) => {
    setState((now) => (now.place === place ? { ...now, ...next } : now));
  };
  const opening = useCommand();
  const message = useCommand();
  const tapping = useCommand();
  /** What the buyer does here, each a turn: an answer to an earlier one isn't drawn. */
  const turn = useRef(0);
  /** The page's life for these zones: what's answered after it ended is discarded. */
  const life = useRef(0);
  const held = useRef<Search | null>(null);
  /** A session with no words yet: the microphone's, or one whose search was cancelled as it started. */
  const unused = useRef<Session | null>(null);
  /** The calls, one after the other. */
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const again = useRef<(() => void) | null>(null);

  const nextTurn = () => {
    turn.current += 1;
    again.current = null;
    return turn.current;
  };
  const inLine = <T>(work: () => Promise<T>): Promise<T> => {
    const going = line.current.then(work);
    line.current = going.catch(() => undefined);
    return going;
  };
  const discard = (session: Session | undefined | null) => {
    if (session) void discardDayGuidance(send, session.id, newCommand().key).catch(() => undefined);
  };
  /** B10's own search again, for these words. */
  const unserved = (at: number, words: string | null) => {
    if (at === turn.current) change({ view: OFF });
    onUnserved(at === turn.current ? words : null);
  };

  /** The session with no words yet, or a new one, for the page as it was when asked (`mine`): "off" when the
   * server serves none, null when the page closed or changed its zones meanwhile. */
  const fresh = async (mine: number): Promise<Session | "off" | null> => {
    if (mine !== life.current) return null;
    if (place === "") return "off";
    if (unused.current) return unused.current;
    let answer: DayGuided;
    try {
      answer = await createDayGuidance(send, place.split(","), opening.key(place));
      opening.settle();
    } catch (error) {
      opening.settle(error);
      if (unavailable(error)) return mine === life.current ? "off" : null;
      throw error;
    }
    if (mine !== life.current) {
      if (answer.kind === "session") discard(answer.session);
      return null;
    }
    if (answer.kind === "unusable" || ENDED.includes(answer.session.status)) return "off";
    unused.current = answer.session;
    return answer.session;
  };

  /** False when trying the same again would change nothing. */
  const stop = (error: unknown, at: number, session: Session | null, redo: () => void): boolean => {
    const failure = failureOf(error);
    const why =
      failure?.kind === "offline"
        ? "offline"
        : failure?.kind === "rateLimited"
          ? "limited"
          : failure?.kind === "unavailable" || conflicts(error)
            ? "lost"
            : null;
    if (why === null) return false;
    if (at !== turn.current) return true;
    again.current = redo;
    change({
      view: { kind: "stopped", why, wait: failure?.kind === "rateLimited" ? failure.waitSeconds : null, session },
    });
    return true;
  };

  /** The words as one message, under one key until it's answered. While an earlier try is still being read,
   * or once the session moved on, the session is read again and the same key goes once more. */
  const deliver = async (search: Search): Promise<DayGuided> => {
    const { session: to, words, from } = search;
    // A transcript names its recording, that session's own; to another they go as words alone (T70).
    const recordingId = from?.sessionId === to.id ? from.recordingId : undefined;
    const key = message.key(`${to.id}\n${words}\n${recordingId ?? ""}`);
    try {
      return await sendDayMessage(send, to.id, key, to.version, words, recordingId);
    } catch (error) {
      if (!conflicts(error)) throw error;
      const now = await readDayGuidance(send, to.id);
      if (now.kind === "unusable" || ENDED.includes(now.session.status) || now.session.messages_left === 0)
        throw new FailureError({ kind: "missing", param: null });
      return sendDayMessage(send, to.id, key, now.session.version, words, recordingId);
    }
  };

  const say = (words: string, from?: FromVoice) => {
    const at = nextTurn();
    const mine = life.current;
    change({ view: { kind: "waiting" }, voice: null });
    const go = async (first: boolean): Promise<void> => {
      if (at !== turn.current) return;
      const last = held.current;
      if (last?.state === "unseen" && last.words === words) {
        last.state = "seen";
        change({ view: { kind: "answered", session: last.session, busy: false, tapped: false } });
        return;
      }
      let search = last?.state === "sent" && last.words === words ? last : null;
      try {
        if (!search) {
          const session = await fresh(mine);
          // Cancelled as it started: it waits for the next words.
          if (at !== turn.current) return;
          if (session === "off") unserved(at, words);
          if (session === "off" || session === null) return;
          discard(last?.session);
          unused.current = null;
          // The microphone's too, until these words took it.
          change({ voice: null });
          search = { session, words, from, state: "sent", tapped: false };
          held.current = search;
        }
        const answer = await deliver(search);
        message.settle();
        if (mine !== life.current) return;
        if (answer.kind === "unusable" || answer.session.status === "failed") {
          held.current = null;
          discard(search.session);
          unserved(at, words);
          return;
        }
        search.session = answer.session;
        search.state = at === turn.current ? "seen" : "unseen";
        if (search.state === "seen")
          change({ view: { kind: "answered", session: answer.session, busy: false, tapped: false } });
      } catch (error) {
        if (mine !== life.current) return;
        // A conflict or a model that didn't answer judged nothing: these words keep their key and session.
        if (!conflicts(error) && !unavailable(error)) message.settle(error);
        if (gone(error)) {
          held.current = null;
          if (first) return go(false);
        }
        const redo = () => {
          say(words, from);
        };
        if (!stop(error, at, null, redo)) unserved(at, words);
      }
    };
    void inLine(() => go(true));
  };

  /** A tap, answered with no model call, on the search drawn, at its version. */
  const tap = (search: Search, body: DailyPriceAnswerBody) => {
    const at = nextTurn();
    const mine = life.current;
    const { session: to } = search;
    change({ view: { kind: "answered", session: to, busy: true, tapped: search.tapped } });
    const draw = (answer: DayGuided) => {
      if (mine !== life.current) return;
      if (answer.kind === "unusable" || ENDED.includes(answer.session.status)) {
        unserved(at, null);
        return;
      }
      search.session = answer.session;
      search.tapped ||= body.kind !== "confirm";
      if (at === turn.current)
        change({ view: { kind: "answered", session: answer.session, busy: false, tapped: search.tapped } });
    };
    const failed = (error: unknown) => {
      const redo = () => {
        tap(search, body);
      };
      // Its words can be asked again, afresh, over the list as it is now.
      if (!stop(error, at, search.session, redo)) unserved(at, null);
    };
    void inLine(async () => {
      try {
        const key = tapping.key(`${to.id}\n${String(to.version)}\n${JSON.stringify(body)}`);
        draw(await answerDayGuidance(send, to.id, key, to.version, body));
        tapping.settle();
      } catch (error) {
        tapping.settle(error);
        if (mine !== life.current) return;
        // The session moved on: it's drawn as it stands, and the buyer chooses again.
        if (conflicts(error)) await readDayGuidance(send, to.id).then(draw, failed);
        else failed(error);
      }
    });
  };

  // Discarded as the page closes, or as its zones change.
  useEffect(
    () => () => {
      life.current += 1;
      turn.current += 1;
      const mine = [held.current?.session, unused.current];
      held.current = null;
      unused.current = null;
      again.current = null;
      mine.forEach(discard);
    },
    // The sessions of these zones: `discard` only reads what it's given.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [place],
  );

  const shown = state.place === place ? state : opened(place);
  return {
    view: shown.view,
    /** The microphone's session, until its words are sent. */
    voice: shown.voice,
    say,
    answer: (body: DailyPriceAnswerBody) => {
      const search = held.current;
      if (search && shown.view.kind === "answered" && shown.view.session.id === search.session.id) tap(search, body);
    },
    /** The words changed, or « Annuler »: B10's own search again. */
    leave: () => {
      nextTurn();
      if (shown.view.kind !== "off") change({ view: OFF });
    },
    retry: () => {
      again.current?.();
    },
    /** A session to record in, as the microphone is pressed (`Opened`). */
    open: async (): Promise<Opened<Session>> => {
      const mine = life.current;
      try {
        const session = await inLine(() => fresh(mine));
        if (session === "off") onUnserved(null);
        else change({ voice: session });
        return session;
      } catch {
        return mine === life.current ? "failed" : null;
      }
    },
    /** SESSION_EXPIRED on a recording: the next press starts another. */
    expired: () => {
      unused.current = null;
      change({ voice: null });
    },
  };
}
