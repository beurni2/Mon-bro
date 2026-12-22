"use client";
// S04 / Récupération ou suppression and Demande traitée (handoff 3's F05, F06), on the page's own
// steps (./steps.ts, through ./actions.ts). Handoff 3's D1: its F05 draws a lost number and a
// deletion request side by side; each page shows the case's own (./recuperation, ./suppression), and
// handoff 4's part 8 draws the deletion's (F05), what's said on the left and what's done on the right:
// - a lost or recycled number: the recovery's state, the active sessions, "Paiements toujours
//   protégés", the reason, "Révoquer les anciennes sessions" and "Enregistrer la récupération";
// - a deletion request: its state, what goes and what stays, the retention's date still unset; the
//   reason, who confirms and "Enregistrer la demande"; then D4's "Finaliser la suppression",
//   unavailable until spec §32's deletion (Stage 8), with why.
// Each button shows only while the API's `allowed_actions` allow it. The reason is the page's own
// state, kept when a send is refused (`sendWith`). Done, the page shows the API's answer: who, when,
// why, the sessions ended and the state before and after (F06).
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type RefObject, type SyntheticEvent } from "react";

import { formatDateTime } from "@monbro/domain/format";

import { cleanReason } from "../../../../../src/command.ts";
import { t } from "../../../../../src/strings.ts";
import { accountStateWords, type AccountState, type ActionKind, type DoneAction } from "../../../../../src/support.ts";
import { sendWith } from "../../../catalogue/produits/[id]/flow.tsx";
import { CircleCard } from "../../../circle-card.tsx";
import { PageHead } from "../../../head.tsx";
import { ReasonField } from "../../../reason-field.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { OperatorLine } from "../../../viewer-access.tsx";
import { WithReferences } from "../../masked.tsx";
import { requestStep } from "./actions.ts";
import type { FormState, RequestProblem, RequestState } from "./steps.ts";

/** What the request pages show of the account opened: the fields they use, nothing more (T9). */
export interface RequestAccount {
  readonly accessId: string;
  readonly accountReference: string;
  readonly caseReference: string;
  readonly state: AccountState;
  readonly activeSessions: number;
  readonly allowed: readonly ActionKind[];
}

const LABELS: Readonly<Record<ActionKind, Parameters<typeof t>[0]>> = {
  revoke_sessions: "support.request.revoke",
  record_recovery: "support.request.recordRecovery",
  record_deletion: "support.request.recordDeletion",
};

