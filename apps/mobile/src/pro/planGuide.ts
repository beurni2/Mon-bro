// A plan's terms said in the shop's own words (Stage 6, slice 12; M13; ai §4.2, §10.1, §13.1; T20, T54, T67 to T69;
// docs/plans/stage-6-app-guided-terms.md): a session for the branch, opened when the shop asks for it (ADR-067); its
// words sent as one message under one key across its retries (T54); what the server heard given to the page once, and
// only if the shop still waits for it (T67); the page as it was whenever the guidance can't serve (T69). The session lives
// in this hook's memory alone (T13, T14, T68), serves again if the shop has more to say, and is discarded once when M13
// closes, its plan published or its page left, and as soon as another branch is chosen, though the page stays open under
// its tab until it's looked at (T20): nothing more is sent to the first, and what it answers is dropped.
import { useEffect, useRef, useState } from "react";

import { newCommand, useCommand } from "../api/commands.ts";
import { createPlanGuide, discardPlanGuide, readPlanGuide, sendPlanGuideMessage } from "../api/planGuidance.ts";
import { FailureError } from "../api/query.ts";
import type { Send } from "../api/session.ts";
import type { CampaignGuidanceBody } from "../api/shapes.ts";
import type { DescribeLine } from "./offerGuide.ts";

type Session = CampaignGuidanceBody;

/** The page's line: the guidance can't serve, or the words said nothing of a plan. */
export type PlanGuideNote = "unavailable" | "nothing" | null;
export type PlanGuideView =
  | { kind: "form"; note: PlanGuideNote }
  /** The shop's words; `busy` while they are on their way. */
  | { kind: "describe"; busy: boolean; line: DescribeLine | null };

/** What the words came to. `signedOut`: the session's end draws its own page. */
type Outcome = { kind: "session"; session: Session } | DescribeLine | { kind: "unavailable" } | { kind: "signedOut" };

const ENDED = ["completed", "discarded", "expired", "failed"];
/** A session's states while one of its messages is processed (a try whose answer was lost). */
const BUSY = ["understanding", "retrieving_matches"];
/** One still processed is read again every 2 seconds, 5 times at most. */
const REREAD_MS = 2000;
const MOST_REREADS = 5;

const FORM: PlanGuideView = { kind: "form", note: null };
const UNAVAILABLE: Outcome = { kind: "unavailable" };
const LOST: Outcome = { kind: "lost", offline: false };

const pause = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
const serves = (session: Session) => !ENDED.includes(session.status) && session.messages_left > 0;
const failureOf = (error: unknown) => (error instanceof FailureError ? error.failure : null);

