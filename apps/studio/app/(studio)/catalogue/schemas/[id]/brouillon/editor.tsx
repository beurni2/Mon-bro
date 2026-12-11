"use client";
// S02 / Schémas de catégorie's editor (F23; cat §3.1; T64): the next version's attributes, in the
// order forms show them, each with its label, its key, its type, a number's unit and comparison, a
// choice's choices, whether a variant must state it and whether the catalog's cards show it. What the
// published version fixes for a key (its key, its type, its unit, its choices' values) reads fixed,
// and is never sent changed; the server checks it again against the version it reads itself
// (./save.ts). The attributes go as one JSON field; Studio's server checks every field. A new row's
// key follows its label until the key is typed. F23 draws the table read, not its editing: the
// fieldsets are built from the brand's components (T50).
// After a save that went through, the category's page opens and says so (./actions.ts). A category
// saved by someone else meanwhile is never overwritten unasked: the editor says so and offers the
// draft saved or keeping the operator's own, which the next save then puts over it.
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";

import {
  ATTRIBUTES_MAX,
  blankChoice,
  blankForm,
  CHOICES_MAX,
  fixedOf,
  formsOf,
  invalidWords,
  keyFrom,
  LABEL_MAX,
  stillInvalid,
  UNIT_MAX,
  type AttributeForm,
  type AttributeType,
  type ChoiceForm,
  type Comparison,
  type PickedCategory,
  type SchemaInvalidFields,
} from "../../../../../../src/schemas.ts";
import { t } from "../../../../../../src/strings.ts";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";
import { sendWith } from "../../../produits/[id]/flow.tsx";
import { saveStep } from "./actions.ts";
import type { SaveProblem, SaveState } from "./save.ts";

interface Row {
  /** Stable across moves, for React and the fields' ids. */
  readonly id: number;
  readonly form: AttributeForm;
  /** Read from a version, rather than added here: what the published version fixes is locked. */
  readonly fromVersion: boolean;
  /** The key was typed, so the label no longer suggests it. */
  readonly keyTyped: boolean;
}

// Ids come from the rows' places, so the server's render and the browser's agree.
const rowsFrom = (category: PickedCategory, first = 0): readonly Row[] =>
  formsOf((category.draft ?? category.published)?.attributes ?? []).map((form, index) => ({
    id: first + index,
    form,
    fromVersion: true,
    keyTyped: true,
  }));
const nextIdOf = (rows: readonly Row[]) => rows.reduce((max, row) => Math.max(max, row.id), -1) + 1;

const TYPES: readonly AttributeType[] = ["choice", "number", "boolean"];
const COMPARISONS: readonly Comparison[] = ["equal", "at_least", "at_most"];

