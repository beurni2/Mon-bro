"use client";
// What's to be done about a difference with the partner (S12; spec §16, §17, §19; ux §20; studio §9; F13; T34, T41, T54),
// beside what's known of it: how the two sides differ, or how it was settled; then « Vérifier le statut », while the
// partner may still explain it; the way to correct our accounts or to give its money back, each on a page of its own;
// and « Suivi », who follows it and when they look again. How the last press ended
// stands over them and takes the focus. Once the difference is gone, or the role, nothing of it stays on the page (T6,
// T7). The forms post to the server action before the page's scripts run too, and what was typed in one stays until
// that one's press is done.
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from "react";

import { NOTHING_TYPED, type Following, type LookChoice, type Typed } from "../../../../../src/follow.ts";
import { t, type StringKey } from "../../../../../src/strings.ts";
import { useStep } from "../../../../use-step.ts";
import { Refused } from "../../../refused.tsx";
import { sendWith } from "../../../send-with.ts";
import { StatusPanel } from "../../../status.tsx";
import { AskedPanel, AskForm } from "../../ask.tsx";
import { Follow } from "../../follow.tsx";
import { differenceStep } from "./actions.ts";
import type { Action, DifferenceState } from "./steps.ts";

/** The difference as the forms need it. */
export interface Asked {
  readonly id: string;
  readonly version: number;
  /** The API's time when the page read it: the dates of « Suivi » count from it (T1). */
  readonly readAt: string;
  readonly canCheck: boolean;
  readonly settled: boolean;
  readonly following: Following | null;
  /** « À revoir », written in full. */
  readonly nextLook: string | null;
  readonly looks: readonly LookChoice[];
}

type Last = NonNullable<DifferenceState["last"]>;

const OPERATIONS = { check: "reconcileStudioDifference", follow: "followStudioDifference" } as const;

/** Whether a press is done, so that its form starts empty; the partner not asked, its reason serves again. */
const isDone = ({ ending }: Last): boolean =>
  ending.kind === "followed" ||
  (ending.kind === "asked" && ending.reply !== "unreachable" && ending.reply !== "asked_recently");

/** What a form starts from: what was typed when its last press wasn't done. */
const keptBy = (last: Last | undefined, action: Action): Typed =>
  last === undefined || last.action !== action || isDone(last) ? NOTHING_TYPED : last.typed;

/** Where the focus goes once a press ended. */
const targetOf = ({ action, ending }: Last): string =>
  ending.kind === "missing" ? `field-${action}-${ending.fields[0] ?? "reason"}` : "result-title";

