"use client";
// S02's new entries (cat §2.1, §2.2; FQ53; T54, T64), built from handoff 3's F17 and F18 (no frame
// draws a new entry: built from components): a family in a category ("Créer une famille"), a variant
// in a family ("Ajouter une variante", "Créer une autre entrée"). The fields are the editors'
// (./entry-fields.tsx), from the category's published schema; a new variant states its family's
// values, shown read, and chooses whether it's exact or generic. "Créer le brouillon" posts to one
// server action (./creation-actions.ts), which opens the new draft once created. A creation that got
// no answer may have gone through: the page says so, and only the same form is sent again, under the
// same key (./creation.ts). Focus moves to what went wrong when a creation fails (T51).
// For a shop's proposal (slice 4c), the page gives the form's start (src/entry-form.ts
// proposalValues), a notice that it's prefilled, the proposal's description beside it, and the
// proposal's id, sent with the form so the draft opens with the way back to the proposal.
// Rebuilt from handoff 4's part 7 in slice 6.3c (F13, F23, F24): the notice over the form and its
// description, a variant's kind in its own card ("Type de variante") over the fields' card, and each
// panel with its pictogram.
import Link from "next/link";
import { useActionState, useEffect, useState, type ReactNode } from "react";

import type { Attribute, EntryKind } from "../../../../src/entries.ts";
import { EMPTY, stillInvalid, type FormValues, type SchemaAttribute } from "../../../../src/entry-form.ts";
import { t } from "../../../../src/strings.ts";
import { Icon } from "../../../icons.tsx";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { sendWith } from "./[id]/flow.tsx";
import { createStep } from "./creation-actions.ts";
import type { CreateProblem, CreateState } from "./creation.ts";
import { EntryFields, invalidText, KindCard, placed, UNLOCKED } from "./entry-fields.tsx";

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
  return (
    <StatusPanel
      tone="critical"
      role="alert"
      titleId="problem-title"
      icon={problem.kind === "unreachable" && unanswered ? "clock" : "warning"}
      title={t(
        problem.kind === "unreachable" && unanswered
          ? "catalog.entries.problem.unknownTitle"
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
          )}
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
      {problem.kind === "refused" ? (
        <>
          <p>{t(unanswered ? "common.notTaken" : "common.unchangedRefused")}</p>
          {unanswered ? <p className="strong">{t("common.earlier")}</p> : null}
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
  badge,
  category,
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
  readonly badge: string | null;
  /** A family's category, by name. */
  readonly category: string;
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
  /** What sits beside the form, above its button: the proposal's description. */
  readonly aside?: ReactNode;
  /** Where "Annuler" goes: the catalog, or the proposal the variant is prepared for. */
  readonly cancel?: string;
}) {
  const [state, act, pending] = useActionState(createStep, initial);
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
  const section = t("catalog.section");
  const title = t(kind === "family" ? "catalog.entries.create.titleFamily" : "catalog.entries.create.titleVariant");
  if (state.view === "refused") {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("refused.title")} />
        <Refused operation={state.operation} scope="action" roles={state.roles} reference={state.reference}>
          <Link className="link-button" href={BACK} prefetch={false}>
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
      <PageHead section={section} badge={badge} title={title}>
        <p className="secondary">{line}</p>
      </PageHead>
      {state.problem === undefined ? null : (
        <ProblemPanel kind={kind} problem={state.problem} unanswered={unanswered} here={here} />
      )}
      {state.problem === undefined && unanswered ? (
        <StatusPanel tone="neutral" role="status" icon="clock" title={t("catalog.entries.problem.unknownTitle")}>
          <p>{t("catalog.entries.create.unknown")}</p>
        </StatusPanel>
      ) : null}
      {state.invalid === undefined ? null : (
        <StatusPanel
          tone="critical"
          role="alert"
          titleId="problem-title"
          icon="warning"
          title={t("catalog.entries.create.problemTitle")}
        >
          <p>{t("catalog.entries.create.invalid")}</p>
          {elsewhere.map(([name, why]) => (
            <p key={name}>{name === "form" ? t("catalog.entries.edit.invalidForm") : invalidText(name, why)}</p>
          ))}
        </StatusPanel>
      )}
      {notices.length === 0 ? null : (
        <div className="panel status neutral with-icon">
          <Icon name="info" />
          <div>
            {notices.map((words) => (
              <p key={words}>{words}</p>
            ))}
          </div>
        </div>
      )}
      <form action={act} onSubmit={sendWith(act)} className="recordgrid" noValidate>
        <input type="hidden" name="kind" value={kind} />
        <input type="hidden" name="parent" value={parent} />
        {proposal === undefined ? null : <input type="hidden" name="proposal" value={proposal} />}
        <div className="stack">
          {kind === "variant" ? (
            <KindCard
              generic={values.generic}
              onChange={(generic) => {
                setValues({ ...values, generic });
              }}
              familyNote={locked.length > 0}
            />
          ) : null}
          <section className="card" aria-labelledby="fields">
            <h2 id="fields" className="visually-hidden">
              {t("catalog.entries.create.fields")}
            </h2>
            <EntryFields
              kind={kind}
              generic={values.generic}
              schema={schema}
              values={values}
              onChange={setValues}
              invalid={stillInvalid(state.invalid, found?.from === state ? found.values : null, values)}
              locks={UNLOCKED}
              locked={locked}
              category={category}
              another={null}
              ready={false}
            />
          </section>
        </div>
        <div className="stack">
          {aside}
          <div className="decision">
            <p className="secondary">{t("catalog.entries.create.submitHelp")}</p>
            <button type="submit" className="primary" disabled={pending}>
              {t("catalog.entries.create.submit")}
            </button>
            <Link className="link-button centred-link" href={cancel} prefetch={false}>
              {t("catalog.entries.create.cancel")}
            </Link>
          </div>
        </div>
      </form>
    </>
  );
}