export function SchemaEditor({ category }: { readonly category: PickedCategory }) {
  const [base, setBase] = useState(category);
  const [rows, setRows] = useState<readonly Row[]>(() => rowsFrom(category));
  const [state, act, pending] = useActionState(saveStep, { view: "form" } satisfies SaveState as SaveState);
  // The attributes as last sent, so a refusal shows only while its field is as sent.
  const [sent, setSent] = useState<readonly AttributeForm[] | null>(null);
  const focusNext = useRef<string | null>(null);
  const shown = useRef<SaveState | null>(null);

  const forms = rows.map((row) => row.form);
  const fixed = fixedOf(base.published?.attributes ?? null);
  const invalid: SchemaInvalidFields = state.view === "form" ? stillInvalid(state.invalid, sent, forms) : {};
  const changed = state.view === "form" && state.changed !== undefined && state.changed.version !== base.version;

  useEffect(() => {
    if (focusNext.current !== null) {
      document.getElementById(focusNext.current)?.focus();
      focusNext.current = null;
    }
  });
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before === null || state.view !== "form") return;
    // The button pressed was disabled while the save ran, so focus would be lost: what went wrong
    // takes it (T51).
    const first = Object.keys(state.invalid ?? {})[0];
    if (state.changed !== undefined) document.getElementById("changed-title")?.focus();
    else if (state.problem !== undefined) document.getElementById("problem-title")?.focus();
    else if (first !== undefined) document.getElementById("invalid-title")?.focus();
    else if (state.unchanged === true) document.getElementById("unchanged")?.focus();
  }, [state]);

  if (state.view === "refused") {
    return (
      <Refused operation="saveCategorySchemaDraft" scope="action" roles={state.roles} reference={state.reference}>
        <Link className="secondary-button" href={`/catalogue/schemas/${encodeURIComponent(base.id)}`} prefetch={false}>
          {t("catalog.schemas.cancel")}
        </Link>
      </Refused>
    );
  }

  const update = (id: number, change: (row: Row) => Row) => {
    setRows((all) => all.map((row) => (row.id === id ? change(row) : row)));
  };
  const setForm = (id: number, fields: Partial<AttributeForm>) => {
    update(id, (row) => ({ ...row, form: { ...row.form, ...fields } }));
  };
  const move = (index: number, by: -1 | 1) => {
    setRows((all) => {
      const target = index + by;
      const moving = all[index];
      const other = all[target];
      if (moving === undefined || other === undefined) return all;
      const next = [...all];
      next[index] = other;
      next[target] = moving;
      return next;
    });
  };
  const add = () => {
    if (rows.length >= ATTRIBUTES_MAX) return;
    const row: Row = { id: nextIdOf(rows), form: blankForm(), fromVersion: false, keyTyped: false };
    focusNext.current = `a${String(row.id)}-label`;
    setRows((all) => [...all, row]);
  };
  const remove = (id: number) => {
    focusNext.current = "add-attribute";
    setRows((all) => all.filter((row) => row.id !== id));
  };
  const resolve = (take: boolean) => {
    if (state.changed === undefined) return;
    const next = state.changed;
    setBase(next);
    if (take) setRows(rowsFrom(next, nextIdOf(rows)));
    focusNext.current = "attributes-title";
  };

  const invalidCount = Object.keys(invalid).length;
  return (
    <form
      onSubmit={(event) => {
        setSent(forms);
        sendWith(act)(event);
      }}
      className="stack"
      noValidate
    >
      <input type="hidden" name="category" value={base.id} />
      <input type="hidden" name="version" value={base.version} />
      <input type="hidden" name="attributes" value={JSON.stringify(forms)} />
      {changed ? (
        <StatusPanel tone="critical" title={t("catalog.schemas.editChangedTitle")} role="alert" titleId="changed-title">
          <p>{t("catalog.schemas.editChanged")}</p>
          {state.unanswered === true ? <p className="strong">{t("catalog.schemas.maybeOwnSave")}</p> : null}
          <div className="actions-row">
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                resolve(true);
              }}
            >
              {t("catalog.schemas.takeSaved")}
            </button>
            <button
              type="button"
              className="secondary-button"
              aria-describedby="keep-mine-help"
              onClick={() => {
                resolve(false);
              }}
            >
              {t("catalog.schemas.keepMine")}
            </button>
          </div>
          <p id="keep-mine-help" className="secondary">
            {t("catalog.schemas.keepMineHelp")}
          </p>
        </StatusPanel>
      ) : null}
      {state.problem === undefined ? null : <ProblemPanel problem={state.problem} doubt={state.unanswered === true} />}
      {invalidCount > 0 ? (
        <StatusPanel tone="critical" title={t("catalog.schemas.unsavedTitle")} role="alert" titleId="invalid-title">
          <p>{t("catalog.schemas.fixFields")}</p>
          {invalid["form"] === undefined ? null : <p>{invalidWords(invalid["form"], "form")}</p>}
        </StatusPanel>
      ) : null}
      {state.unchanged === true && sent !== null && JSON.stringify(sent) === JSON.stringify(forms) ? (
        <p id="unchanged" className="notice" role="status" tabIndex={-1}>
          {t("catalog.schemas.unchanged")}
        </p>
      ) : null}
      <section className="stack" aria-labelledby="attributes-title">
        <h2 id="attributes-title" className="card-lead" tabIndex={-1}>
          {t("catalog.schemas.attributes")}
        </h2>
        {rows.length === 0 ? <p className="notice">{t("catalog.schemas.noAttributes")}</p> : null}
        {rows.map((row, index) => (
          <AttributeFields
            key={row.id}
            row={row}
            index={index}
            last={index === rows.length - 1}
            locked={row.fromVersion && Object.hasOwn(fixed, row.form.key)}
            fixedValues={Object.hasOwn(fixed, row.form.key) ? (fixed[row.form.key]?.values ?? []) : []}
            invalid={invalid}
            onForm={(fields) => {
              setForm(row.id, fields);
            }}
            onLabel={(label) => {
              update(row.id, (current) => ({
                ...current,
                form: {
                  ...current.form,
                  label,
                  ...(current.keyTyped || (current.fromVersion && Object.hasOwn(fixed, current.form.key))
                    ? {}
                    : { key: keyFrom(label) }),
                },
              }));
            }}
            onKey={(key) => {
              update(row.id, (current) => ({ ...current, keyTyped: key !== "", form: { ...current.form, key } }));
            }}
            onMove={(by) => {
              move(index, by);
            }}
            onRemove={() => {
              remove(row.id);
            }}
            focusLater={(id) => {
              focusNext.current = id;
            }}
          />
        ))}
        <div className="stack">
          <button
            id="add-attribute"
            type="button"
            className="secondary-button"
            aria-disabled={rows.length >= ATTRIBUTES_MAX}
            aria-describedby={rows.length >= ATTRIBUTES_MAX ? "attributes-full" : undefined}
            onClick={add}
          >
            {t("catalog.schemas.addAttribute")}
          </button>
          {rows.length >= ATTRIBUTES_MAX ? (
            <p id="attributes-full" className="secondary">
              {t("catalog.schemas.full", { max: ATTRIBUTES_MAX })}
            </p>
          ) : null}
        </div>
      </section>
      <div className="actions-row">
        <button type="submit" className="primary" disabled={pending || changed}>
          {pending ? t("catalog.schemas.saving") : t("catalog.schemas.save")}
        </button>
        <Link className="link-button" href={`/catalogue/schemas/${encodeURIComponent(base.id)}`} prefetch={false}>
          {t("catalog.schemas.cancel")}
        </Link>
      </div>
    </form>
  );
}

