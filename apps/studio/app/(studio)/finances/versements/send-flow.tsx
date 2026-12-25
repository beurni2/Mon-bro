"use client";
// The last look before payouts leave (S11 / Approbation; spec §17; ux §20; studio §4.4, §14.1; FQ124; T1, T34, T41,
// T54): who gets how much, on which account, then the one button that sends them.
// - The sums hold ten minutes, counted from the API's own times (T1). Once they're over, or when the server says that
//   something moved, nothing leaves: they're read again, and the operator looks again.
// - Sent, the page says so and no more: that they arrived is the partner's to say (T34).
// - A sending with no answer keeps its check: sent again, it's the very same one, which leaves once (T54).
// How the last press ended stands over the check and takes the focus (T51). The form posts to the server action before
// the page's scripts run too (T13).
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from "react";

import { duration } from "../../../../src/format.ts";
import { t } from "../../../../src/strings.ts";
import { Doing } from "../../../interrupted.tsx";
import { useStep } from "../../../use-step.ts";
import { PageHead } from "../../head.tsx";
import { Leave } from "../../leave.tsx";
import { PressKey } from "../../press-key.tsx";
import { Refused } from "../../refused.tsx";
import { useSecondsLeft } from "../../seconds-left.ts";
import { sendWith } from "../../send-with.ts";
import { StatusPanel } from "../../status.tsx";
import { Simulation } from "../simulation.tsx";
import { sendStep } from "./send-actions.ts";
import type { Ending, SendState } from "./send-steps.ts";

/** What the API's preview opens. */
export interface Asked {
  readonly id: string;
  /** How many payouts would leave: at least one. */
  readonly payouts: number;
  /** What the preview had left when the API answered. */
  readonly seconds: number;
}

/** Why nothing can be sent. */
export type Closed =
  /** The sums couldn't be read. An earlier sending may have left all the same, one this page no longer knows of. */
  | { readonly kind: "unread"; readonly reference: string | null }
  /** Nothing to send: for all of them, with the way to those that left, as a colleague may have sent them. */
  | { readonly kind: "nothing"; readonly sentHref: string | null };

type Submit = (event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => void;

export function SendFlow({
  back,
  title,
  head,
  asked,
  closed,
  leaving,
  leftOut,
}: {
  /** The page the sending was opened from. */
  readonly back: { readonly href: string; readonly words: string };
  readonly title: string;
  /** The title with what the sums read now say; once sent, or refused, the page keeps the title alone. */
  readonly head: ReactNode;
  /** The payouts that would leave, or why none does. */
  readonly asked: Asked | null;
  readonly closed: Closed | null;
  /** Who gets how much. */
  readonly leaving: ReactNode;
  /** Those asked for that can't leave now, with why; null when there's none. */
  readonly leftOut: ReactNode;
}) {
  const [state, act, pending] = useStep(sendStep, {});
  // Which button sent the step that runs.
  const [sent, setSent] = useState<"confirm" | "renew" | null>(null);
  const shown = useRef<SendState | null>(null);
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before === null || state.last === undefined) return;
    ["result-title", "unread-title", "nothing-title", "check-title"]
      .map((id) => document.getElementById(id))
      .find((place) => place !== null)
      ?.focus();
  }, [state]);

  const { last } = state;
  const doubt = state.unanswered !== undefined;
  if (last?.kind === "forbidden") {
    return (
      <>
        <PageHead title={title} />
        <Refused
          operation="sendStudioPayouts"
          scope="action"
          roles={last.roles}
          reference={last.reference}
          titleId="result-title"
          earlier={doubt}
        />
      </>
    );
  }
  const toBack = (
    <Link className="secondary-button" href={back.href} prefetch={false}>
      {back.words}
    </Link>
  );
  if (last?.kind === "done") {
    return (
      <>
        <PageHead title={title}>
          <Simulation on={last.simulated} />
        </PageHead>
        <StatusPanel
          tone="confirmed"
          title={last.payouts === 1 ? t("payouts.send.doneOne") : t("payouts.send.done", { n: String(last.payouts) })}
          role="status"
          titleId="result-title"
        >
          <p>{t("payouts.send.doneBody")}</p>
        </StatusPanel>
        {toBack}
      </>
    );
  }
  const send = sendWith(act);
  const submit: Submit = (event) => {
    const step = new FormData(event.currentTarget, event.nativeEvent.submitter).get("step");
    setSent(step === "confirm" ? "confirm" : "renew");
    send(event);
  };
  const renew = (
    <form action={act} onSubmit={submit} className="actions-row">
      <button type="submit" name="step" value="renew" className="primary" disabled={pending}>
        <Doing pending={pending && sent === "renew"} busy={t("cases.decide.renewing")}>
          {t("cases.decide.renew")}
        </Doing>
      </button>
      <Leave href={back.href} pending={pending} words={doubt ? back.words : null} />
    </form>
  );
  return (
    <>
      {head}
      {last === undefined ? null : <EndingPanel ending={last} doubt={doubt} open={asked !== null} />}
      {asked !== null ? (
        <Check
          // Another preview starts its own time (T1).
          key={asked.id}
          asked={asked}
          leaving={leaving}
          leftOut={leftOut}
          doubt={doubt}
          pending={pending}
          confirming={pending && sent === "confirm"}
          renew={renew}
          back={back}
          form={{ action: act, onSubmit: submit }}
        />
      ) : closed?.kind === "nothing" ? (
        <>
          <StatusPanel tone="neutral" title={t("payouts.send.nothingTitle")} role="status" titleId="nothing-title">
            <p>{t("payouts.send.nothing")}</p>
            {closed.sentHref === null ? null : (
              <Link className="link-button" href={closed.sentHref} prefetch={false}>
                {t("payouts.send.sent")}
              </Link>
            )}
          </StatusPanel>
          {leftOut}
          {toBack}
        </>
      ) : (
        <>
          <StatusPanel tone="critical" title={t("payouts.send.unavailableTitle")} role="alert" titleId="unread-title">
            {closed?.reference == null ? (
              <p>{t("common.noAnswer")}</p>
            ) : (
              <>
                <p>{t("common.notTaken")}</p>
                <p className="secondary">{t("common.reference", { reference: closed.reference })}</p>
              </>
            )}
            <p className="secondary">{t("common.help")}</p>
          </StatusPanel>
          {renew}
        </>
      )}
    </>
  );
}

