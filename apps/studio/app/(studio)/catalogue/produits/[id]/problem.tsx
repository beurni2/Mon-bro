// How a step on a product's draft ended when it didn't go through (./steps.ts, ./save.ts), beside its
// actions (./flow.tsx) and over its editor (./modifier/flow.tsx): what happened, what changed
// (nothing, or perhaps the step itself when no answer came), and the reference.
import type { ReactNode } from "react";

import { checkWords } from "../../../../../src/entries.ts";
import { t } from "../../../../../src/strings.ts";
import { StatusPanel } from "../../../status.tsx";
import type { Notice, Problem } from "./steps.ts";

type Level = 2 | 3;

/** A refusal while an earlier attempt is in doubt (`doubt`) says so, never that nothing changed. */
export function ProblemPanel({
  problem,
  step,
  doubt = false,
  level = 3,
}: {
  readonly problem: Problem;
  readonly step: "preview" | "publish" | "discard" | "save";
  readonly doubt?: boolean;
  readonly level?: Level;
}) {
  const unknown = problem.kind === "unreachable" || problem.kind === "unsaved";
  const publishing = step === "publish" || problem.kind === "stale" || problem.kind === "checks";
  const title = unknown
    ? "catalog.entries.problem.unknownTitle"
    : doubt && step !== "preview"
      ? "review.notTakenTitle"
      : publishing
        ? "catalog.entries.problem.publishTitle"
        : step === "save"
          ? "catalog.entries.edit.invalidTitle"
          : step === "discard"
            ? "catalog.entries.problem.discardTitle"
            : "catalog.entries.problem.previewTitle";
  return (
    <StatusPanel
      tone={unknown ? "neutral" : "critical"}
      role="alert"
      titleId="problem-title"
      title={t(title)}
      level={level}
    >
      {words(problem, step, doubt)}
      {unknown || problem.kind === "refused" ? <p className="secondary">{t("common.help")}</p> : null}
    </StatusPanel>
  );
}

function words(problem: Problem, step: "preview" | "publish" | "discard" | "save", doubt: boolean): ReactNode {
  const earlier = <p className="strong">{t("common.earlier")}</p>;
  switch (problem.kind) {
    case "unsaved":
      return <p>{t("catalog.entries.edit.unsaved")}</p>;
    case "unreachable":
      if (step === "publish") return <p>{t("catalog.entries.problem.unknownPublish")}</p>;
      if (step === "discard") return <p>{t("catalog.entries.problem.unknownDiscard")}</p>;
      return (
        <>
          <p>{t(doubt ? "common.noAnswer" : "catalog.entries.problem.unknownPreview")}</p>
          {doubt ? earlier : null}
        </>
      );
    case "gone":
      return (
        <>
          <p>{t("catalog.entries.problem.gone")}</p>
          {doubt ? earlier : null}
        </>
      );
    case "stale":
      return (
        <>
          <p>{t("catalog.entries.problem.stale")}</p>
          {problem.unread === true ? <p>{t("catalog.entries.problem.unread")}</p> : null}
        </>
      );
    case "checks":
      return (
        <>
          <p>
            {t("catalog.entries.problem.checksFailed")}
            {doubt ? null : ` ${t("catalog.entries.problem.checksNothing")}`}
          </p>
          {doubt ? earlier : null}
          {problem.checks.length === 0 ? null : (
            <p>
              {t("catalog.entries.problem.checksNamed", { checks: problem.checks.map(checkWords).join("\u00A0· ") })}
            </p>
          )}
          {problem.unread === true ? <p>{t("catalog.entries.problem.unread")}</p> : null}
        </>
      );
    case "refused":
      return (
        <>
          {doubt ? earlier : <p>{t("common.unchangedRefused")}</p>}
          {problem.reference === null ? null : (
            <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
          )}
        </>
      );
  }
}

/** An attempt that got no answer may have gone through: said until an answer settles it. */
export function Doubt({ step }: { readonly step: "publish" | "discard" }) {
  return (
    <StatusPanel
      tone="neutral"
      role="status"
      titleId="doubt-title"
      title={t("catalog.entries.problem.unknownTitle")}
      level={3}
    >
      <p>
        {t(step === "discard" ? "catalog.entries.problem.unknownDiscard" : "catalog.entries.problem.unknownPublish")}
      </p>
    </StatusPanel>
  );
}

/** What the entry, read again, says happened meanwhile. */
export function NoticePanel({ notice, uncertain }: { readonly notice: Notice; readonly uncertain: boolean }) {
  const [title, body] = (
    {
      changed: ["catalog.entries.problem.changedTitle", "catalog.entries.problem.changed"],
      noDraft: ["catalog.entries.problem.noDraftTitle", "catalog.entries.problem.noDraft"],
      archived: ["catalog.entries.edit.archivedTitle", "catalog.entries.edit.archived"],
    } as const
  )[notice];
  return (
    <StatusPanel tone="neutral" role="status" titleId="problem-title" title={t(title)} level={3}>
      <p>{t(body)}</p>
      {uncertain ? <p>{t("catalog.entries.problem.maybeYours")}</p> : null}
    </StatusPanel>
  );
}