export function RequestFlow({
  request,
  account,
  initial,
  badge,
}: {
  readonly request: "recovery" | "deletion";
  readonly account: RequestAccount;
  readonly initial: FormState;
  readonly badge: string | null;
}) {
  const [state, act, pending] = useActionState(requestStep, initial as RequestState);
  const [reason, setReason] = useState("");
  const [pressed, setPressed] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const shown = useRef<RequestState | null>(null);
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before === null) return;
    // The button pressed was disabled while the step ran, so focus would be lost (T51).
    if (before.view !== state.view) titleRef.current?.focus();
    else if (state.view === "form" && state.problem !== undefined) document.getElementById("problem-title")?.focus();
    else if (state.view === "form" && state.missing === true) document.getElementById("field-reason")?.focus();
  }, [state]);
  const backToAccount = `/litiges/comptes/${encodeURIComponent(account.accessId)}`;

  if (state.view === "refused") {
    return (
      <>
        <PageHead section={t("support.section")} badge={badge} title={t("refused.title")} titleRef={titleRef} />
        <Refused
          operation={request === "recovery" ? "revokeStudioAccountSessions" : "recordStudioAccountRequest"}
          scope="action"
          roles={state.roles}
          reference={state.reference}
        >
          <Link className="secondary-button" href={backToAccount} prefetch={false}>
            {t("support.request.back")}
          </Link>
        </Refused>
      </>
    );
  }
  if (state.view === "done") {
    return <Done action={state.action} account={account} badge={badge} titleRef={titleRef} back={backToAccount} />;
  }
  const kinds: readonly ActionKind[] =
    request === "recovery" ? ["revoke_sessions", "record_recovery"] : ["record_deletion"];
  const offered = kinds.filter((kind) => account.allowed.includes(kind));
  const invalid = state.missing === true && cleanReason(reason) === null;
  const inDoubt = Object.keys(state.unanswered).length > 0;
  const doubt = state.problem === undefined && inDoubt;
  const onSubmit = (event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => {
    const submitter = event.nativeEvent.submitter;
    setPressed(submitter instanceof HTMLButtonElement ? submitter.value : null);
    sendWith(act)(event);
  };
  const buttons = offered.map((kind, index) => (
    <button
      key={kind}
      type="submit"
      name="action"
      value={kind}
      className={index === 0 ? "primary" : "secondary-button"}
      disabled={pending}
    >
      {pending && pressed === kind ? t("support.request.sending") : t(LABELS[kind])}
    </button>
  ));
  const reasonField =
    offered.length === 0 ? null : (
      <div className="fieldbox">
        <ReasonField
          label={t("support.request.label")}
          help={t("support.request.help")}
          missing={t("support.request.missing")}
          placeholder={t("support.request.placeholder")}
          value={reason}
          required
          invalid={invalid}
          onChange={setReason}
          onBlur={() => undefined}
        />
      </div>
    );
  const back = (
    <Link
      className={request === "recovery" ? "link-button" : "link-button centred-link"}
      href={backToAccount}
      prefetch={false}
    >
      {t("support.request.back")}
    </Link>
  );
  return (
    <>
      <PageHead
        section={t("support.section")}
        badge={badge}
        title={t(request === "recovery" ? "support.request.title" : "support.request.deletionTitle")}
        titleRef={titleRef}
      >
        <p className="secondary">
          <WithReferences
            text={t("support.account.sub", { reference: account.accountReference, case: account.caseReference })}
          />
        </p>
      </PageHead>
      {state.problem === undefined ? null : <ProblemPanel problem={state.problem} doubt={inDoubt} />}
      {doubt ? (
        <p className="strong" role="status">
          {t("support.request.doubt")}
        </p>
      ) : null}
      {request === "recovery" ? (
        <>
          <form
            action={act}
            onSubmit={onSubmit}
            className="card stack narrow-card"
            noValidate
            aria-labelledby="request-title"
          >
            <input type="hidden" name="access" value={account.accessId} />
            <h2 id="request-title" className="card-lead">
              {t("support.request.recoveryTitle")}
            </h2>
            <dl className="rows">
              <div className="row">
                <dt>{t("support.request.state")}</dt>
                <dd>
                  {account.state === "recovery_requested"
                    ? t("support.request.recoveryWaiting")
                    : t("support.request.recoveryNone")}
                </dd>
              </div>
              <div className="row">
                <dt>{t("support.request.sessions")}</dt>
                <dd>{account.activeSessions}</dd>
              </div>
            </dl>
            <p>{t("support.request.recoveryText")}</p>
            <CircleCard id="payments-title" icon="lock" tone="neutral" title={t("support.request.paymentsTitle")}>
              <p>{t("support.request.payments")}</p>
            </CircleCard>
            {reasonField}
            {offered.length === 0 ? (
              <p>{t("support.request.nothing")}</p>
            ) : (
              <>
                <OperatorLine operation="revokeStudioAccountSessions" />
                {buttons}
              </>
            )}
          </form>
          {back}
        </>
      ) : (
        <div className="recordgrid">
          <div className="stack">
            <section className="card stack" aria-labelledby="request-title">
              <h2 id="request-title">{t("support.request.deletionTitle")}</h2>
              <dl className="rows">
                <div className="row">
                  <dt>{t("support.request.state")}</dt>
                  <dd>
                    {account.state === "deletion_requested"
                      ? t("support.request.deletionRecorded")
                      : t("support.request.deletionNone")}
                  </dd>
                </div>
              </dl>
              <p>{t("support.request.remove")}</p>
              <p>{t("support.request.keep")}</p>
              <p className="secondary">{t("support.request.keepUntil")}</p>
            </section>
            <CircleCard id="retention-title" icon="lock" tone="neutral" title={t("support.request.retentionTitle")}>
              <p>{t("support.request.retention")}</p>
            </CircleCard>
          </div>
          <div className="stack">
            {offered.length === 0 ? (
              <p className="card">{t("support.request.nothing")}</p>
            ) : (
              <form action={act} onSubmit={onSubmit} className="card stack" noValidate aria-labelledby="record-title">
                <input type="hidden" name="access" value={account.accessId} />
                <h2 id="record-title">{t("support.request.recordDeletion")}</h2>
                {reasonField}
                <OperatorLine operation="recordStudioAccountRequest" />
                {buttons}
              </form>
            )}
            <section className="card" aria-labelledby="finalize-title">
              <h2 id="finalize-title" className="card-lead">
                {t("support.request.finalizeTitle")}
              </h2>
              {/* Unavailable, yet focusable, so its reason is heard (aria-describedby). */}
              <button type="button" className="secondary-button" aria-disabled="true" aria-describedby="finalize-why">
                {t("support.request.finalize")}
              </button>
              <p id="finalize-why" className="secondary">
                {t("support.request.retentionTitle")}
              </p>
            </section>
            {back}
          </div>
        </div>
      )}
    </>
  );
}