/** What a save didn't get through. One that got no answer may have gone through; the next save reads
 * the category first. */
function ProblemPanel({ problem, doubt }: { readonly problem: SaveProblem; readonly doubt: boolean }) {
  const panel = (title: string, children: ReactNode) => (
    <StatusPanel tone="critical" title={title} role="alert" titleId="problem-title">
      {children}
    </StatusPanel>
  );
  switch (problem.kind) {
    case "unreachable":
      return doubt
        ? panel(t("catalog.schemas.saveUnknownTitle"), <p>{t("catalog.schemas.saveUnknown")}</p>)
        : panel(t("catalog.schemas.unsavedTitle"), <p>{t("common.unchanged")}</p>);
    case "refused":
      return panel(
        t("catalog.schemas.unsavedTitle"),
        <>
          <p>{t("common.unchangedRefused")}</p>
          {problem.reference === null ? null : (
            <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
          )}
        </>,
      );
    case "schemaRefused":
      return panel(t("catalog.schemas.unsavedTitle"), <p>{t("catalog.schemas.schemaRefused")}</p>);
    case "gone":
      return panel(
        t("catalog.schemas.notFoundTitle"),
        <>
          <p>{t("catalog.schemas.notFound")}</p>
          <Link className="link-button" href="/catalogue/schemas" prefetch={false}>
            {t("catalog.schemas.back")}
          </Link>
        </>,
      );
  }
}

/** A field's refusal, under it; its id is what the control is described by. */
function FieldError({
  id,
  path,
  invalid,
}: {
  readonly id: string;
  readonly path: string;
  readonly invalid: SchemaInvalidFields;
}) {
  const why = invalid[path];
  return (
    <p id={`${id}-error`} className="field-error">
      {why === undefined ? null : invalidWords(why, path)}
    </p>
  );
}

