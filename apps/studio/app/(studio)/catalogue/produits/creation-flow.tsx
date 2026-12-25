"use client";
// A new product of the catalog (studio §6.3; cat §2.1, §2.2; FQ53; T54, T64): a family in a category,
// or a variant in a family, once ./nouveau/page.tsx or a family's page said which. Its fields
// (./entry-fields.tsx) come from the category's published schema; a new variant says whether it's
// exact or generic, and reads its family's values. "Créer le brouillon" posts to one server action
// (./creation-actions.ts), which opens the new draft; its image is chosen there. A creation that got
// no answer may have gone through: the page says so, and only the same form is sent again, under the
// same key (./creation.ts). Focus moves to what went wrong when a creation fails (T51).
// For a shop's proposal (slice 4c), the page gives the form's start (src/entry-form.ts
// proposalValues), a word that it's prefilled, the proposal's description beside it, and the
// proposal's id, sent with the form so the draft opens with the way back to the proposal.
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

import type { Attribute, EntryKind } from "../../../../src/entries.ts";
import { EMPTY, stillInvalid, type FormValues, type SchemaAttribute } from "../../../../src/entry-form.ts";
import { t } from "../../../../src/strings.ts";
import { useStep } from "../../../use-step.ts";
import { Leave } from "../../leave.tsx";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { sendWith } from "../../send-with.ts";
import { createStep } from "./creation-actions.ts";
import type { CreateProblem, CreateState } from "./creation.ts";
import { EntryFields, invalidText, KindField, placed, UNLOCKED } from "./entry-fields.tsx";

const BACK = "/catalogue/produits";

function ProblemPanel({
  kind,
  problem,
  unanswered,
  here,
}: {
  readonly kind: EntryKind;
  readonly problem: CreateProblem;
  readonly unanswered: boolean;
  readonly here: string;
}) {
  const unknown = problem.kind === "doubtChanged" || (problem.kind === "unreachable" && unanswered);
  return (
    <StatusPanel
      tone={unknown ? "neutral" : "critical"}
      role="alert"
      titleId="problem-title"
      title={t(
        unknown
          ? "catalog.entries.problem.unknownTitle"
          : unanswered
            ? "review.notTakenTitle"
            : "catalog.entries.create.problemTitle",
      )}
    >
      {problem.kind === "unreachable" ? (
        <p>{t(unanswered ? "catalog.entries.create.unknown" : "catalog.entries.create.unreachable")}</p>
      ) : null}
      {problem.kind === "parentGone" ? (
        <p>
          {t(
            kind === "family" ? "catalog.entries.create.parentGoneFamily" : "catalog.entries.create.parentGoneVariant",
          )}{" "}
          {t(unanswered ? "common.earlier" : "catalog.entries.create.nothing")}
        </p>
      ) : null}
      {problem.kind === "doubtChanged" ? (
        <>
          <p>{t("catalog.entries.create.doubtChanged")}</p>
          <div className="actions-row">
            <Link className="link-button" href={BACK} prefetch={false}>
              {t("catalog.entries.create.searchCatalog")}
            </Link>
            {/* A page loaded afresh: a new form, with a new key. */}
            <a className="link-button" href={here}>
              {t("catalog.entries.create.newForm")}
            </a>
          </div>
        </>
      ) : null}
      {problem.kind === "alreadyUsed" ? (
        <>
          <p>{t("catalog.entries.create.alreadyUsed")}</p>
          <div className="actions-row">
            <Link className="link-button" href={BACK} prefetch={false}>
              {t("catalog.entries.create.searchCatalog")}
            </Link>
          </div>
        </>
      ) : null}
      {problem.kind === "refused" ? (
        <>
          {unanswered ? <p className="strong">{t("common.earlier")}</p> : <p>{t("common.unchangedRefused")}</p>}
          <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
        </>
      ) : null}
      {problem.kind === "unreachable" || problem.kind === "refused" ? (
        <p className="secondary">{t("common.help")}</p>
      ) : null}
    </StatusPanel>
  );
}

