"use client";
// One act on a plan (S06; spec §19; ux §20; studio §14.1, §15; FQ143; A14; T7, T34, T36, T51, T54): beside what it
// does, its reason, with who will read it, one button that names it, and the way out. Then how it ended: recorded; the
// plan changed meanwhile, with the reason typed to use again; a cancellation that would give back more than it was
// said to, and the page, read again, says how much now; or no answer, and the form stays, to send the very same
// thing again. Once the plan is gone, or the role, nothing of it stays on the page (T6, T7).
// The form posts to the server action before the page's scripts run too (T13): the plan is then read again, and may no
// longer take the act, or not be read at all (`instead`). An act just recorded is still what the page says; one that may
// have been is said beside what the read gives, with the reason typed.
import { formatAmount } from "@monbro/domain/format";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { PLAN_REASON_MAX } from "../../../../../../src/command.ts";
import type { PlanAct, Seen } from "../../../../../../src/plans.ts";
import { allows } from "../../../../../../src/roles.ts";
import { t } from "../../../../../../src/strings.ts";
import { Doing } from "../../../../../interrupted.tsx";
import { useStep } from "../../../../../use-step.ts";
import { DecisionEnding } from "../../../../decision-ending.tsx";
import { Facts } from "../../../../facts.tsx";
import { PageHead } from "../../../../head.tsx";
import { Leave } from "../../../../leave.tsx";
import { PressKey } from "../../../../press-key.tsx";
import { ReasonField } from "../../../../reason-field.tsx";
import { Refused } from "../../../../refused.tsx";
import { sendWith } from "../../../../send-with.ts";
import { StatusPanel } from "../../../../status.tsx";
import { planActStep } from "./actions.ts";
import type { Ending } from "./steps.ts";

export function ActFlow({
  act,
  planId,
  product,
  back,
  seen,
  effects,
  instead,
}: {
  readonly act: PlanAct;
  readonly planId: string;
  /** The plan it's about, in its words: the product, then the shop. */
  readonly product: ReactNode;
  /** The plan's page, as it was left. */
  readonly back: string;
  /** With a cancellation: what `effects` says it gives back, sent with it (T54). */
  readonly seen: Seen | null;
  /** What the act does, said before it's made. */
  readonly effects: ReactNode;
  /** What the page says when the plan, as read, takes no such act, or takes it from another person alone (FQ150), or
   * couldn't be read (its `product` is then unknown); null when it does. */
  readonly instead: ReactNode;
}) {
  const [{ last, unanswered }, send, pending] = useStep(planActStep, {});
  const [reason, setReason] = useState(last?.reason ?? "");
  // The empty field is announced as invalid once it was left empty or sent empty.
  const [touched, setTouched] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => {
    // The page's first state is announced by its own title; focus moves only once a press ended (T51).
    if (first.current) {
      first.current = false;
      return;
    }
    if (last === undefined) return;
    if (last.ending.kind === "missing" || last.ending.kind === "textRefused") {
      document.getElementById("field-reason")?.focus();
    } else (document.getElementById("result-title") ?? title.current)?.focus();
  }, [last]);

  const doubt = unanswered !== undefined;
  const ending = last?.ending;
  const toPlan = (
    <Link className="secondary-button" href={back} prefetch={false}>
      {t("plans.acts.toPlan")}
    </Link>
  );
  switch (ending?.kind) {
    case "done":
      return (
        <>
          <PageHead title={t(`plans.act.${act}`)} titleRef={title}>
            {product}
          </PageHead>
          <Done act={act} ending={ending} />
          {toPlan}
        </>
      );
    case "state":
      return (
        <>
          <PageHead title={t(`plans.acts.${act}.title`)}>{product}</PageHead>
          <section className="stack" aria-labelledby="actions-title">
            <h2 id="actions-title">{t("review.decision")}</h2>
            <DecisionEnding
              problem={undefined}
              conflict="changed"
              asking={false}
              doubt={ending.mine}
              changedTitle={t("plans.acts.changedTitle")}
              changed={null}
              typed={[last?.reason ?? ""]}
            />
          </section>
          {toPlan}
        </>
      );
    case "gone":
      return (
        <>
          <PageHead title={t("plans.page.pageTitle")} />
          <StatusPanel tone="neutral" title={t("plans.page.notFoundTitle")} role="alert" titleId="result-title">
            <p>{t("plans.page.notFound")}</p>
            {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
          </StatusPanel>
        </>
      );
    case "forbidden":
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused
            operation="decideStudioCampaign"
            scope="action"
            roles={ending.roles}
            reference={ending.reference}
            titleId="result-title"
            earlier={doubt}
          >
            {/* Refused to someone whose role may do it: the plan, read again, may say why (FQ150). */}
            {allows(ending.roles, "decideStudioCampaign") ? toPlan : undefined}
          </Refused>
        </>
      );
    case undefined:
    case "missing":
    case "textRefused":
    case "unreachable":
    case "refused":
    case "more":
  }
  if (instead !== null) {
    return (
      <>
        {instead}
        {last === undefined ? null : <Left doubt={doubt} reason={last.reason.trim()} />}
        {product === null ? null : toPlan}
      </>
    );
  }
  const lacking = reason.trim() === "";
  const refused = ending?.kind === "textRefused" && reason === last?.reason;
  const unsent = ending?.kind === "missing" && reason === last?.reason;
  return (
    <>
      <PageHead title={t(`plans.acts.${act}.title`)} titleRef={title}>
        {product}
      </PageHead>
      <div className="record">
        <div className="record-main">{effects}</div>
        <section className="record-actions" aria-labelledby="actions-title">
          <h2 id="actions-title">{t("review.decision")}</h2>
          <DecisionEnding
            problem={
              ending?.kind === "more"
                ? { kind: "changed" }
                : ending?.kind === "unreachable" || ending?.kind === "refused"
                  ? ending
                  : undefined
            }
            conflict={null}
            asking={false}
            doubt={doubt}
            changedTitle={t("plans.acts.changedTitle")}
            changed={<p>{t("plans.acts.cancel.more")}</p>}
            typed={[]}
          />
          <form action={send} onSubmit={sendWith(send)} className="stack" aria-labelledby="actions-title" noValidate>
            <PressKey />
            <input type="hidden" name="plan" value={planId} />
            <input type="hidden" name="act" value={act} />
            {seen === null ? null : (
              <>
                <input type="hidden" name="buyers" value={seen.buyers} />
                <input type="hidden" name="pieces" value={seen.pieces} />
                <input type="hidden" name="back" value={seen.backXof} />
              </>
            )}
            <div className="stack">
              <ReasonField
                label={t("plans.acts.reason")}
                help={t(act === "resume" ? "plans.acts.keptHere" : "plans.acts.shopReads")}
                missing={t(refused ? "review.textRefused" : "plans.acts.missing")}
                value={reason}
                max={PLAN_REASON_MAX}
                required
                invalid={refused || unsent || (lacking && touched)}
                onChange={setReason}
                onBlur={() => {
                  setTouched(true);
                }}
              />
            </div>
            <div className="actions-row">
              <button type="submit" className="primary" disabled={pending}>
                <Doing pending={pending} busy={t("review.sending")}>
                  {t(`plans.acts.${act}.title`)}
                </Doing>
              </button>
              <Leave
                href={back}
                pending={pending}
                words={doubt ? t("plans.acts.toPlan") : act === "cancel" ? t("plans.acts.keep") : null}
              />
            </div>
          </form>
        </section>
      </div>
    </>
  );
}