function AttributeFields({
  row,
  index,
  last,
  locked,
  fixedValues,
  invalid,
  onForm,
  onLabel,
  onKey,
  onMove,
  onRemove,
  focusLater,
}: {
  readonly row: Row;
  readonly index: number;
  readonly last: boolean;
  readonly locked: boolean;
  readonly fixedValues: readonly string[];
  readonly invalid: SchemaInvalidFields;
  readonly onForm: (fields: Partial<AttributeForm>) => void;
  readonly onLabel: (label: string) => void;
  readonly onKey: (key: string) => void;
  readonly onMove: (by: -1 | 1) => void;
  readonly onRemove: () => void;
  readonly focusLater: (id: string) => void;
}) {
  const { form } = row;
  const id = `a${String(row.id)}`;
  const at = (field: string) => `${String(index)}.${field}`;
  const n = index + 1;
  const refused = (path: string) => invalid[path] !== undefined;
  const legend =
    form.label.trim() === ""
      ? t("catalog.schemas.attributeLegendNew", { n })
      : t("catalog.schemas.attributeLegend", { n, label: form.label.trim() });
  const described = (field: string, help: boolean) =>
    [help ? `${id}-${field}-help` : null, `${id}-${field}-error`].filter(Boolean).join(" ");
  const setChoices = (choices: readonly ChoiceForm[]) => {
    onForm({ choices });
  };
  return (
    <div className="card attribute">
      <fieldset className="fieldset" aria-describedby={locked ? `${id}-fixed` : undefined}>
        <legend className="card-lead">{legend}</legend>
        {locked ? (
          <p id={`${id}-fixed`} className="secondary">
            {t("catalog.schemas.fixedNote")}
          </p>
        ) : null}
        <div className="fieldgrid">
          <div className="fieldbox">
            <label htmlFor={`${id}-label`}>{t("catalog.schemas.label")}</label>
            <input
              id={`${id}-label`}
              type="text"
              className={refused(at("label")) ? "text-input invalid" : "text-input"}
              value={form.label}
              maxLength={LABEL_MAX + 20}
              autoComplete="off"
              aria-invalid={refused(at("label"))}
              aria-describedby={described("label", true)}
              onChange={(event) => {
                onLabel(event.target.value);
              }}
            />
            <p id={`${id}-label-help`} className="secondary">
              {t("catalog.schemas.labelHelp")}
            </p>
            <FieldError id={`${id}-label`} path={at("label")} invalid={invalid} />
          </div>
          <div className="fieldbox">
            <label htmlFor={`${id}-key`}>{t("catalog.schemas.keyField")}</label>
            <input
              id={`${id}-key`}
              type="text"
              className={refused(at("key")) ? "text-input invalid" : "text-input"}
              value={form.key}
              maxLength={60}
              readOnly={locked}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={refused(at("key"))}
              aria-describedby={described("key", true)}
              onChange={(event) => {
                onKey(event.target.value);
              }}
            />
            <p id={`${id}-key-help`} className="secondary">
              {t("catalog.schemas.keyHelp")}
            </p>
            <FieldError id={`${id}-key`} path={at("key")} invalid={invalid} />
          </div>
          <div className="fieldbox">
            <label htmlFor={`${id}-type`}>{t("catalog.schemas.typeField")}</label>
            <select
              id={`${id}-type`}
              className={refused(at("type")) ? "select-input invalid" : "select-input"}
              value={form.type}
              disabled={locked}
              aria-invalid={refused(at("type"))}
              aria-describedby={described("type", false)}
              onChange={(event) => {
                const type = TYPES.find((one) => one === event.target.value);
                if (type !== undefined) onForm({ type });
              }}
            >
              {TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(`catalog.schemas.type.${type}`)}
                </option>
              ))}
            </select>
            <FieldError id={`${id}-type`} path={at("type")} invalid={invalid} />
          </div>
          {form.type === "number" ? (
            <>
              <div className="fieldbox">
                <label htmlFor={`${id}-unit`}>{t("catalog.schemas.unit")}</label>
                <input
                  id={`${id}-unit`}
                  type="text"
                  className={refused(at("unit")) ? "text-input invalid" : "text-input"}
                  value={form.unit}
                  maxLength={UNIT_MAX + 10}
                  readOnly={locked}
                  autoComplete="off"
                  aria-invalid={refused(at("unit"))}
                  aria-describedby={described("unit", true)}
                  onChange={(event) => {
                    onForm({ unit: event.target.value });
                  }}
                />
                <p id={`${id}-unit-help`} className="secondary">
                  {t("catalog.schemas.unitHelp")}
                </p>
                <FieldError id={`${id}-unit`} path={at("unit")} invalid={invalid} />
              </div>
              <div className="fieldbox">
                <label htmlFor={`${id}-comparison`}>{t("catalog.schemas.comparisonField")}</label>
                <select
                  id={`${id}-comparison`}
                  className="select-input"
                  value={form.comparison}
                  onChange={(event) => {
                    const comparison = COMPARISONS.find((one) => one === event.target.value);
                    if (comparison !== undefined) onForm({ comparison });
                  }}
                >
                  {COMPARISONS.map((comparison) => (
                    <option key={comparison} value={comparison}>
                      {t(`catalog.schemas.comparisonOption.${comparison}`)}
                    </option>
                  ))}
                </select>
              </div>
            </>
          ) : null}
        </div>
        <label className="checkline">
          <input
            type="checkbox"
            checked={form.required}
            onChange={(event) => {
              onForm({ required: event.target.checked });
            }}
          />
          {t("catalog.schemas.requiredField")}
        </label>
        <label className="checkline">
          <input
            type="checkbox"
            checked={form.on_card}
            onChange={(event) => {
              onForm({ on_card: event.target.checked });
            }}
          />
          {t("catalog.schemas.onCardField")}
        </label>
        {form.type === "choice" ? (
          <fieldset className="fieldset" aria-describedby={`${id}-choices-error`}>
            <legend className="field-label">{t("catalog.schemas.choices")}</legend>
            <div className="stack">
              {form.choices.map((choice, place) => {
                const cid = `${id}-c${String(place)}`;
                const fixedValue = locked && fixedValues.includes(choice.value);
                const valuePath = at(`choices.${String(place)}.value`);
                const labelPath = at(`choices.${String(place)}.label`);
                const m = place + 1;
                return (
                  <div key={place} className="fieldgrid">
                    <div className="fieldbox">
                      <label htmlFor={`${cid}-value`}>{t("catalog.schemas.choiceValue", { n: m })}</label>
                      <input
                        id={`${cid}-value`}
                        type="text"
                        className={refused(valuePath) ? "text-input invalid" : "text-input"}
                        value={choice.value}
                        maxLength={60}
                        readOnly={fixedValue}
                        autoComplete="off"
                        spellCheck={false}
                        aria-invalid={refused(valuePath)}
                        aria-describedby={`${cid}-value-error`}
                        onChange={(event) => {
                          setChoices(
                            form.choices.map((one, i) => (i === place ? { ...one, value: event.target.value } : one)),
                          );
                        }}
                      />
                      <FieldError id={`${cid}-value`} path={valuePath} invalid={invalid} />
                    </div>
                    <div className="fieldbox">
                      <label htmlFor={`${cid}-label`}>{t("catalog.schemas.choiceLabel", { n: m })}</label>
                      <input
                        id={`${cid}-label`}
                        type="text"
                        className={refused(labelPath) ? "text-input invalid" : "text-input"}
                        value={choice.label}
                        maxLength={LABEL_MAX + 20}
                        autoComplete="off"
                        aria-invalid={refused(labelPath)}
                        aria-describedby={`${cid}-label-error`}
                        onChange={(event) => {
                          const label = event.target.value;
                          setChoices(
                            form.choices.map((one, i) => {
                              if (i !== place) return one;
                              // A new choice's value follows its label until the value is typed.
                              const follows = !fixedValue && (one.value === "" || one.value === keyFrom(one.label));
                              return { ...one, label, ...(follows ? { value: keyFrom(label) } : {}) };
                            }),
                          );
                        }}
                      />
                      <FieldError id={`${cid}-label`} path={labelPath} invalid={invalid} />
                    </div>
                    {fixedValue ? null : (
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => {
                          focusLater(`${id}-add-choice`);
                          setChoices(form.choices.filter((_, i) => i !== place));
                        }}
                      >
                        {t("catalog.schemas.removeChoice", { n: m })}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            <FieldError id={`${id}-choices`} path={at("choices")} invalid={invalid} />
            <button
              id={`${id}-add-choice`}
              type="button"
              className="secondary-button"
              aria-disabled={form.choices.length >= CHOICES_MAX}
              onClick={() => {
                if (form.choices.length >= CHOICES_MAX) return;
                focusLater(`${id}-c${String(form.choices.length)}-value`);
                setChoices([...form.choices, blankChoice()]);
              }}
            >
              {t("catalog.schemas.addChoice")}
            </button>
          </fieldset>
        ) : null}
        <div className="actions-row">
          <button
            id={`${id}-up`}
            type="button"
            className="text-button"
            aria-disabled={index === 0}
            aria-label={t("catalog.schemas.moveUpLabel", { n })}
            onClick={() => {
              if (index > 0) onMove(-1);
            }}
          >
            {t("catalog.schemas.moveUp")}
          </button>
          <button
            id={`${id}-down`}
            type="button"
            className="text-button"
            aria-disabled={last}
            aria-label={t("catalog.schemas.moveDownLabel", { n })}
            onClick={() => {
              if (!last) onMove(1);
            }}
          >
            {t("catalog.schemas.moveDown")}
          </button>
          <button
            type="button"
            className="text-button"
            aria-label={t("catalog.schemas.removeLabel", { n })}
            onClick={onRemove}
          >
            {t("catalog.schemas.remove")}
          </button>
        </div>
      </fieldset>
    </div>
  );
}
