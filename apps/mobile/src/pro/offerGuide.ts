// M06's guided offer (Stage 2A slice 6; ai §3, §4.2, §7.2, §13.1; T8, T20, T54, T67 to T69;
// docs/plans/stage-2a-app-offer-guidance.md section 2): a session for the branch and the lead, opened
// when the shop asks to describe its offer (`begin`, « Décrire mon offre avec mes mots »; ADR-067); the
// shop's words sent as one message on « Préremplir mon offre »,
// under one key across its retries (T54); each answer drawn only if it answers the last thing the
// shop did (T67); the form as built whenever the guidance can't serve (T69). The session lives in this
// hook's memory alone (T13, T14, T68), and is discarded once when the composer closes, a branch switch
// and a lead gone included (T20), or when the shop chooses the form. At a sign-out the account is gone
// before the composer closes, so the discard is refused and the session expires on its own (FQ98).
import { useEffect, useRef, useState } from "react";

import { newCommand, useCommand } from "../api/commands.ts";
import {
  answerOfferGuide,
  createOfferGuide,
  discardOfferGuide,
  readOfferGuide,
  sendOfferGuideMessage,
  type OfferGuideFor,
} from "../api/offerGuidance.ts";
import type { LeadDetail } from "../api/leads.ts";
import { FailureError } from "../api/query.ts";
import type { Send } from "../api/session.ts";
import type { OfferGuidanceAnswerBody, OfferGuidanceBody } from "../api/shapes.ts";
import { offerRouteOf, proposalsOf } from "./offerGuided.ts";

type Session = OfferGuidanceBody;

/** What a message's try left on M06 / Décrire l'offre: lost (« Préremplir mon offre » sends the same
 * words under the same key), or RATE_LIMITED with the server's wait. */
export type DescribeLine = { kind: "lost"; offline: boolean } | { kind: "limited"; wait: number | null };

/** The form's line: Guidage indisponible's, the manual one, or none. */
export type FormNote = "unavailable" | "manual" | null;

export type OfferGuideView =
  /** M06 / Décrire l'offre, at once while the session opens; `busy` while the
   * words are on their way (or wait for the opening). */
  | { kind: "describe"; busy: boolean; line: DescribeLine | null }
  /** M06 / Explication of the lead's requirement `key`. */
  | { kind: "explain"; key: string }
  /** The form, with the session's values to confirm when `session` holds any. */
  | { kind: "form"; note: FormNote };

/** The view, and the session whose draft the form proposes (null: nothing proposed). */
export type OfferGuide = { view: OfferGuideView; session: Session | null };

/** How an opening ended: its session, or the form (with Guidage indisponible's line, or none when
 * offline); null when the composer closed or the shop chose the form meanwhile. */
type Opened = { session: Session } | { note: FormNote } | null;

const ENDED = ["completed", "discarded", "expired", "failed"];
/** A session's states while one of its messages is processed (a try whose answer was lost). */
const BUSY = ["understanding", "retrieving_matches"];
/** A session still processed is read again every 2 seconds, 5 times at most. */
const REREAD_MS = 2000;
const MOST_REREADS = 5;

const pause = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

const failureOf = (error: unknown) => (error instanceof FailureError ? error.failure : null);