/** `doubt`: an earlier action still in doubt, so a refusal says nothing changed only without one. */
function ProblemPanel({ problem, doubt }: { readonly problem: RequestProblem; readonly doubt: boolean }) {
  switch (problem.kind) {
    case "unknown":
      return (
        <StatusPanel tone="critical" title={t("support.request.unknownTitle")} role="alert" titleId="problem-title">
          <p>{t("support.request.unknown")}</p>
        </StatusPanel>
      );
    case "conflict":
      return (
        <StatusPanel tone="critical" title={t("support.request.conflictTitle")} role="alert" titleId="problem-title">
          <p>{t("support.request.conflict")}</p>
        </StatusPanel>
      );
    case "gone":
      return (
        <StatusPanel tone="critical" title={t("support.request.goneTitle")} role="alert" titleId="problem-title">
          <p>{t("support.request.gone")}</p>
        </StatusPanel>
      );
    case "refused":
      return (
        <StatusPanel tone="critical" title={t("support.request.failedTitle")} role="alert" titleId="problem-title">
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
  badge,
  titleRef,
  back,
}: {
  readonly action: DoneAction;
  readonly account: RequestAccount;
  readonly badge: string | null;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
  readonly back: string;
}) {
  const time = formatDateTime(action.at, { now: action.serverTime });
  return (
    <>
      <PageHead section={t("support.section")} badge={badge} title={t("support.done.title")} titleRef={titleRef}>
        <p className="secondary">
          <WithReferences
            text={t("support.done.sub", { case: action.case.reference, account: account.accountReference })}
          />
        </p>
      </PageHead>
      <div className="recordgrid">
        <div className="stack">
          <CircleCard id="done-title" icon="check" tone="confirmed" title={t(`support.done.${action.kind}`)}>
            <p>{t(`support.done.${action.kind}Text`)}</p>
          </CircleCard>
          <section className="card stack" aria-labelledby="changed-title">
            <h2 id="changed-title" className="card-lead">
              {t("support.done.changedTitle")}
            </h2>
            <dl className="rows">
              {action.sessionsEnded === null ? (
                <>
                  <div className="row">
                    <dt>{t("support.done.before")}</dt>
                    <dd>{accountStateWords(action.stateBefore)}</dd>
                  </div>
                  <div className="row">
                    <dt>{t("support.done.after")}</dt>
                    <dd>{accountStateWords(action.stateAfter)}</dd>
                  </div>
                </>
              ) : (
                <div className="row">
                  <dt>{t("support.done.ended")}</dt>
                  <dd>{action.sessionsEnded}</dd>
                </div>
              )}
              <div className="row">
                <dt>{t("support.done.activeAfter")}</dt>
                <dd>{action.activeAfter}</dd>
              </div>
              <div className="row">
                <dt>{t("support.done.payments")}</dt>
                <dd>{t("support.done.paymentsValue")}</dd>
              </div>
            </dl>
          </section>
        </div>
        <div className="stack">
          <section className="card confirmed stack" aria-labelledby="recorded-title">
            <h2 id="recorded-title" className="card-lead">
              {t("support.done.recordedTitle")}
            </h2>
            <p className="secondary">
              {action.by === null
                ? t("support.done.byTeam", { time })
                : t("support.done.by", { name: action.by, time })}
            </p>
            <p className="kept-text">{action.reason}</p>
          </section>
          <Link className="secondary-button wide-button" href={back} prefetch={false}>
            {t("support.done.back")}
          </Link>
          <Link
            className="link-button"
            href={`/litiges/dossiers/${encodeURIComponent(action.case.id)}`}
            prefetch={false}
          >
            {t("support.account.backToCase")}
          </Link>
        </div>
      </div>
    </>
  );
}
