"use client";
// What can be done with a category (studio §4.4; cat §3.1; T54, T64): with a draft, publish it, its
// reason asked in place, or change it; without one, change the attributes published. "Publier la
// version N" posts to ./publish.ts, through ./actions.ts. A send that got no answer says the version
// may have been published, and its retry with nothing changed gets the first receipt (T54). A draft
// changed since the page read it, or published meanwhile, reads the page again, the reason kept. How
// the last step ended stands over the actions: a version published, a draft saved, a category created,
// or why a publication didn't go through. The page keys this by the draft's number (or the version
// published), so a new draft starts a new form and a refresh keeps this one.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { t } from "../../../../../src/strings.ts";
import { Icon } from "../../../../icons.tsx";
import { useStep } from "../../../../use-step.ts";
import { ActionRow } from "../../../action-row.tsx";
import { ReasonField } from "../../../reason-field.tsx";
import { Refused } from "../../../refused.tsx";
import { SaidOnce } from "../../../said-once.tsx";
import { StatusPanel } from "../../../status.tsx";
import { OperatorLine } from "../../../viewer-access.tsx";
import { publishStep } from "./actions.ts";
import type { PublishProblem, PublishResult } from "./publish.ts";
import { Doing } from "../../../../interrupted.tsx";

/** What was just done, said once. */
export interface Done {
  readonly title: string;
  readonly words: string;
}

