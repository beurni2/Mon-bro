"use client";
// The forms a record offers, one open at a time (studio §12 FS-04; §14.1; §15), as the page keeps
// them over its server action's answers: what's typed in each stays until its step is done, whichever
// is open; a decision's check, and its words again, are the page's own, with no request; only the
// button that confirms sends. A check stands for the record as it was read: once a step reads it at
// another version, it's checked again. Before the page's scripts run the same forms post to the server
// action, which answers each of these steps itself.
import { useEffect, useRef, useState, type SyntheticEvent } from "react";

import { decisionStepOf } from "../../src/decision.ts";
import { useStep } from "../use-step.ts";
import { sendWith } from "./send-with.ts";
import { focusLost } from "./use-live-search.ts";

/** What a form's last step left. */
export interface FormLeft<V extends string, D> {
  readonly view: V;
  /** The form as it was sent. */
  readonly draft: D;
  /** The decision to check before it's sent, or its words taken up again: nothing was sent. */
  readonly stage?: "review" | "edit";
  /** What it lacks. */
  readonly missing?: readonly string[];
  readonly problem?: { readonly kind: string };
}

/** The version a check stands for after a form's step: shown for it, the page's own; sent and not
 * settled, the one it was checked at, so that sending it again is the same words (T54); any other
 * ending, none. */
function checkedAt(left: FormLeft<string, unknown>, version: number, before: number | null): number | null {
  if (left.missing !== undefined) return null;
  if (left.stage === "review") return version;
  const kind = left.problem?.kind;
  return kind === "unreachable" || kind === "refused" ? (before ?? version) : null;
}

export function useRecordForms<V extends string, D, F extends FormLeft<V, D>, O extends { readonly view: string }>({
  step,
  initial,
  version,
  blank,
  review,
  carried = (_, now) => now,
  corrected = (_, typed) => typed,
  focusOn,
}: {
  readonly step: (previous: unknown, form: FormData) => Promise<F | O>;
  readonly initial: F | O;
  /** The record's, as the page shows it. */
  readonly version: number;
  readonly blank: (view: V) => D;
  /** The state a form is left in by its check, or by its words taken up again, over the last answer. */
  readonly review: (from: F | O, view: V, draft: D, step: "review" | "edit") => F;
  /** What a form keeps of its last step once another step answers it: the results of its search. */
  readonly carried?: (before: F | undefined, now: F) => F;
  /** What a step takes back from what's typed in a form, whichever form it was: a choice no longer
   * offered, a box to tick again. */
  readonly corrected?: (view: V, typed: D, left: F) => D;
  /** What takes the focus once a step is done: the first of these ids on the page. */
  readonly focusOn: (state: F | O) => readonly string[];
}) {
  const isForm = (state: F | O): state is F => "draft" in state;
  const [answered, act, pending] = useStep<F | O>(step, initial);
  // A decision's check, or its words again, shown by the page over the last answer it stands on.
  const [own, setOwn] = useState<{ readonly over: F | O; readonly state: F } | null>(null);
  const here = own !== null && own.over === answered;
  const state: F | O = here ? own.state : answered;
  const first = isForm(state) ? state : null;
  const [typed, setTyped] = useState<Partial<Record<V, D>>>(() =>
    first === null ? {} : ({ [first.view]: first.draft } as Partial<Record<V, D>>),
  );
  const [left, setLeft] = useState<Partial<Record<V, F>>>(() =>
    first === null ? {} : ({ [first.view]: first } as Partial<Record<V, F>>),
  );
  const [open, setOpen] = useState<V | null>(first?.view ?? null);
  const [check, setCheck] = useState<number | null>(() => (first === null ? null : checkedAt(first, version, null)));
  // The last step was a search, which leaves by itself: what's opened or typed meanwhile stays.
  const [searched, setSearched] = useState(false);
  const draftOf = (view: V): D => typed[view] ?? blank(view);

  // Adjusting state during render, React's own pattern, so the page never shows a stale field.
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    if (isForm(state)) {
      const now = carried(left[state.view], state);
      if (!searched) setOpen(now.view);
      setCheck(checkedAt(now, version, check));
      setLeft({ ...left, [now.view]: now });
      const views = new Set([...(Object.keys(typed) as V[]), now.view]);
      setTyped(
        Object.fromEntries([...views].map((view) => [view, corrected(view, draftOf(view), now)])) as Partial<
          Record<V, D>
        >,
      );
    } else {
      // The step ended the forms: recorded, or refused. A second press never sends their words again.
      setOpen(null);
      setCheck(null);
      setLeft({});
      setTyped({});
    }
  }

  const shown = useRef<F | O | null>(null);
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before === null || before === state || (searched && !focusLost())) return;
    for (const id of focusOn(state)) {
      const target = document.getElementById(id);
      if (target === null) continue;
      target.focus();
      return;
    }
  }, [state, focusOn, searched]);

  // The button pressed says "Envoi…" while its step runs; the others keep their names, disabled.
  const [pressed, setPressed] = useState<V | null>(null);
  return {
    state,
    act,
    pending,
    /** The page itself just showed the check, under the pointer (./decision-review.tsx). */
    here,
    open,
    toggle: (view: V, now: boolean) => {
      setOpen((current) => (now ? view : current === view ? null : current));
    },
    draftOf,
    change: (view: V, draft: D) => {
      setTyped((current) => ({ ...current, [view]: draft }));
    },
    /** What the form's own last step left, whichever step came since. */
    leftOf: (view: V): F | undefined => left[view],
    checking: (view: V) => check === version && isForm(state) && state.view === view,
    /** A step is on its way, or a check stands, which a search's answer would close. */
    busy: pending || (here && check === version),
    sending: (view: V) => pending && pressed === view,
    submit: (view: V) => (event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => {
      const asked = new FormData(event.currentTarget, event.nativeEvent.submitter).get("step");
      const wanted = decisionStepOf(asked);
      if (asked !== "search" && wanted !== "confirm") {
        event.preventDefault();
        setSearched(false);
        setOwn({ over: answered, state: review(answered, view, draftOf(view), wanted) });
        return;
      }
      setPressed(view);
      setSearched(asked === "search");
      sendWith(act)(event);
    },
  };
}
