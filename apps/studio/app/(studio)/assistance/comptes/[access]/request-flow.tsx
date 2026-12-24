"use client";
// S04 / Récupération ou suppression and Demande traitée (spec §32; studio §8.3), on the page's own steps
// (./steps.ts, through ./actions.ts). Each page shows the case's own (./recuperation, ./suppression):
// what stands on the left and what can be done on the right, each action on a line,
// closed until it's chosen, with its own reason:
// - a lost or recycled number: the recovery's state, the active sessions, the payments still protected;
//   "Révoquer les anciennes sessions" and "Enregistrer la récupération";
// - a deletion request: its state, what goes and what stays; "Enregistrer la demande", then "Finaliser
//   la suppression", unavailable until spec §32's deletion (Stage 8), with why.
// Each action shows only while the API's `allowed_actions` allow it. A reason is the page's own state,
// kept when a send is refused (`sendWith`), and given back when the page was answered before its
// scripts ran. How the last action ended stands over the actions, and focus moves there. Done, the page
// shows the API's answer: the sessions ended, the state before and after, who, when and why.
import Link from "next/link";
import { useEffect, useRef, useState, type RefObject, type SyntheticEvent } from "react";

import { formatDateTime } from "@monbro/domain/format";

import { cleanReason } from "../../../../../src/command.ts";
import { t } from "../../../../../src/strings.ts";
import { accountStateWords, type AccountState, type ActionKind, type DoneAction } from "../../../../../src/support.ts";
import { useStep } from "../../../../use-step.ts";
import { ActionRow } from "../../../action-row.tsx";
import { Facts } from "../../../facts.tsx";
import { PageHead } from "../../../head.tsx";
import { PressKey } from "../../../press-key.tsx";
import { ReasonField } from "../../../reason-field.tsx";
import { Refused } from "../../../refused.tsx";
import { sendWith } from "../../../send-with.ts";
import { StatusPanel } from "../../../status.tsx";
import { WithReferences } from "../../masked.tsx";
import { requestStep } from "./actions.ts";
import type { FormState, RequestProblem, RequestState } from "./steps.ts";
import { Doing } from "../../../../interrupted.tsx";

/** What the request pages show of the account opened: the fields they use, nothing more (T9). */
export interface RequestAccount {
  readonly accessId: string;
  readonly accountReference: string;
  readonly caseReference: string;
  readonly state: AccountState;
  readonly activeSessions: number;
  readonly allowed: readonly ActionKind[];
}

const KINDS: Readonly<Record<"recovery" | "deletion", readonly ActionKind[]>> = {
  recovery: ["revoke_sessions", "record_recovery"],
  deletion: ["record_deletion"],
};

const lastSent = (state: RequestState) => (state.view === "form" ? state.last : undefined);

