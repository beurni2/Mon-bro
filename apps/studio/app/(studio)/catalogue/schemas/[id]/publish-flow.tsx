"use client";
// F23's reason and button, for the category's draft: "Publier la version N", what a publication
// keeps, "Prise d'effet · À la confirmation", the reason (asked for every change), and "Publier la
// version N du schéma" (./publish.ts, through ./actions.ts). F23 draws one button, "Enregistrer une
// nouvelle version du schéma"; the contract saves a draft and publishes it apart, so the editor saves
// and this publishes. A send that got no answer says the version may have been published, and its
// retry with nothing changed gets the first receipt (T54). A draft changed since the page read it, or
// published meanwhile, reads the page again, the reason kept. The page keys this form by the draft's
// number (or the version published), so a new draft starts a new form and a refresh keeps this one.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";

import type { StudioRole } from "../../../../../src/roles.ts";
import { t } from "../../../../../src/strings.ts";
import { AccessCard } from "../../../access.tsx";
import { ReasonField } from "../../../reason-field.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { publishStep } from "./actions.ts";
import type { PublishProblem, PublishResult } from "./publish.ts";

export function PublishFlow({
  categoryId,
  version,
  draft,
  roles,
  initial,
}: {
  readonly categoryId: string;
  /** The category's version, as the page read it: the publication's If-Match. */
  readonly version: number;
  /** The draft's number, or null when there's none to publish. */
  readonly draft: number | null;
  readonly roles: readonly StudioRole[] | null;
  readonly initial: PublishResult;
}) {
  const [result, act, pending] = useActionState(publishStep, initial);
  const { state } = result;
  const router = useRouter();
  const [reason, setReason] = useState(state.view === "form" ? state.reason : "");
  // F49 marks the empty field; it's announced as invalid once it was left empty or sent empty.
  const [touched, setTouched] = useState(false);
  const shown = useRef<PublishResult | null>(null);
  useEffect(() => {
    const before = shown.current;
    shown.current = result;
    if (before === null) return;
    if (result.reread === true) router.refresh();
    // The button pressed was disabled while the step ran, so focus would be lost: what went wrong
    // takes it, or the reason when it lacked (T51).
    if (result.state.view === "form" && result.state.reasonMissing === true) {
      document.getElementById("field-reason")?.focus();
    } else if (result.state.view === "form" && result.state.problem !== undefined) {
      document.getElementById("problem-title")?.focus();
    } else if (result.state.view === "refused") {
      document.getElementById("refused-title")?.focus();
    }
  }, [result, router]);
  // The draft gone once the page is read again: the form it was in goes with the focus, so what
  // happened takes it back (T51).
  const gone = draft === null && state.view === "form" && state.problem !== undefined;
  useEffect(() => {
    if (gone && document.activeElement === document.body) document.getElementById("problem-title")?.focus();
  }, [gone]);

  if (state.view === "refused") {
    return (
      // Focusable, so the refusal takes the focus from the button that sent it.
      <div className="stack" id="refused-title" tabIndex={-1}>
        <Refused operation="publishCategorySchema" scope="action" roles={state.roles} reference={state.reference}>
          <Link className="secondary-button" href="/catalogue/schemas" prefetch={false}>
            {t("catalog.schemas.back")}
          </Link>
        </Refused>
      </div>
    );
  }
  const doubt = state.unanswered !== undefined;
  // No draft any more (published meanwhile): what happened and the reason typed, to read; no form
  // (part 7's F40). A publication moves the category's version, so the API says "changed", and only
  // the category read again says there's no draft left.
  if (draft === null) {
    if (state.problem === undefined) return null;
    return (
      <>
        <ProblemPanel problem={state.problem.kind === "changed" ? { kind: "noDraft" } : state.problem} doubt={doubt} />
        {reason.trim() === "" ? null : (
          <div className="fieldbox" role="group" aria-labelledby="kept-reason">
            <p id="kept-reason" className="field-label">
              {t("catalog.schemas.reason")}
            </p>
            <p className="readout locked kept-text">{reason}</p>
          </div>
        )}
      </>
    );
  }
  const problem = state.problem === undefined ? null : <ProblemPanel problem={state.problem} doubt={doubt} />;
  const lacking = reason.trim() === "";
  const invalid = lacking && (touched || state.reasonMissing === true);
  return (
    <form action={act} className="stack" noValidate>
      <input type="hidden" name="category" value={categoryId} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="draft" value={draft} />
      <section className="card" aria-labelledby="publish-title">
        <h2 id="publish-title" className="card-lead">
          {t("catalog.schemas.publishTitle", { number: draft })}
        </h2>
        <p className="secondary">{t("catalog.schemas.publishLead")}</p>
        <dl className="rows">
          <div className="row">
            <dt>{t("catalog.schemas.effect")}</dt>
            <dd className="strong">{t("catalog.schemas.effectAt")}</dd>
          </div>
        </dl>
        <div className="decision">
          <ReasonField
            label={t("catalog.schemas.reason")}
            help={t("catalog.schemas.reasonHelp")}
            missing={t("catalog.schemas.reasonMissing")}
            placeholder={t("catalog.schemas.reasonPlaceholder")}
            value={reason}
            required
            invalid={invalid}
            onChange={setReason}
            onBlur={() => {
              setTouched(true);
            }}
          />
          {problem}
          {state.problem === undefined && doubt ? (
            <p className="strong" role="status">
              {t("catalog.schemas.maybeOwnPublish")}
            </p>
          ) : null}
          <button type="submit" className="primary" disabled={pending}>
            {pending ? t("catalog.schemas.publishing") : t("catalog.schemas.confirm", { number: draft })}
          </button>
        </div>
      </section>
      <AccessCard operation="publishCategorySchema" roles={roles} />
    </form>
  );
}