/** How the last press ended; for sums asked again, only that an earlier sending is still in doubt. */
function EndingPanel({
  ending,
  doubt,
  open,
}: {
  readonly ending: Ending;
  readonly doubt: boolean;
  /** Whether something can be sent, once read again. */
  readonly open: boolean;
}) {
  const earlier = doubt ? <p className="strong">{t("payouts.send.earlier")}</p> : null;
  switch (ending.kind) {
    case "noAnswer":
      return (
        <StatusPanel tone="neutral" title={t("payouts.send.unknownTitle")} role="alert" titleId="result-title">
          <p>{t("payouts.send.unknown")}</p>
        </StatusPanel>
      );
    case "moved":
      return (
        <StatusPanel tone="neutral" title={t("payouts.send.movedTitle")} role="alert" titleId="result-title">
          {earlier}
          {open ? <p>{t("payouts.send.moved")}</p> : null}
        </StatusPanel>
      );
    case "refused":
      return (
        <StatusPanel
          tone="critical"
          title={t(doubt ? "review.notTakenTitle" : "payouts.send.movedTitle")}
          role="alert"
          titleId="result-title"
        >
          {earlier}
          <p className="secondary">{t("common.reference", { reference: ending.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </StatusPanel>
      );
    default:
      return earlier;
  }
}

function Check({
  asked,
  leaving,
  leftOut,
  doubt,
  pending,
  confirming,
  renew,
  back,
  form,
}: {
  readonly asked: Asked;
  readonly leaving: ReactNode;
  readonly leftOut: ReactNode;
  readonly doubt: boolean;
  readonly pending: boolean;
  /** The sending is on its way. */
  readonly confirming: boolean;
  /** The form that reads the sums again. */
  readonly renew: ReactNode;
  readonly back: { readonly href: string; readonly words: string };
  readonly form: { readonly action: (form: FormData) => void; readonly onSubmit: Submit };
}) {
  const left = useSecondsLeft(asked.seconds);
  // Out of time, unless the sending is on its way or in doubt: only an answer to the same key can tell whether the
  // payouts left, so it stays, to be sent again as it was (T54).
  const over = left <= 0 && !confirming && !doubt;
  useEffect(() => {
    if (over) document.getElementById("stale-title")?.focus();
  }, [over]);
  if (over) {
    return (
      <>
        <StatusPanel tone="neutral" title={t("cases.decide.staleTitle")} role="alert" titleId="stale-title">
          <p>{t("payouts.send.stale")}</p>
        </StatusPanel>
        {renew}
      </>
    );
  }
  return (
    <>
      {leaving}
      {leftOut}
      <form {...form} className="stack">
        <PressKey />
        <input type="hidden" name="preview" value={asked.id} />
        <p className="strong">{t("payouts.send.final")}</p>
        <div className="actions-row">
          <button type="submit" name="step" value="confirm" className="primary" disabled={pending}>
            <Doing pending={confirming} busy={t("review.sending")}>
              {asked.payouts === 1
                ? t("payouts.send.confirmOne")
                : t("payouts.send.confirm", { n: String(asked.payouts) })}
            </Doing>
          </button>
          <Leave href={back.href} pending={pending} words={doubt ? back.words : null} />
        </div>
        {left <= 0 ? null : <p className="secondary">{t("cases.decide.validFor", { time: duration(left) })}</p>}
      </form>
    </>
  );
}