export function RequestFlow({
  request,
  account,
  initial,
}: {
  readonly request: "recovery" | "deletion";
  readonly account: RequestAccount;
  readonly initial: FormState;
}) {
  const [state, act, pending] = useStep(requestStep, initial as RequestState);
  // Each action's own reason, and the one open: the one last sent, when it didn't go through.
  const [reasons, setReasons] = useState<Readonly<Partial<Record<ActionKind, string>>>>(() => {
    const last = lastSent(state);
    return last === undefined ? {} : { [last.kind]: last.reason };
  });
  const [open, setOpen] = useState<ActionKind | null>(() => lastSent(state)?.kind ?? null);
  const [pressed, setPressed] = useState<ActionKind | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const shown = useRef<RequestState | null>(null);
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before === null) return;
    // The button pressed was disabled while the step ran, so focus would be lost (T51).
    if (before.view !== state.view) titleRef.current?.focus();
    else if (state.view !== "form") return;
    else if (state.problem !== undefined) document.getElementById("result-title")?.focus();
    else if (state.missing === true && state.last !== undefined) {
      document.getElementById(`field-${state.last.kind}-reason`)?.focus();
    }
  }, [state]);
  const backToAccount = `/assistance/comptes/${encodeURIComponent(account.accessId)}`;

  if (state.view === "refused") {
    return (
      <>
        <PageHead title={t("refused.title")} titleRef={titleRef} />
        <Refused
          operation={request === "recovery" ? "revokeStudioAccountSessions" : "recordStudioAccountRequest"}
          scope="action"
          roles={state.roles}
          reference={state.reference}
          earlier={state.uncertain === true}
        >
          <Link className="secondary-button" href={backToAccount} prefetch={false}>
            {t("support.request.back")}
          </Link>
        </Refused>
      </>
    );
  }
  if (state.view === "done") return <Done action={state.action} account={account} titleRef={titleRef} />;
  const offered = KINDS[request].filter((kind) => account.allowed.includes(kind));
  const inDoubt = Object.keys(state.unanswered).length > 0;
  const send = (kind: ActionKind) => (event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => {
    setPressed(kind);
    sendWith(act)(event);
  };
  return (
    <>
      <PageHead
        title={t(request === "recovery" ? "support.request.recoveryTitle" : "support.request.deletionTitle")}
        titleRef={titleRef}
      >
        <p>
          <WithReferences
            text={t("support.request.sub", { reference: account.accountReference, case: account.caseReference })}
          />
        </p>
      </PageHead>
      <div className="record">
        <section className="record-main" aria-labelledby="state-title">
          {request === "recovery" ? (
            <div className="stack">
              <h2 id="state-title">{t("support.request.accountTitle")}</h2>
              <Facts
                facts={[
                  {
                    label: t("support.request.recovery"),
                    value:
                      account.state === "recovery_requested"
                        ? t("support.request.recoveryWaiting")
                        : t("support.request.recoveryNone"),
                  },
                  { label: t("support.request.sessions"), value: account.activeSessions, figure: true },
                  { label: t("support.request.payments"), value: t("support.account.paymentsValue") },
                ]}
              />
              <p>{t("support.request.recoveryText")}</p>
            </div>
          ) : (
            <div className="stack">
              <h2 id="state-title">{t("support.request.requestTitle")}</h2>
              <Facts
                facts={[
                  {
                    label: t("support.request.deletion"),
                    value:
                      account.state === "deletion_requested"
                        ? t("support.request.deletionRecorded")
                        : t("support.request.deletionNone"),
                  },
                  { label: t("support.request.remove"), value: t("support.request.removeValue"), long: true },
                  { label: t("support.request.keep"), value: t("support.request.keepValue"), long: true },
                ]}
              />
            </div>
          )}
        </section>
        <section className="record-actions" aria-labelledby="actions-title">
          <h2 id="actions-title">{t("review.actions")}</h2>
          {state.problem === undefined ? null : <ProblemPanel problem={state.problem} doubt={inDoubt} />}
          {state.problem === undefined && inDoubt ? (
            <p className="strong" role="status">
              {t("support.request.doubt")}
            </p>
          ) : null}
          {offered.length === 0 ? (
            <p>{t("support.request.nothing")}</p>
          ) : (
            <div className="action-rows">
              {offered.map((kind) => {
                const reason = reasons[kind] ?? "";
                return (
                  <ActionRow
                    key={kind}
                    group="account-action"
                    title={t(`support.request.${kind}.title`)}
                    open={open === kind}
                    onOpen={(now) => {
                      setOpen((current) => (now ? kind : current === kind ? null : current));
                    }}
                  >
                    <form
                      action={act}
                      onSubmit={send(kind)}
                      className="stack"
                      noValidate
                      aria-label={t(`support.request.${kind}.title`)}
                    >
                      <PressKey />
                      <input type="hidden" name="access" value={account.accessId} />
                      <input type="hidden" name="action" value={kind} />
                      <p>{t(`support.request.${kind}.help`)}</p>
                      <ReasonField
                        form={kind}
                        label={t("support.request.label")}
                        help={t("support.request.help")}
                        missing={t("support.request.missing")}
                        value={reason}
                        required
                        invalid={state.missing === true && state.last?.kind === kind && cleanReason(reason) === null}
                        onChange={(value) => {
                          setReasons((current) => ({ ...current, [kind]: value }));
                        }}
                      />
                      <button type="submit" className="primary" disabled={pending}>
                        <Doing pending={pending && pressed === kind} busy={t("support.request.sending")}>
                          {t(`support.request.${kind}.submit`)}
                        </Doing>
                      </button>
                    </form>
                  </ActionRow>
                );
              })}
            </div>
          )}
          {request === "recovery" ? null : (
            <div className="stack">
              {/* Unavailable, yet focusable, so its reason is heard (aria-describedby). */}
              <button type="button" className="secondary-button" aria-disabled="true" aria-describedby="finalize-why">
                {t("support.request.finalize")}
              </button>
              <p id="finalize-why" className="secondary">
                {t("support.request.finalizeWhy")}
              </p>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

/** `doubt`: an earlier action still in doubt, so a refusal says nothing changed only without one. */
function ProblemPanel({ problem, doubt }: { readonly problem: RequestProblem; readonly doubt: boolean }) {
  switch (problem.kind) {
    case "unknown":
    case "conflict":
    case "gone":
      return (
        <StatusPanel
          tone="neutral"
          title={t(`support.request.${problem.kind}Title`)}
          role="alert"
          titleId="result-title"
          level={3}
        >
          <p>{t(`support.request.${problem.kind}`)}</p>
        </StatusPanel>
      );
    case "refused":
      return (
        <StatusPanel
          tone="critical"
          title={t("support.request.failedTitle")}
          role="alert"
          titleId="result-title"
          level={3}
        >
          <p>{t(doubt ? "common.notTaken" : "common.unchangedRefused")}</p>
          {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
          <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
        </StatusPanel>
      );
  }
}

function Done({
  action,
  account,
  titleRef,
}: {
  readonly action: DoneAction;
  readonly account: RequestAccount;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
}) {
  const time = formatDateTime(action.at, { now: action.serverTime });
  return (
    <>
      <PageHead title={t("support.done.title")} titleRef={titleRef}>
        <p>
          <WithReferences
            text={t("support.request.sub", { reference: account.accountReference, case: action.case.reference })}
          />
        </p>
      </PageHead>
      <StatusPanel tone="confirmed" title={t(`support.done.${action.kind}`)}>
        <p>{t(`support.done.${action.kind}Text`)}</p>
      </StatusPanel>
      <Facts
        facts={[
          action.sessionsEnded === null
            ? {
                label: t("support.done.state"),
                value: t("support.done.stateValue", {
                  before: accountStateWords(action.stateBefore),
                  after: accountStateWords(action.stateAfter),
                }),
              }
            : { label: t("support.done.ended"), value: action.sessionsEnded, figure: true },
          { label: t("support.done.activeAfter"), value: action.activeAfter, figure: true },
          {
            label: t("support.done.when"),
            value:
              action.by === null ? t("support.done.byTeam", { time }) : t("support.done.by", { name: action.by, time }),
          },
          {
            label: t("support.done.reason"),
            value: <span className="kept-text">{action.reason}</span>,
            long: true,
          },
        ]}
      />
      <div className="actions-row">
        <Link
          className="secondary-button"
          href={`/assistance/comptes/${encodeURIComponent(account.accessId)}`}
          prefetch={false}
        >
          {t("support.request.back")}
        </Link>
        <Link
          className="link-button"
          href={`/assistance/dossiers/${encodeURIComponent(action.case.id)}`}
          prefetch={false}
        >
          <WithReferences text={t("support.account.toCase", { reference: action.case.reference })} />
        </Link>
      </div>
    </>
  );
}