export function CreationFlow({
  kind,
  parent,
  schema,
  locked,
  line,
  here,
  initial,
  start = EMPTY,
  proposal,
  notice,
  aside,
  cancel = BACK,
}: {
  readonly kind: EntryKind;
  /** The category's id for a family, the family's for a variant. */
  readonly parent: string;
  readonly schema: readonly SchemaAttribute[];
  /** A new variant's family values. */
  readonly locked: readonly Attribute[];
  /** The line under the title: the category, or the family. */
  readonly line: string;
  /** This page's address, loaded afresh for a new form. */
  readonly here: string;
  /** The form's state with its key, made by the page's server (./creation.ts createStateOf): a form
   * pressed before the page's scripts run, or sent twice, carries that key, never a new one (T54). */
  readonly initial: CreateState;
  /** The fields the form starts with: empty, or a shop's proposal's. */
  readonly start?: FormValues;
  /** The shop's proposal the variant is prepared for, carried to the draft's page. */
  readonly proposal?: string;
  /** A word above the fields: that they're prefilled, and from what. */
  readonly notice?: string | readonly string[];
  /** What sits beside the form: the proposal's description. */
  readonly aside?: ReactNode;
  /** Where "Annuler" goes: the catalog, or the proposal the variant is prepared for. */
  readonly cancel?: string;
}) {
  const [state, act, pending] = useStep(createStep, initial);
  const [values, setValues] = useState<FormValues>(start);
  // The form as a refusal found it: a field changed since no longer says it was refused.
  const [refused, setRefused] = useState<{ readonly from: CreateState; readonly values: FormValues } | null>(null);
  let found = refused;
  if (state.view === "form" && state.invalid !== undefined && refused?.from !== state) {
    found = { from: state, values };
    setRefused(found);
  }
  useEffect(() => {
    if (state.view === "form" && (state.problem !== undefined || state.invalid !== undefined)) {
      document.getElementById("problem-title")?.focus();
    }
  }, [state]);
  const title = t(kind === "family" ? "catalog.entries.create.titleFamily" : "catalog.entries.create.titleVariant");
  if (state.view === "refused") {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused
          operation={state.operation}
          scope="action"
          roles={state.roles}
          reference={state.reference}
          earlier={state.uncertain === true}
        >
          <Link className="link-button" href="/catalogue/produits" prefetch={false}>
            {t("catalog.entries.entry.back")}
          </Link>
        </Refused>
      </>
    );
  }
  const unanswered = state.unanswered !== undefined;
  const notices = notice === undefined ? [] : typeof notice === "string" ? [notice] : notice;
  const elsewhere = Object.entries(state.invalid ?? {}).filter(([name]) => !placed(name));
  return (
    <>
      <PageHead title={title}>
        <p>{line}</p>
        {notices.map((words) => (
          <p key={words}>{words}</p>
        ))}
      </PageHead>
      {state.problem === undefined ? null : (
        <ProblemPanel kind={kind} problem={state.problem} unanswered={unanswered} here={here} />
      )}
      {state.problem === undefined && state.invalid === undefined && unanswered ? (
        <StatusPanel tone="neutral" role="status" title={t("catalog.entries.problem.unknownTitle")}>
          <p>{t("catalog.entries.create.unknown")}</p>
        </StatusPanel>
      ) : null}
      {state.invalid === undefined ? null : (
        <StatusPanel
          tone="critical"
          role="alert"
          titleId="problem-title"
          title={t(unanswered ? "review.notTakenTitle" : "catalog.entries.create.problemTitle")}
        >
          <p>
            {t("common.fixFields")} {t(unanswered ? "common.earlier" : "catalog.entries.create.nothing")}
          </p>
          {elsewhere.map(([name, why]) => (
            <p key={name}>{name === "form" ? t("catalog.entries.edit.invalidForm") : invalidText(name, why)}</p>
          ))}
        </StatusPanel>
      )}
      <div className={aside === undefined ? undefined : "record"}>
        <form action={act} onSubmit={sendWith(act)} className="edit-form" noValidate>
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="parent" value={parent} />
          {proposal === undefined ? null : <input type="hidden" name="proposal" value={proposal} />}
          {kind === "variant" ? (
            <KindField
              generic={values.generic}
              onChange={(generic) => {
                setValues({ ...values, generic });
              }}
            />
          ) : null}
          <EntryFields
            kind={kind}
            generic={values.generic}
            schema={schema}
            values={values}
            onChange={setValues}
            invalid={stillInvalid(state.invalid, found?.from === state ? found.values : null, values)}
            locks={UNLOCKED}
            locked={locked}
            another={null}
          />
          <div className="stack">
            <p>{t("catalog.entries.create.submitHelp")}</p>
            <div className="actions-row">
              <button type="submit" className="primary" disabled={pending}>
                {t("catalog.entries.create.submit")}
              </button>
              <Leave
                href={unanswered ? BACK : cancel}
                pending={pending}
                words={unanswered ? t("catalog.entries.entry.back") : null}
              />
            </div>
          </div>
        </form>
        {aside}
      </div>
    </>
  );
}