export function useOfferGuide({
  send,
  at,
  online,
  lead,
  now,
  onLead,
  onAccess,
}: {
  send: Send;
  at: OfferGuideFor;
  online: boolean;
  /** The lead as the composer read it: its requirements and matches decide what's drawn. */
  lead: LeadDetail;
  /** The server's time now, in milliseconds (T1). */
  now: () => number;
  /** The lead read again: NOT_FOUND, STATE_CONFLICT or OFFER_STALE. */
  onLead: () => void;
  /** Espace Pro's access read again: FORBIDDEN. */
  onAccess: () => void;
}) {
  const [guide, setShown] = useState<OfferGuide>({ view: { kind: "form", note: null }, session: null });
  const latest = useRef(guide);
  const setGuide = (next: OfferGuide) => {
    latest.current = next;
    setShown(next);
  };
  const message = useCommand();
  const telling = useCommand();
  const known = useRef({ online, lead, now, onLead, onAccess });
  useEffect(() => {
    known.current = { online, lead, now, onLead, onAccess };
  });
  // Each thing the shop does here is a turn: an answer to an earlier turn is dropped (T67).
  const turn = useRef(0);
  const mounted = useRef(true);
  // The newest session the server answered: the one the words, the answer and the discard go to.
  const fresh = useRef<Session | null>(null);
  // The opening under way, which words wait on, and the guidance's life: « Remplir le formulaire » and
  // the composer's closing end it, so a session opened for it afterwards is discarded, never adopted.
  const opening = useRef<Promise<Opened> | null>(null);
  const epoch = useRef(0);
  // The words on their way, of one opening of Décrire: leaving it frees the next one to send its own.
  const flying = useRef<symbol | null>(null);
  // The form's values told to the session, once each body.
  const told = useRef<string | null>(null);

  const next = () => {
    turn.current += 1;
    return turn.current;
  };
  const stale = (mine: number) => !mounted.current || mine !== turn.current;

  const discard = (session: Session | null) => {
    if (!session || ENDED.includes(session.status)) return;
    // Once, never retried: a session nobody discards expires 24 hours after its last change (FQ98).
    void discardOfferGuide(send, at, session.id, newCommand().key).catch(() => undefined);
  };

  /** Whether an answer is of the session held (or the first), kept as the newest when it is. */
  const current = (session: Session) => {
    const held = fresh.current;
    if (held && held.id !== session.id) return false;
    if (!held || session.version >= held.version) fresh.current = session;
    return true;
  };

  const toForm = (note: FormNote, session: Session | null) => {
    setGuide({ view: { kind: "form", note }, session });
  };

  /** The form with the values the session holds; the manual line when it holds none the form takes. */
  const formOf = (session: Session) => {
    const { lead, now } = known.current;
    if (proposalsOf(session.draft, lead, now()).length > 0) toForm(null, session);
    else toForm("manual", null);
  };

  const describing = (line: DescribeLine | null) => {
    setGuide({ view: { kind: "describe", busy: false, line }, session: latest.current.session });
  };

  /** A session for the branch and the lead, under its own key, one at a time: the opening under way
   * if there is one. */
  const start = (): Promise<Opened> => {
    if (opening.current) return opening.current;
    const life = epoch.current;
    const gone = () => !mounted.current || life !== epoch.current;
    const going = (async (): Promise<Opened> => {
      try {
        const answer = await createOfferGuide(send, at, newCommand().key);
        if (gone()) {
          if (answer.kind === "session") discard(answer.session);
          return null;
        }
        if (answer.kind === "unusable" || ENDED.includes(answer.session.status)) {
          if (answer.kind === "session") discard(answer.session);
          return { note: "unavailable" };
        }
        fresh.current = answer.session;
        return { session: answer.session };
      } catch (error) {
        if (gone()) return null;
        const failure = failureOf(error);
        if (failure?.kind === "offline" || failure?.kind === "signedOut") return { note: null };
        if (
          failure?.kind === "missing" ||
          failure?.kind === "stateConflict" ||
          (failure?.kind === "rule" && failure.code === "OFFER_STALE")
        )
          known.current.onLead();
        if (failure?.kind === "forbidden") known.current.onAccess();
        return { note: "unavailable" };
      }
    })();
    opening.current = going;
    void going.finally(() => {
      if (opening.current === going) opening.current = null;
    });
    return going;
  };

  /** The session the words go to: the newest answered, else the opening under way, else a new one. */
  const usable = (): Promise<Opened> => {
    const held = fresh.current;
    return held && !ENDED.includes(held.status) ? Promise.resolve({ session: held }) : start();
  };

  /** Where an opening that can't take the words leaves them: Décrire with the offline line (« Préremplir
   * mon offre » opens one again), or the form with Guidage indisponible's line (T69). */
  const unopened = (note: FormNote) => {
    if (note === null) describing({ kind: "lost", offline: true });
    else toForm(note, null);
  };

  /** The session read again until none of its messages is processed, a few times at most: null when
   * a read stops, it's still processed, or the shop did something else meanwhile. */
  const settledRead = async (id: string, mine: number) => {
    const quiet = async () => {
      try {
        const answer = await readOfferGuide(send, at, id);
        return answer.kind === "session" ? answer.session : null;
      } catch {
        return null;
      }
    };
    let read = await quiet();
    for (let tries = 0; read && BUSY.includes(read.status); tries += 1) {
      if (tries >= MOST_REREADS || stale(mine)) return null;
      await pause(REREAD_MS);
      if (stale(mine)) return null;
      read = await quiet();
    }
    return read && !stale(mine) && current(read) ? read : null;
  };

  /** The words to a new session, once: the old one ended or was gone. */
  const again = async (words: string, mine: number, depth: number) => {
    fresh.current = null;
    if (depth > 0) {
      toForm("unavailable", null);
      return;
    }
    const opened = await start();
    if (stale(mine) || !opened) return;
    // Offline meanwhile: the words stay, and « Préremplir mon offre » opens a session again.
    if ("note" in opened) unopened(opened.note);
    else await deliver(opened.session, words, mine, depth + 1);
  };

  /** The session's answer, drawn when it answers the shop's last action (T67). */
  const route = async (session: Session, words: string, mine: number, depth: number) => {
    if (stale(mine) || !current(session)) return;
    const { lead, now } = known.current;
    if (session.intent_revision !== lead.revision) {
      // The session holds another revision than the lead read: the lead read again, and the form.
      known.current.onLead();
      toForm(null, null);
      return;
    }
    const routed = offerRouteOf(session, lead, now());
    if (routed.kind === "again") await again(words, mine, depth);
    else if (routed.kind === "explain") setGuide({ view: { kind: "explain", key: routed.key }, session });
    else if (routed.kind === "form") toForm(null, session);
    else if (routed.kind === "manual") toForm("manual", null);
    else toForm("unavailable", session);
  };

  /** The words as one message, under one key for these words to this session until it's answered
   * (T54); after a conflict, the session read again and the same key sent once more. */
  const deliver = async (
    session: Session,
    words: string,
    mine: number,
    depth: number,
    retryKey?: string,
  ): Promise<void> => {
    if (session.messages_left === 0) {
      formOf(session);
      return;
    }
    const key = retryKey ?? message.key(`${session.id}\n${words}`);
    try {
      const answer = await sendOfferGuideMessage(send, at, session.id, key, session.version, words);
      message.settle();
      if (stale(mine)) return;
      if (answer.kind === "unusable") toForm("unavailable", null);
      else await route(answer.session, words, mine, depth);
    } catch (error) {
      const failure = failureOf(error);
      if (retryKey === undefined && (failure?.kind === "stateConflict" || failure?.kind === "versionConflict")) {
        // Still processed, or the session moved on: read again, then the same key once more.
        const read = await settledRead(session.id, mine);
        if (stale(mine)) return;
        if (!read) {
          describing({ kind: "lost", offline: false });
          return;
        }
        if (ENDED.includes(read.status) || read.messages_left === 0) {
          message.settle(error);
          await route(read, words, mine, depth);
          return;
        }
        await deliver(read, words, mine, depth, key);
        return;
      }
      message.settle(error);
      if (stale(mine)) return;
      if (failure?.kind === "offline" || failure?.kind === "unavailable")
        describing({ kind: "lost", offline: failure.kind === "offline" });
      else if (failure?.kind === "rateLimited") describing({ kind: "limited", wait: failure.waitSeconds });
      else if (failure?.kind === "stateConflict") {
        // Still refused once the session is read settled and open: the lead ended (FQ69).
        known.current.onLead();
        toForm("unavailable", null);
      } else if (failure?.kind === "versionConflict") describing({ kind: "lost", offline: false });
      else if ((failure?.kind === "rule" && failure.code === "SESSION_EXPIRED") || failure?.kind === "missing") {
        // The session is gone (or the lead: read it again): the words go to a new one, once.
        if (failure.kind === "missing") known.current.onLead();
        await again(words, mine, depth);
      } else if (failure?.kind === "rule" && failure.code === "OFFER_STALE") {
        known.current.onLead();
        toForm(null, null);
      } else if (failure?.kind === "forbidden") {
        known.current.onAccess();
        toForm("unavailable", null);
      } else if (failure?.kind !== "signedOut") toForm("unavailable", fresh.current);
    }
  };

  /** « Préremplir mon offre »: the shop's words, as one message (ai §4.2). */
  const describe = async (words: string) => {
    const view = latest.current.view;
    if (view.kind !== "describe" || flying.current) return;
    const mine = next();
    if (!known.current.online) {
      describing({ kind: "lost", offline: true });
      return;
    }
    setGuide({ view: { kind: "describe", busy: true, line: null }, session: latest.current.session });
    const going = Symbol("words");
    flying.current = going;
    try {
      // The session opened with the composer, the opening still under way, or a new one when the
      // last was lost or gone (SESSION_EXPIRED, then offline).
      const opened = await usable();
      if (stale(mine) || !opened) return;
      if ("note" in opened) unopened(opened.note);
      else await deliver(opened.session, words, mine, 0);
    } finally {
      if (flying.current === going) flying.current = null;
    }
  };

  /** The form's values as the offer will carry them, told to the session once each, in the
   * background: a value the same as the one proposed confirms it, another replaces it (ai §4.2).
   * Nothing on the form waits on it, and its refusal changes nothing. */
  const tell = async (body: OfferGuidanceAnswerBody) => {
    const session = fresh.current;
    const said = JSON.stringify(body);
    if (!session || ENDED.includes(session.status) || told.current === said) return;
    told.current = said;
    const key = telling.key(`${session.id}\n${said}`);
    try {
      const answer = await answerOfferGuide(send, at, session.id, key, session.version, body);
      telling.settle();
      if (answer.kind === "session") current(answer.session);
    } catch (error) {
      telling.settle(error);
      told.current = null;
    }
  };

  /** « Décrire mon offre avec mes mots »: Décrire drawn at once (the form a tap away, T69), its session
   * opening meanwhile; one held from before is discarded. */
  const begin = () => {
    if (latest.current.view.kind !== "form") return;
    next();
    flying.current = null;
    const held = fresh.current;
    fresh.current = null;
    told.current = null;
    discard(held);
    setGuide({ view: { kind: "describe", busy: false, line: null }, session: null });
    void start().then((opened) => {
      // An opening that can't serve: the form with Guidage indisponible's line, unless the shop's
      // words wait on it (they say so themselves) or the shop left Décrire. Offline: Décrire stays.
      if (!opened || !("note" in opened) || opened.note === null || flying.current) return;
      if (latest.current.view.kind === "describe") toForm(opened.note, null);
    });
  };

  // The session is discarded as the composer closes (T20).
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      epoch.current += 1;
      opening.current = null;
      turn.current += 1;
      const held = fresh.current;
      fresh.current = null;
      discard(held);
    };
    // Once per composer: everything it reads goes through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    guide,
    begin,
    describe: (words: string) => {
      const trimmed = words.trim();
      if (trimmed !== "") void describe(trimmed);
    },
    /** « Remplir le formulaire »: the form as built; the session discarded, an answer on its way
     * dropped. */
    manual: () => {
      next();
      flying.current = null;
      epoch.current += 1;
      opening.current = null;
      const held = fresh.current;
      fresh.current = null;
      discard(held);
      toForm(null, null);
    },
    /** « Revenir au formulaire » from M06 / Explication: the values the session holds. */
    back: () => {
      next();
      toForm(null, latest.current.session);
    },
    tell: (body: OfferGuidanceAnswerBody) => void tell(body),
  };
}
