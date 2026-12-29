"use client";
// A product's next version, changed (studio §6.3, §12 FS-04; cat §2.3, §8.2; T54, T64, T71): what may
// still change as fields (./fields.tsx), then "Enregistrer le brouillon"; what
// the published version fixes, or its family states, is read. Saving publishes nothing, and opens the
// product again (./actions.ts).
// The page keeps what was typed when a save is refused, or when the entry is read again after a
// conflict: then only what the operator changed is laid over the version now (src/entry-rebase.ts). A field someone else changed too says the value saved meanwhile, and a change the
// published version now fixes is dropped, and said. Focus moves to how a save ended (T51).
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { entryHref, type Attribute, type EntryKind, type EntryPlace } from "../../../../../../src/entries.ts";
import { stillInvalid, type Fixed, type FormValues, type SchemaAttribute } from "../../../../../../src/entry-form.ts";
import { rebase, sameValues } from "../../../../../../src/entry-rebase.ts";
import { t } from "../../../../../../src/strings.ts";
import { useStep } from "../../../../../use-step.ts";
import { Leave } from "../../../../leave.tsx";
import { PageHead } from "../../../../head.tsx";
import { Refused } from "../../../../refused.tsx";
import { sendWith } from "../../../../send-with.ts";
import { StatusPanel } from "../../../../status.tsx";
import { invalidText, placed } from "../../entry-fields.tsx";
import { ProblemPanel } from "../problem.tsx";
import type { EntryState } from "../steps.ts";
import { Target } from "../target.tsx";
import { saveStep } from "./actions.ts";
import { EntryFields } from "./fields.tsx";

/** What the form is made from, as the page read it. */
export interface EditedRecord {
  readonly id: string;
  /** The entry's version (`If-Match`). */
  readonly version: number;
  readonly kind: EntryKind;
  readonly generic: boolean;
  readonly archived: boolean;
  /** The number the first save makes its draft; null while it has one. */
  readonly next: number | null;
  /** The fields as the latest version has them. */
  readonly start: FormValues;
  readonly fixed: Fixed;
  /** The attributes the version states, and those of them the schema no longer lists. */
  readonly stated: readonly Attribute[];
  readonly kept: readonly Attribute[];
}

/** The form: the version it started from (`base`), what the operator typed (`values`), and, once the
 * entry was read again under the operator's changes, the version saved meanwhile for the fields both
 * changed (`collided`) and whether a change was dropped as fixed now. */
interface EditorForm {
  readonly version: number;
  readonly base: FormValues;
  readonly values: FormValues;
  readonly meanwhile: FormValues | null;
  readonly collided: ReadonlySet<string>;
  readonly dropped: boolean;
}

const START: EntryState = { view: "entry" };

