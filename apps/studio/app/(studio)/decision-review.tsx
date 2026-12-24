"use client";
// A decision shown before it's sent (studio §4.4, "Decision review"; §14.1), in the place of its
// form: what it does, to what, what others will read, the reason, then one button that names it, and
// the way back to its words. It stands inside the decision's own form, which holds what was typed;
// the button pressed says which (src/decision.ts), so it works before the page's scripts run too.
import { useEffect, useState } from "react";

import { t } from "../../src/strings.ts";
import { Facts, type Fact } from "./facts.tsx";
import { Doing } from "../interrupted.tsx";

const DOUBLE_CLICK_MS = 500;

export function DecisionReview({
  facts,
  note,
  confirm,
  disabled,
  sending,
  asked,
}: {
  readonly facts: readonly (Fact | null)[];
  /** What else the decision settles, when it settles more than what the page shows. */
  readonly note?: string;
  /** "Confirmer et masquer le message": the button's words, which name what it does. */
  readonly confirm: string;
  /** A step is on its way. */
  readonly disabled: boolean;
  /** This decision is. */
  readonly sending: boolean;
  /** The page's own scripts just put the check where the form was, under the pointer. */
  readonly asked: boolean;
}) {
  // The second click of the press that asked for the check never confirms it.
  const [ready, setReady] = useState(!asked);
  useEffect(() => {
    const timer = setTimeout(() => {
      setReady(true);
    }, DOUBLE_CLICK_MS);
    return () => {
      clearTimeout(timer);
    };
  }, []);
  return (
    <>
      <h3 id="check-title" tabIndex={-1}>
        {t("review.title")}
      </h3>
      <Facts stacked facts={facts} />
      {note === undefined ? null : <p className="secondary">{note}</p>}
      <button
        type="submit"
        name="step"
        value="confirm"
        className="primary"
        disabled={disabled}
        aria-disabled={ready ? undefined : true}
        onClick={(event) => {
          if (!ready) event.preventDefault();
        }}
      >
        <Doing pending={sending} busy={t("review.sending")}>
          {confirm}
        </Doing>
      </button>
      <button type="submit" name="step" value="edit" className="secondary-button" disabled={disabled}>
        {t("review.edit")}
      </button>
    </>
  );
}