export function DifferenceRecord({
  head,
  goneHead,
  record,
  history,
  difference,
  correcting,
  children,
}: {
  readonly head: ReactNode;
  readonly goneHead: ReactNode;
  readonly record: ReactNode;
  readonly history: ReactNode;
  readonly difference: Asked;
  /** What may be done about our accounts, each on a page of its own. */
  readonly correcting: ReactNode;
  /** How the two sides differ, or how it was settled. */
  readonly children: ReactNode;
}) {
  const [state, act, pending] = useStep(differenceStep, {});
  const [sent, setSent] = useState<Action | null>(null);
  const { last } = state;
  const shown = useRef<DifferenceState | null>(null);
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before !== null && state.last !== undefined) document.getElementById(targetOf(state.last))?.focus();
  }, [state]);

  // How many presses of each form are done: each one starts it anew (adjusted during render, React's own pattern).
  const [{ seen, done }, setDone] = useState({ seen: state, done: { check: 0, follow: 0 } });
  if (seen !== state) {
    const more = last !== undefined && isDone(last) ? { [last.action]: done[last.action] + 1 } : {};
    setDone({ seen: state, done: { ...done, ...more } });
  }

  const doubt = state.followDoubt === true;
  if (last?.ending.kind === "forbidden") {
    return (
      <>
        {goneHead}
        <Refused
          operation={OPERATIONS[last.action]}
          scope="action"
          roles={last.ending.roles}
          reference={last.ending.reference}
          titleId="result-title"
          earlier={doubt}
        />
      </>
    );
  }
  if (last?.ending.kind === "gone") {
    return (
      <>
        {goneHead}
        <StatusPanel tone="neutral" title={t("differences.page.notFoundTitle")} role="alert" titleId="result-title">
          <p>{t("differences.page.notFound")}</p>
          {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
        </StatusPanel>
      </>
    );
  }

  const send = sendWith(act);
  const form = (action: Action) => ({
    action: act,
    onSubmit: (event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => {
      setSent(action);
      send(event);
    },
    pending,
    sending: pending && sent === action,
    hidden: (
      <>
        <input type="hidden" name="action" value={action} />
        <input type="hidden" name="difference" value={difference.id} />
        <input type="hidden" name="version" value={difference.version} />
        <input type="hidden" name="read-at" value={difference.readAt} />
      </>
    ),
  });
  const { canCheck, settled, following, nextLook, looks } = difference;
  return (
    <>
      {head}
      <div className="record">
        {/* What to do comes first, also where it stands under the head (below 1024 points). */}
        <div className="record-actions stack">
          {children}
          {last === undefined ? null : <EndingPanel last={last} doubt={doubt} />}
          {canCheck ? (
            <AskForm
              key={`check-${String(done.check)}`}
              {...form("check")}
              about={t("differences.check.about")}
              kept={keptBy(last, "check").reason}
              lacking={last?.action === "check" && last.ending.kind === "missing"}
            />
          ) : null}
          {correcting}
          {settled ? null : (
            <Follow
              key={`follow-${String(done.follow)}`}
              {...form("follow")}
              ending={last?.action === "follow" ? last.ending : undefined}
              kept={keptBy(last, "follow")}
              following={following}
              nextLook={nextLook}
              looks={looks}
              start={t("differences.follow.start")}
              group="difference-action"
            />
          )}
        </div>
        <div className="record-main">{record}</div>
        <div className="record-history">{history}</div>
      </div>
    </>
  );
}

/** How the last press ended; nothing for one that lacked a field, said beside it. Then a follow-up still in doubt. */
function EndingPanel({ last: { action, ending }, doubt }: { readonly last: Last; readonly doubt: boolean }) {
  // The panel of a follow-up without an answer says so itself.
  const earlier =
    doubt && !(ending.kind === "noAnswer" && action === "follow") ? (
      <p className="strong">{t("refunds.follow.earlier")}</p>
    ) : null;
  const said = (tone: "neutral" | "confirmed" | "critical", title: StringKey, ...lines: readonly ReactNode[]) => (
    <StatusPanel tone={tone} title={t(title)} role={tone === "confirmed" ? "status" : "alert"} titleId="result-title">
      {lines.map((line, index) => (typeof line === "string" ? <p key={index}>{line}</p> : line))}
      {earlier}
    </StatusPanel>
  );
  switch (ending.kind) {
    case "missing":
      return earlier;
    case "asked":
      return (
        <AskedPanel
          reply={ending.reply}
          said={null}
          confirmed={ending.settled}
          nothingToAsk={t("differences.check.nothingToAskBody")}
          sentAgain={null}
          goesOn
        >
          {ending.reply === "answered" ? (
            <p>{t(ending.settled ? "differences.check.explained" : "differences.check.notExplained")}</p>
          ) : null}
          {ending.reply === "answered" && !ending.settled && ending.missing ? (
            <p>{t("differences.check.nextStatement")}</p>
          ) : null}
          {earlier}
        </AskedPanel>
      );
    case "followed":
      return said("confirmed", "refunds.follow.doneTitle");
    case "noAnswer":
      return action === "check"
        ? said("critical", "payments.check.failedTitle", t("differences.check.failed"), t("common.help"))
        : said("neutral", "refunds.follow.unknownTitle", t("refunds.follow.unknown"));
    case "changed":
      return said(
        "neutral",
        "differences.changedTitle",
        t(ending.mine === true ? "refunds.follow.maybeYours" : "refunds.changed"),
      );
    case "state":
      return said("neutral", "refunds.follow.notTitle", t("differences.follow.state"));
    case "past":
      return said("neutral", "refunds.follow.notTitle", t("refunds.follow.past"));
    case "refused":
      return said(
        "critical",
        "review.notTakenTitle",
        doubt ? null : t("common.unchangedRefused"),
        t("common.reference", { reference: ending.reference }),
        t("common.help"),
      );
    case "gone":
    case "forbidden":
      return null;
  }
}