export function usePlanGuide({
  send,
  branchId,
  inFront,
  onHeard,
  onAccess,
}: {
  send: Send;
  branchId: string;
  /** Whether the shop is looking at the page: an answer that finds it elsewhere is dropped, its words kept (T67). */
  inFront: () => boolean;
  /** What the server heard, with the words it heard it in, for the page to write; false when there was nothing to write
   * or to say. */
  onHeard: (session: Session, words: string) => boolean;
  /** Espace Pro's access read again: FORBIDDEN, or a branch that isn't there. */
  onAccess: () => void;
}) {
  const [shown, setShown] = useState<{ branchId: string; view: PlanGuideView }>({ branchId, view: FORM });
  const view = shown.branchId === branchId ? shown.view : FORM;
  const setView = (next: PlanGuideView) => {
    setShown({ branchId, view: next });
  };
  const message = useCommand();
  const known = useRef({ inFront, onHeard, onAccess });
  useEffect(() => {
    known.current = { inFront, onHeard, onAccess };
  });
  // One life for each branch the page is for: what was opened in another is discarded, never adopted.
  const life = useRef(0);
  // Each thing the shop does here is a turn: an answer to an earlier one is dropped (T67).
  const turn = useRef(0);
  const flying = useRef(false);
  // The newest session the server answered, and the opening under way, which the words wait on.
  const held = useRef<Session | null>(null);
  const opening = useRef<Promise<Outcome> | null>(null);

  const next = () => {
    turn.current += 1;
    flying.current = false;
    return turn.current;
  };
  const stale = (mine: number) => mine !== turn.current;

  const discard = (session: Session | null) => {
    if (session && !ENDED.includes(session.status))
      void discardPlanGuide(send, session, newCommand().key).catch(() => undefined);
  };

  /** A refusal of the opening or of the words, once nothing more can be tried. */
  function refusedAs(error: unknown): Outcome {
    const failure = failureOf(error);
    if (failure?.kind === "offline") return { kind: "lost", offline: true };
    if (failure?.kind === "rateLimited") return { kind: "limited", wait: failure.waitSeconds };
    if (failure?.kind === "signedOut") return { kind: "signedOut" };
    if (failure?.kind === "forbidden" || failure?.kind === "missing") known.current.onAccess();
    return UNAVAILABLE;
  }

  async function create(): Promise<Outcome> {
    const mine = life.current;
    try {
      const session = await createPlanGuide(send, branchId, newCommand().key);
      if (!session || ENDED.includes(session.status)) return UNAVAILABLE;
      // M13 closed meanwhile, or another branch was chosen: nobody else will discard it.
      if (mine === life.current) held.current = session;
      else discard(session);
      return { kind: "session", session };
    } catch (error) {
      return mine === life.current ? refusedAs(error) : UNAVAILABLE;
    }
  }

  /** The session the words go to: the one held while it serves, else the opening under way, else a new one. */
  function open(): Promise<Outcome> {
    const session = held.current;
    if (session && serves(session)) return Promise.resolve({ kind: "session", session });
    if (opening.current) return opening.current;
    // One with no message left.
    discard(session);
    held.current = null;
    const going = create().finally(() => {
      if (opening.current === going) opening.current = null;
    });
    opening.current = going;
    return going;
  }

  /** The session read again until none of its messages is processed, a few times at most. */
  async function settled(session: Session, mine: number): Promise<Session | null> {
    for (let tries = 0; ; tries += 1) {
      const read = await readPlanGuide(send, session).catch(() => null);
      if (!read || stale(mine)) return null;
      if (!BUSY.includes(read.status)) {
        held.current = read;
        return read;
      }
      if (tries >= MOST_REREADS) return null;
      await pause(REREAD_MS);
      if (stale(mine)) return null;
    }
  }

  /** The words as one message, under one key for these words to this session until it's answered (T54). After a conflict,
   * the session is read again and the same key sent once more; an ended one gives way to a new one, once. */
  async function tell(words: string, mine: number): Promise<Outcome> {
    let reread = false;
    let renewed = false;
    let opened = await open();
    while (opened.kind === "session" && !stale(mine)) {
      const { session } = opened;
      try {
        const answer = await sendPlanGuideMessage(send, session, message.key(`${session.id}\n${words}`), words);
        if (stale(mine)) return LOST;
        if (!answer || answer.status === "failed") {
          message.settle();
          return UNAVAILABLE;
        }
        held.current = answer;
        return BUSY.includes(answer.status) ? LOST : { kind: "session", session: answer };
      } catch (error) {
        const failure = failureOf(error);
        if (!reread && (failure?.kind === "stateConflict" || failure?.kind === "versionConflict")) {
          reread = true;
          const read = await settled(session, mine);
          if (!read) return LOST;
          if (serves(read)) {
            opened = { kind: "session", session: read };
            continue;
          }
        }
        if (stale(mine)) return LOST;
        message.settle(error);
        if (failure?.kind === "unavailable" || failure?.kind === "versionConflict") return LOST;
        const over = failure?.kind === "stateConflict" || failure?.kind === "missing";
        if (renewed || !(over || (failure?.kind === "rule" && failure.code === "SESSION_EXPIRED")))
          return refusedAs(error);
        renewed = true;
        // Still there, but it takes no more words.
        if (failure.kind === "stateConflict") discard(session);
        held.current = null;
        opened = await open();
      }
    }
    return opened;
  }

  /** « Remplir le plan ». */
  async function describe(words: string) {
    if (flying.current || words === "") return;
    const mine = next();
    flying.current = true;
    setView({ kind: "describe", busy: true, line: null });
    const outcome = await tell(words, mine);
    if (stale(mine)) return;
    flying.current = false;
    if (outcome.kind === "session") {
      if (known.current.inFront()) {
        message.settle();
        setView({ kind: "form", note: known.current.onHeard(outcome.session, words) ? null : "nothing" });
      } else {
        // The same words sent again get this same answer: their key stays.
        setView({ kind: "describe", busy: false, line: null });
      }
    } else if (outcome.kind === "unavailable") setView({ kind: "form", note: "unavailable" });
    else setView({ kind: "describe", busy: false, line: outcome.kind === "signedOut" ? null : outcome });
  }

  // The session is discarded as M13 closes, or is another branch's page (T20).
  useEffect(
    () => () => {
      next();
      life.current += 1;
      opening.current = null;
      discard(held.current);
      held.current = null;
      // Nothing is under way in the branch that's left: its page is the form again if the shop comes back to it.
      setView(FORM);
    },
    // Once for each branch: it reads everything through refs, and `send` is the app's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [branchId],
  );

  return {
    view,
    /** « Dire mes conditions avec mes mots »: drawn at once, its session opening meanwhile. */
    begin: () => {
      const mine = next();
      setView({ kind: "describe", busy: false, line: null });
      void open().then((opened) => {
        // Said before the shop writes for nothing, unless its words wait for the answer: they say it themselves.
        if (opened.kind === "unavailable" && !stale(mine)) setView({ kind: "form", note: "unavailable" });
      });
    },
    describe: (words: string) => void describe(words.trim()),
    /** « Remplir moi-même », or Back: the page as it was. An answer on its way is dropped. */
    close: () => {
      next();
      setView(FORM);
    },
  };
}