export function EditorFlow({
  record,
  schema,
  family,
  withdrawn,
  head,
  place,
  another,
}: {
  readonly record: EditedRecord;
  readonly schema: readonly SchemaAttribute[];
  /** A variant's family values; none for a family. */
  readonly family: readonly Attribute[];
  /** Its photo was withdrawn: the API keeps none of its changes until it has another (cat §4.3). */
  readonly withdrawn: boolean;
  readonly head: ReactNode;
  readonly place: EntryPlace;
  /** Where another product like it is created, once the published version fixes what it is. */
  readonly another: string | null;
}) {
  const [state, act, pending] = useStep(saveStep, START);
  const { start, fixed } = record;
  const [form, setForm] = useState<EditorForm>({
    version: record.version,
    base: start,
    values: start,
    meanwhile: null,
    collided: new Set(),
    dropped: false,
  });
  let current = form;
  if (form.version !== record.version) {
    const next = rebase(form.base, form.values, start, fixed);
    current = {
      version: record.version,
      base: start,
      values: next.values,
      meanwhile: next.collided.length === 0 ? null : start,
      collided: new Set(next.collided),
      dropped: next.dropped.length > 0,
    };
    setForm(current);
  }
  const { values } = current;
  // The form as a refusal found it: a field changed since no longer says it was refused.
  const [refused, setRefused] = useState<{ readonly from: EntryState; readonly values: FormValues } | null>(null);
  const invalidNow = state.view === "entry" ? state.invalid : undefined;
  let found = refused;
  if (invalidNow !== undefined && refused?.from !== state) {
    found = { from: state, values };
    setRefused(found);
  }
  const invalid = stillInvalid(invalidNow, found?.from === state ? found.values : null, values);
  const last = useRef(state);
  useEffect(() => {
    if (last.current === state) return;
    last.current = state;
    (document.getElementById("problem-title") ?? document.querySelector("h1"))?.focus();
  }, [state]);

  const back = entryHref(record.id, place);
  const toRecord = (words: string) => (
    <Link className="link-button" href={back} prefetch={false}>
      {words}
    </Link>
  );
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
          {toRecord(t("catalog.entries.preview.back"))}
        </Refused>
      </>
    );
  }
  if (record.archived) {
    return (
      <>
        {head}
        <StatusPanel
          tone="neutral"
          role="status"
          titleId="problem-title"
          title={t("catalog.entries.edit.archivedTitle")}
        >
          <p>{t("catalog.entries.edit.archived")}</p>
          {state === START ? null : <p>{t("catalog.entries.edit.nothingSaved")}</p>}
          {state.view === "entry" && state.uncertain === true ? <p>{t("catalog.entries.problem.maybeYours")}</p> : null}
          {toRecord(t("catalog.entries.preview.back"))}
        </StatusPanel>
      </>
    );
  }
  const photo = entryHref(record.id, place, "photo");
  if (withdrawn) {
    return (
      <>
        {head}
        <StatusPanel tone="neutral" title={t("catalog.entries.edit.photoFirstTitle")}>
          <p>{t("catalog.entries.edit.photoFirst")}</p>
          <div className="actions-row">
            <Link className="secondary-button" href={photo} prefetch={false}>
              {t("catalog.entries.entry.photoAdd")}
            </Link>
            {toRecord(t("catalog.entries.preview.back"))}
          </div>
        </StatusPanel>
      </>
    );
  }
  const change = (next: FormValues) => {
    setForm({ ...current, values: next });
  };
  return (
    <>
      {head}
      <SaveOutcome state={state} form={current} photo={photo} />
      <form action={act} onSubmit={sendWith(act)} className="edit-form" noValidate>
        <Target record={record} />
        <input type="hidden" name="place" value={back.split("?")[1] ?? ""} />
        <EntryFields
          kind={record.kind}
          generic={record.generic}
          schema={schema}
          values={values}
          onChange={change}
          invalid={invalid}
          locks={fixed}
          locked={family}
          stated={record.stated}
          kept={record.kept}
          meanwhile={current.meanwhile === null ? null : { values: current.meanwhile, collided: current.collided }}
          another={another}
          pending={pending}
        />
        <div className="stack">
          {record.next === null ? null : <p>{t("catalog.entries.edit.saveNew", { number: record.next })}</p>}
          <div className="actions-row">
            <button type="submit" className="primary" disabled={pending}>
              {t("catalog.entries.edit.save")}
            </button>
            <Leave
              href={back}
              pending={pending}
              words={
                state.view === "entry" && (state.saveDoubt === true || state.uncertain === true)
                  ? t("catalog.entries.preview.back")
                  : null
              }
            />
          </div>
        </div>
      </form>
    </>
  );
}

/** What a save that didn't go through said: the entry changed meanwhile, nothing to save, the fields
 * refused, no answer, or the API's refusal. */
function SaveOutcome({
  state,
  form,
  photo,
}: {
  readonly state: EntryState;
  readonly form: EditorForm;
  /** Where the product takes another photo. */
  readonly photo: string;
}) {
  if (state.view !== "entry") return null;
  if (state.notice !== undefined) {
    return (
      <StatusPanel
        tone={state.uncertain === true ? "neutral" : "critical"}
        role="status"
        titleId="problem-title"
        title={t("catalog.entries.problem.changedTitle")}
      >
        <p>{t("catalog.entries.edit.changed")}</p>
        {state.uncertain === true ? <p>{t("catalog.entries.problem.maybeYours")}</p> : null}
        {sameValues(form.base, form.values) ? null : <p>{t("catalog.entries.edit.changedKept")}</p>}
        {form.collided.size === 0 ? null : <p>{t("catalog.entries.edit.changedCollided")}</p>}
        {form.dropped ? <p>{t("catalog.entries.edit.changedDropped")}</p> : null}
      </StatusPanel>
    );
  }
  if (state.unchanged === true) {
    return (
      <StatusPanel
        tone="neutral"
        role="status"
        titleId="problem-title"
        title={t("catalog.entries.edit.unchangedTitle")}
      >
        <p>{t("catalog.entries.edit.unchanged")}</p>
      </StatusPanel>
    );
  }
  if (state.invalid !== undefined) {
    const elsewhere = Object.entries(state.invalid).filter(([name]) => !placed(name));
    const doubt = state.saveDoubt === true;
    return (
      <StatusPanel
        tone="critical"
        role="alert"
        titleId="problem-title"
        title={t(doubt ? "review.notTakenTitle" : "catalog.entries.edit.invalidTitle")}
      >
        <p>{t(doubt ? "common.fixFields" : "catalog.entries.edit.invalidBody")}</p>
        {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
        {elsewhere.map(([name, why]) => (
          <p key={name}>{name === "form" ? t("catalog.entries.edit.invalidForm") : invalidText(name, why)}</p>
        ))}
        {state.invalid["image"] === undefined ? null : (
          <Link className="link-button" href={photo} prefetch={false}>
            {t("catalog.entries.entry.photoAdd")}
          </Link>
        )}
      </StatusPanel>
    );
  }
  return state.problem === undefined ? null : (
    <ProblemPanel
      problem={state.problem}
      step="save"
      doubt={state.saveDoubt === true || state.uncertain === true}
      level={2}
    />
  );
}