/** What a publication didn't get through. One that got no answer may have gone through, and its retry
 * with nothing changed gets the first receipt (T54). */
function ProblemPanel({ problem, doubt }: { readonly problem: PublishProblem; readonly doubt: boolean }) {
  switch (problem.kind) {
    case "unreachable":
      return (
        <StatusPanel
          tone="critical"
          icon="clock"
          title={t("catalog.schemas.publishUnknownTitle")}
          role="alert"
          titleId="problem-title"
          level={3}
        >
          <p>{t("catalog.schemas.publishUnknown")}</p>
        </StatusPanel>
      );
    case "refused":
      return (
        <StatusPanel
          tone="critical"
          icon="warning"
          title={t("catalog.schemas.publishFailedTitle")}
          role="alert"
          titleId="problem-title"
          level={3}
        >
          <p>{t(doubt ? "common.notTaken" : "common.unchangedRefused")}</p>
          {problem.reference === "" ? null : (
            <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
          )}
          {doubt ? <p className="strong">{t("catalog.schemas.maybeOwnPublish")}</p> : null}
        </StatusPanel>
      );
    case "changed":
      return (
        <StatusPanel
          tone="critical"
          icon="warning"
          title={t("catalog.schemas.changedTitle")}
          role="alert"
          titleId="problem-title"
          level={3}
        >
          <p>{t("catalog.schemas.changed")}</p>
          {doubt ? <p className="strong">{t("catalog.schemas.maybeOwnPublish")}</p> : null}
        </StatusPanel>
      );
    case "noDraft":
      return (
        <StatusPanel
          tone="neutral"
          icon="lock"
          title={t("catalog.schemas.noDraftTitle")}
          role="status"
          titleId="problem-title"
        >
          <p>{t("catalog.schemas.noDraft")}</p>
          {doubt ? <p className="strong">{t("catalog.schemas.maybeOwnPublish")}</p> : null}
        </StatusPanel>
      );
    case "gone":
      return (
        <StatusPanel
          tone="critical"
          icon="warning"
          title={t("catalog.schemas.notFoundTitle")}
          role="alert"
          titleId="problem-title"
          level={3}
        >
          <p>{t("catalog.schemas.notFound")}</p>
        </StatusPanel>
      );
  }
}