export function CategoryActions({
  categoryId,
  version,
  published,
  draft,
  canEdit,
  canPublish,
  done,
  initial,
}: {
  readonly categoryId: string;
  /** The category's version, as the page read it: the publication's If-Match. */
  readonly version: number;
  /** The published version's number, or null when there's none. */
  readonly published: number | null;
  /** The draft's number, or null when there's none to publish. */
  readonly draft: number | null;
  readonly canEdit: boolean;
  readonly canPublish: boolean;
  readonly done: Done | null;
  readonly initial: PublishResult;
}) {
  const [result, act, pending] = useStep(publishStep, initial);
  const { state } = result;
  const router = useRouter();
  const here = `/catalogue/schemas/${encodeURIComponent(categoryId)}`;
  const [reason, setReason] = useState(state.view === "form" ? state.reason : "");
  // The empty field is announced as invalid once it was left empty or sent empty.
  const [touched, setTouched] = useState(false);
  // A form sent before the page's scripts ran comes back with what it lacked: open on it.
  const [open, setOpen] = useState(state.view === "form" && state.reasonMissing === true);
  const shown = useRef<PublishResult | null>(null);
  // What the page says was just done, and the publication's answer it came after: only a later answer
  // takes its place.
  const [said, setSaid] = useState<{ readonly done: Done; readonly after: PublishResult } | null>(null);
  if (done !== null && said?.done !== done) setSaid({ done, after: result });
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
  const gone = draft === null && state.view === "form" && state.problem !== undefined && said?.after !== result;
  useEffect(() => {
    if (gone && document.activeElement === document.body) document.getElementById("problem-title")?.focus();
  }, [gone]);

  if (state.view === "refused") {
    return (
      // Focusable, so the refusal takes the focus from the button that sent it.
      <section className="record-actions" aria-labelledby="actions-title">
        <h2 id="actions-title">{t("review.actions")}</h2>
        <div className="stack" id="refused-title" tabIndex={-1}>
          <Refused
            operation="publishCategorySchema"
            scope="action"
            roles={state.roles}
            reference={state.reference}
            earlier={state.uncertain === true}
          >
            <Link className="secondary-button" href="/catalogue/schemas" prefetch={false}>
              {t("catalog.schemas.back")}
            </Link>
          </Refused>
        </div>
      </section>
    );
  }
  const late = said?.after === result;
  const problem = late ? undefined : state.problem;
  const doubt = !late && state.unanswered !== undefined;
  const invalid = reason.trim() === "" && (touched || state.reasonMissing === true);
  const edit = `${here}/brouillon`;
  return (
    <section className="record-actions" aria-labelledby="actions-title">
      <h2 id="actions-title">{t("review.actions")}</h2>
      {problem !== undefined ? (
        // A publication moves the category's version, so the API says "changed", and only the category
        // read again says there's no draft left.
        <ProblemPanel
          problem={problem.kind === "changed" && draft === null ? { kind: "noDraft" } : problem}
          doubt={doubt}
          typed={draft === null ? reason.trim() : ""}
        />
      ) : doubt ? (
        <p className="strong" role="status">
          {t("catalog.schemas.maybeOwnPublish")}
        </p>
      ) : said === null || !late ? null : (
        <SaidOnce href={here} title={said.done.title}>
          <p>{said.done.words}</p>
        </SaidOnce>
      )}
      {draft === null ? (
        canEdit ? (
          <Link className="primary" href={edit} prefetch={false}>
            {t("catalog.schemas.editNew")}
          </Link>
        ) : null
      ) : (
        <>
          <p>
            {published === null
              ? t("catalog.schemas.neverPublished")
              : t("catalog.schemas.draftStudio", { number: published })}
          </p>
          <div>
            {canPublish ? (
              <ActionRow
                group="category"
                title={t("catalog.schemas.publishTitle", { number: draft })}
                open={open}
                onOpen={setOpen}
              >
                <form action={act} className="stack" noValidate>
                  <input type="hidden" name="category" value={categoryId} />
                  <input type="hidden" name="version" value={version} />
                  <input type="hidden" name="draft" value={draft} />
                  <p>{t("catalog.schemas.publishLead")}</p>
                  <ReasonField
                    label={t("catalog.schemas.reason")}
                    help={t("catalog.schemas.reasonHelp")}
                    missing={t("catalog.schemas.reasonMissing")}
                    value={reason}
                    required
                    invalid={invalid}
                    onChange={setReason}
                    onBlur={() => {
                      setTouched(true);
                    }}
                  />
                  <OperatorLine operation="publishCategorySchema" effect="access.takesEffect" />
                  <button type="submit" className="primary" disabled={pending}>
                    <Doing pending={pending} busy={t("catalog.schemas.publishing")}>
                      {t("catalog.schemas.publishTitle", { number: draft })}
                    </Doing>
                  </button>
                </form>
              </ActionRow>
            ) : null}
            {canEdit ? (
              <ul className="action-list">
                <li>
                  <Link className="action-link" href={edit} prefetch={false}>
                    {t("catalog.schemas.edit")}
                    <Icon name="chevron" />
                  </Link>
                </li>
              </ul>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}

/** What a publication didn't get through. One that got no answer may have gone through, and its retry
 * with nothing changed gets the first receipt (T54). */
function ProblemPanel({
  problem,
  doubt,
  typed,
}: {
  readonly problem: PublishProblem;
  readonly doubt: boolean;
  /** The reason typed, once there's no form left to hold it. */
  readonly typed: string;
}) {
  const kept =
    typed === "" ? null : (
      <div>
        <h4>{t(doubt ? "review.reasonInDoubt" : "catalog.schemas.typed")}</h4>
        <p className="kept-text">{typed}</p>
      </div>
    );
  switch (problem.kind) {
    case "unreachable":
      return (
        <StatusPanel
          tone="neutral"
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
          title={t(doubt ? "review.notTakenTitle" : "catalog.schemas.publishFailedTitle")}
          role="alert"
          titleId="problem-title"
          level={3}
        >
          {doubt ? (
            <p className="strong">{t("catalog.schemas.maybeOwnPublish")}</p>
          ) : (
            <p>{t("common.unchangedRefused")}</p>
          )}
          {problem.reference === "" ? null : (
            <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
          )}
        </StatusPanel>
      );
    case "changed":
      return (
        <StatusPanel
          tone="critical"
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
          title={t("catalog.schemas.noDraftTitle")}
          role="status"
          titleId="problem-title"
          level={3}
        >
          <p>{t("catalog.schemas.noDraft")}</p>
          {doubt ? <p className="strong">{t("catalog.schemas.maybeOwnPublish")}</p> : null}
          {kept}
        </StatusPanel>
      );
    case "gone":
      return (
        <StatusPanel
          tone="critical"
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