/** What became of a send the page can't take up again, and its reason: announced, and focused, when the plan was read
 * again under the form (T51). */
function Left({ doubt, reason }: { readonly doubt: boolean; readonly reason: string }) {
  return (
    <div className="stack" role="alert" aria-labelledby="result-title">
      <p className="strong" id="result-title" tabIndex={-1}>
        {t(doubt ? "common.earlier" : "review.notSaved")}
      </p>
      {reason === "" ? null : (
        <div>
          <h2>{t(doubt ? "review.reasonInDoubt" : "review.typed")}</h2>
          <p className="kept-text">{reason}</p>
        </div>
      )}
    </div>
  );
}

/** What the act made of the plan, from its receipt: that the shop reads it, except a stop lifted, whose reason stays in
 * Studio; what goes back to the buyers (never that it has gone back: the partner alone says so, T34); and why the plan
 * still takes nobody new. */
function Done({ act, ending }: { readonly act: PlanAct; readonly ending: Extract<Ending, { kind: "done" }> }) {
  const { stops, backXof, backToo } = ending;
  return (
    <>
      {act === "resume" ? null : <p>{t("plans.acts.told")}</p>}
      {backXof === null || backXof === 0 ? null : (
        <>
          <Facts facts={[{ label: t("plans.page.back"), value: formatAmount(backXof), figure: true }]} />
          {backToo ? <p className="secondary">{t("plans.page.backToo")}</p> : null}
        </>
      )}
      {act !== "resume" || stops.length === 0 ? null : <StillClosed stops={stops} />}
    </>
  );
}

/** A plan opened again by Mon Bro that takes nobody new for another reason. */
export function StillClosed({ stops }: { readonly stops: Extract<Ending, { kind: "done" }>["stops"] }) {
  return (
    <section className="stack" aria-labelledby="still-title">
      <h2 id="still-title">{t("plans.acts.resume.still")}</h2>
      {stops.map((stop) => (
        <p key={stop}>{t(`plans.stop.${stop}`)}</p>
      ))}
    </section>
  );
}
