"use client";
// The attributes' editor (studio §6.4, §12; cat §3.1; T64): the next version's attributes, in the
// order forms ask for them, a line each that opens on its fields: its name, what answers it (a
// number's unit and what suits the buyer, a list's choices), whether a variant must state it, whether
// the catalog's cards show it. Its identifier and its choices' follow their names and stay folded
// away: only an old one or a clash needs them. What the published version fixes for an identifier (its
// type, its unit, its choices) reads as text where the editor read it so, and only there: an attribute
// or a choice added here, whatever its identifier, stays editable, and draftBody says what it may not
// be. The server checks it all again against the version it reads itself (./save.ts). The attributes
// go as one JSON field; Studio's server checks every field. After a save that went through, the
// category's page opens and says so (./actions.ts). A category saved by someone else meanwhile is
// never overwritten unasked: the editor says so, lists how the operator's attributes differ from what
// was saved, and offers the draft saved (or the version published) or keeping the operator's own,
// which the next save then puts over it.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";

import {
  answerWords,
  ATTRIBUTES_MAX,
  blankChoice,
  blankForm,
  CHOICES_MAX,
  draftBody,
  fixedOf,
  formsOf,
  invalidWords,
  keyFrom,
  LABEL_MAX,
  schemaChanges,
  stillInvalid,
  UNIT_MAX,
  type AttributeForm,
  type AttributeType,
  type ChoiceForm,
  type Comparison,
  type EditedCategory,
  type FixedKeys,
  type SchemaInvalidFields,
} from "../../../../../../src/schemas.ts";
import { t } from "../../../../../../src/strings.ts";
import { useStep } from "../../../../../use-step.ts";
import { Leave } from "../../../../leave.tsx";
import { Icon } from "../../../../../icons.tsx";
import { useHydrated } from "../../../../../use-hydrated.ts";
import { Facts, Lines } from "../../../../facts.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";
import { sendWith } from "../../../../send-with.ts";
import { saveStep } from "./actions.ts";
import type { SaveProblem, SaveState } from "./save.ts";
import { Doing } from "../../../../../interrupted.tsx";

interface Row {
  /** Stable across moves, for React and the fields' ids. */
  readonly id: number;
  readonly form: AttributeForm;
  /** The key, when the row was read with a key the published version fixes, of the type it fixes:
   * its key, type and unit stay. Null for a row added here, or read with a key not yet published. */
  readonly fixedKey: string | null;
  /** For each choice, whether it was read with a value the published version fixes: those stay, and
   * only those. Kept beside the form, never sent. */
  readonly fixedChoices: readonly boolean[];
  /** The key was typed (or read), so the label no longer suggests it. */
  readonly keyTyped: boolean;
}

/** The row as read from a version, with what the published version fixes in it. */
const rowOf = (id: number, form: AttributeForm, fixed: FixedKeys): Row => {
  const before = Object.hasOwn(fixed, form.key) ? fixed[form.key] : undefined;
  const fixedKey = before !== undefined && before.type === form.type ? form.key : null;
  return {
    id,
    form,
    fixedKey,
    fixedChoices: form.choices.map((choice) => fixedKey !== null && (before?.values.includes(choice.value) ?? false)),
    keyTyped: true,
  };
};

// Ids come from the rows' places, so the server's render and the browser's agree.
const rowsFrom = (category: EditedCategory, first = 0): readonly Row[] => {
  const fixed = fixedOf(category.published?.attributes ?? null);
  return formsOf((category.draft ?? category.published)?.attributes ?? []).map((form, index) =>
    rowOf(first + index, form, fixed),
  );
};

/** Whether a row's key, type and unit stay: read fixed, and fixed still by the version read. */
const lockedOf = (row: Row, fixed: FixedKeys) =>
  row.fixedKey !== null &&
  row.fixedKey === row.form.key &&
  Object.hasOwn(fixed, row.fixedKey) &&
  fixed[row.fixedKey]?.type === row.form.type;
const nextIdOf = (rows: readonly Row[]) => rows.reduce((max, row) => Math.max(max, row.id), -1) + 1;

const TYPES: readonly AttributeType[] = ["choice", "number", "boolean"];
const COMPARISONS: readonly Comparison[] = ["equal", "at_least", "at_most"];

const START: SaveState = { view: "form" };

export function SchemaEditor({ category }: { readonly category: EditedCategory }) {
  const router = useRouter();
  const [base, setBase] = useState(category);
  const [rows, setRows] = useState<readonly Row[]>(() => rowsFrom(category));
  const [state, act, pending] = useStep(saveStep, START);
  // The attributes as last sent, so a refusal shows only while its field is as sent.
  const [sent, setSent] = useState<readonly AttributeForm[] | null>(null);
  // The attributes open: any number, so one can be read beside another.
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const focusNext = useRef<string | null>(null);
  const hydrated = useHydrated();
  const shown = useRef<SaveState | null>(null);

  const forms = rows.map((row) => row.form);
  const fixed = fixedOf(base.published?.attributes ?? null);
  const invalid: SchemaInvalidFields = state.view === "form" ? stillInvalid(state.invalid, sent, forms) : {};
  const changed = state.view === "form" && state.changed !== undefined && state.changed.version !== base.version;
  // A refused field is under its attribute's line: each opens once its save is answered.
  const [answered, setAnswered] = useState(state);
  if (answered !== state) {
    setAnswered(state);
    const refused = new Set(Object.keys(invalid).map((path) => rows[Number(path.split(".")[0])]?.id));
    setOpen(new Set([...open, ...rows.map((row) => row.id).filter((id) => refused.has(id))]));
  }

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
      <Refused
        operation="saveCategorySchemaDraft"
        scope="action"
        roles={state.roles}
        reference={state.reference}
        earlier={state.uncertain === true}
      >
        <Link className="secondary-button" href={`/catalogue/schemas/${encodeURIComponent(base.id)}`} prefetch={false}>
          {t("catalog.schemas.toCategory")}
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
    const form = blankForm();
    const row: Row = {
      id: nextIdOf(rows),
      form,
      fixedKey: null,
      fixedChoices: form.choices.map(() => false),
      keyTyped: false,
    };
    focusNext.current = `a${String(row.id)}-label`;
    setRows((all) => [...all, row]);
    setOpen((ids) => new Set([...ids, row.id]));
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
    // The page's line under its title says which version the next save makes: read it again.
    router.refresh();
  };

  const invalidCount = Object.keys(invalid).length;
  return (
    <form
      action={act}
      onSubmit={(event) => {
        setSent(forms);
        sendWith(act)(event);
      }}
      className="edit-form"
      noValidate
    >
      <input type="hidden" name="category" value={base.id} />
      <input type="hidden" name="version" value={base.version} />
      <input type="hidden" name="attributes" value={JSON.stringify(forms)} />
      {changed ? (
        <ChangedPanel
          other={state.changed}
          forms={forms}
          doubt={state.unanswered === true}
          onTake={() => {
            resolve(true);
          }}
          onKeep={() => {
            resolve(false);
          }}
        />
      ) : null}
      {state.problem === undefined ? null : <ProblemPanel problem={state.problem} doubt={state.unanswered === true} />}
      {invalidCount > 0 ? (
        <StatusPanel
          tone="critical"
          title={t(state.unanswered === true ? "review.notTakenTitle" : "catalog.schemas.unsavedTitle")}
          role="alert"
          titleId="invalid-title"
        >
          <p>{t(state.unanswered === true ? "common.fixFields" : "catalog.schemas.fixFields")}</p>
          {state.unanswered === true ? <p className="strong">{t("catalog.schemas.maybeOwnSave")}</p> : null}
          {invalid["form"] === undefined ? null : <p>{invalidWords(invalid["form"], "form")}</p>}
        </StatusPanel>
      ) : null}
      {state.unchanged === true && sent !== null && JSON.stringify(sent) === JSON.stringify(forms) ? (
        <p id="unchanged" className="notice" role="status" tabIndex={-1}>
          {t("catalog.schemas.unchanged")}
        </p>
      ) : null}
      <section className="stack" aria-labelledby="attributes-title">
        <h2 id="attributes-title" className="visually-hidden" tabIndex={-1}>
          {t("catalog.schemas.attributes")}
        </h2>
        <p className="secondary">
          {t(rows.length === 0 ? "catalog.schemas.noAttributes" : "catalog.schemas.orderHelp")}
        </p>
        <div>
          {rows.map((row, index) => (
            <AttributeFields
              key={row.id}
              row={row}
              index={index}
              open={open.has(row.id)}
              onOpen={(now) => {
                setOpen((ids) => {
                  if (ids.has(row.id) === now) return ids;
                  const next = new Set(ids);
                  if (now) next.add(row.id);
                  else next.delete(row.id);
                  return next;
                });
              }}
              last={index === rows.length - 1}
              locked={lockedOf(row, fixed)}
              fixedValues={Object.hasOwn(fixed, row.form.key) ? (fixed[row.form.key]?.values ?? []) : []}
              invalid={invalid}
              onForm={(fields) => {
                setForm(row.id, fields);
              }}
              onLabel={(label) => {
                update(row.id, (current) => ({
                  ...current,
                  form: { ...current.form, label, ...(current.keyTyped ? {} : { key: keyFrom(label) }) },
                }));
              }}
              onKey={(key) => {
                update(row.id, (current) => ({ ...current, keyTyped: key !== "", form: { ...current.form, key } }));
              }}
              onChoices={(choices, fixedChoices) => {
                update(row.id, (current) => ({ ...current, fixedChoices, form: { ...current.form, choices } }));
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
        </div>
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
      </section>
      <div className="actions-row">
        {/* The attributes go as the scripts keep them: before they run, the form would send the draft
            as the page was given, not as typed, so the button waits for them. */}
        <button type="submit" className="primary" disabled={pending || changed || !hydrated}>
          <Doing pending={pending} busy={t("catalog.schemas.saving")}>
            {t("catalog.schemas.save")}
          </Doing>
        </button>
        <Leave
          href={`/catalogue/schemas/${encodeURIComponent(base.id)}`}
          pending={pending}
          words={state.unanswered === true ? t("catalog.schemas.toCategory") : null}
        />
      </div>
    </form>
  );
}

/** A category saved by someone else since the editor read it: nothing was saved. How the operator's
 * attributes differ from the draft saved (or, once it was published, the version published) is listed,
 * so keeping them over it is a choice made seeing what it replaces. */
function ChangedPanel({
  other,
  forms,
  doubt,
  onTake,
  onKeep,
}: {
  readonly other: EditedCategory;
  readonly forms: readonly AttributeForm[];
  readonly doubt: boolean;
  readonly onTake: () => void;
  readonly onKeep: () => void;
}) {
  const published = other.draft === null;
  const saved = other.draft ?? other.published;
  const mine = draftBody(forms, fixedOf(other.published?.attributes ?? null));
  // Attributes that can't be compared yet (a field refused) have no list: the choice alone.
  const changes = saved !== null && "body" in mine ? schemaChanges(saved.attributes, mine.body.attributes) : [];
  return (
    <StatusPanel
      tone={doubt ? "neutral" : "critical"}
      title={t("catalog.schemas.editChangedTitle")}
      role="alert"
      titleId="changed-title"
    >
      <p>{published ? t("catalog.schemas.editChangedPublished") : t("catalog.schemas.editChanged")}</p>
      {doubt ? <p className="strong">{t("catalog.schemas.maybeOwnSave")}</p> : null}
      {changes.length === 0 ? null : (
        <section className="stack" aria-labelledby="mine-title">
          <h3 id="mine-title">{published ? t("catalog.schemas.mineVsPublished") : t("catalog.schemas.mineVsSaved")}</h3>
          <Facts facts={changes.map(({ label, lines }) => ({ label, value: <Lines lines={lines} /> }))} />
        </section>
      )}
      <div className="actions-row">
        <button type="button" className="secondary-button" onClick={onTake}>
          {published ? t("catalog.schemas.takePublished") : t("catalog.schemas.takeSaved")}
        </button>
        <button type="button" className="secondary-button" aria-describedby="keep-mine-help" onClick={onKeep}>
          {t("catalog.schemas.keepMine")}
        </button>
      </div>
      <p id="keep-mine-help" className="secondary">
        {published
          ? t("catalog.schemas.keepMineHelpPublished", { number: (other.published?.number ?? 0) + 1 })
          : t("catalog.schemas.keepMineHelp")}
      </p>
    </StatusPanel>
  );
}

/** What a save didn't get through. One that got no answer may have gone through; the next save reads
 * the category first. */
function ProblemPanel({ problem, doubt }: { readonly problem: SaveProblem; readonly doubt: boolean }) {
  const panel = (title: string, children: ReactNode, tone: "neutral" | "critical" = "critical") => (
    <StatusPanel tone={tone} title={title} role="alert" titleId="problem-title">
      {children}
    </StatusPanel>
  );
  switch (problem.kind) {
    case "unreachable":
      return doubt
        ? panel(t("catalog.schemas.saveUnknownTitle"), <p>{t("catalog.schemas.saveUnknown")}</p>, "neutral")
        : panel(t("catalog.schemas.unsavedTitle"), <p>{t("common.unchanged")}</p>);
    case "refused":
      return panel(
        t(doubt ? "review.notTakenTitle" : "catalog.schemas.unsavedTitle"),
        <>
          {doubt ? (
            <p className="strong">{t("catalog.schemas.maybeOwnSave")}</p>
          ) : (
            <p>{t("common.unchangedRefused")}</p>
          )}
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

/** The words an attribute's line says beside its name: what answers it, and that it's asked for. */
function summaryOf(form: AttributeForm): string {
  const unit = form.unit.trim();
  const answer = answerWords({
    ...{ key: form.key, label: form.label, required: form.required, on_card: form.on_card },
    ...(form.type === "number"
      ? { type: "number", comparison: form.comparison, ...(unit === "" ? {} : { unit }) }
      : form.type === "choice"
        ? { type: "choice", comparison: "equal", choices: form.choices }
        : { type: "boolean", comparison: "equal" }),
  });
  return form.required ? t("catalog.schemas.summaryRequired", { answer }) : answer;
}

function AttributeFields({
  row,
  index,
  open,
  onOpen,
  last,
  locked,
  fixedValues,
  invalid,
  onForm,
  onLabel,
  onKey,
  onChoices,
  onMove,
  onRemove,
  focusLater,
}: {
  readonly row: Row;
  readonly index: number;
  readonly open: boolean;
  readonly onOpen: (open: boolean) => void;
  readonly last: boolean;
  readonly locked: boolean;
  readonly fixedValues: readonly string[];
  readonly invalid: SchemaInvalidFields;
  readonly onForm: (fields: Partial<AttributeForm>) => void;
  readonly onLabel: (label: string) => void;
  readonly onKey: (key: string) => void;
  readonly onChoices: (choices: readonly ChoiceForm[], fixedChoices: readonly boolean[]) => void;
  readonly onMove: (by: -1 | 1) => void;
  readonly onRemove: () => void;
  readonly focusLater: (id: string) => void;
}) {
  const { form } = row;
  const id = `a${String(row.id)}`;
  const at = (field: string) => `${String(index)}.${field}`;
  const n = index + 1;
  const refused = (path: string) => invalid[path] !== undefined;
  const name = form.label.trim();
  const paths = Object.keys(invalid).filter((path) => path.startsWith(`${String(index)}.`));
  // An edit keeps each choice's place; adding or removing one moves what was read fixed with it.
  const setChoices = (choices: readonly ChoiceForm[]) => {
    onChoices(choices, row.fixedChoices);
  };
  return (
    <details
      className="action"
      open={open}
      onToggle={(event) => {
        onOpen(event.currentTarget.open);
      }}
    >
      <summary>
        <span>
          {name === "" ? t("catalog.schemas.attributeNew") : name}
          <span className="cell-line secondary">{summaryOf(form)}</span>
          {paths.length === 0 ? null : <span className="cell-line field-error">{t("catalog.schemas.toFix")}</span>}
        </span>
        <Icon name="chevron" />
      </summary>
      <fieldset className="plain-fieldset stack">
        <legend className="visually-hidden">
          {t("catalog.schemas.attributeLegend", { n, label: name === "" ? t("catalog.schemas.attributeNew") : name })}
        </legend>
        <div className="fieldbox">
          <label htmlFor={`${id}-label`}>{t("catalog.schemas.name")}</label>
          <input
            id={`${id}-label`}
            type="text"
            className={refused(at("label")) ? "text-input invalid" : "text-input"}
            value={form.label}
            maxLength={LABEL_MAX + 20}
            autoComplete="off"
            aria-invalid={refused(at("label"))}
            aria-describedby={`${id}-label-error ${id}-label-help`}
            onChange={(event) => {
              onLabel(event.target.value);
            }}
          />
          <FieldError id={`${id}-label`} path={at("label")} invalid={invalid} />
          <p id={`${id}-label-help`} className="secondary">
            {t("catalog.schemas.labelHelp")}
          </p>
        </div>
        {locked ? (
          <LockedType form={form} />
        ) : (
          <TypeFields id={id} form={form} at={at} invalid={invalid} onForm={onForm} />
        )}
        {form.type === "number" ? (
          <div className="fieldbox">
            <label htmlFor={`${id}-comparison`}>{t("catalog.schemas.fitsField")}</label>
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
                  {t(`catalog.schemas.fits.${comparison}`)}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        {form.type === "choice" ? (
          <Choices
            id={id}
            row={row}
            locked={locked}
            fixedValues={fixedValues}
            at={at}
            invalid={invalid}
            onChoices={onChoices}
            focusLater={focusLater}
          />
        ) : null}
        <div>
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
        </div>
        <Identifiers
          id={id}
          row={row}
          locked={locked}
          fixedValues={fixedValues}
          at={at}
          invalid={invalid}
          onKey={onKey}
          onChoices={setChoices}
        />
        <div className="actions-row">
          <button
            type="button"
            className="link-button"
            aria-disabled={index === 0}
            aria-label={t("catalog.schemas.moveUpLabel", { n })}
            onClick={() => {
              if (index > 0) onMove(-1);
            }}
          >
            {t("catalog.schemas.moveUp")}
          </button>
          <button
            type="button"
            className="link-button"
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
            className="link-button"
            aria-label={t("catalog.schemas.removeLabel", { n })}
            onClick={onRemove}
          >
            {t("catalog.schemas.remove")}
          </button>
        </div>
      </fieldset>
    </details>
  );
}

/** What answers an attribute already published: its type and its unit, read, and why. */
function LockedType({ form }: { readonly form: AttributeForm }) {
  const { unit } = form;
  return (
    <div className="stack">
      <Facts
        facts={[
          {
            label: t("catalog.schemas.typeField"),
            value:
              form.type === "number" && unit !== ""
                ? t("catalog.schemas.type.numberUnit", { unit })
                : t(`catalog.schemas.type.${form.type}`),
          },
        ]}
      />
      <p className="secondary">{t(`catalog.schemas.fixedNote.${form.type}`)}</p>
    </div>
  );
}

function TypeFields({
  id,
  form,
  at,
  invalid,
  onForm,
}: {
  readonly id: string;
  readonly form: AttributeForm;
  readonly at: (field: string) => string;
  readonly invalid: SchemaInvalidFields;
  readonly onForm: (fields: Partial<AttributeForm>) => void;
}) {
  const refused = (field: string) => invalid[at(field)] !== undefined;
  return (
    <div className="fieldgrid">
      <div className="fieldbox">
        <label htmlFor={`${id}-type`}>{t("catalog.schemas.typeField")}</label>
        <select
          id={`${id}-type`}
          className={refused("type") ? "select-input invalid" : "select-input"}
          value={form.type}
          aria-invalid={refused("type")}
          aria-describedby={`${id}-type-error`}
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
        <div className="fieldbox">
          <label htmlFor={`${id}-unit`}>{t("catalog.schemas.unit")}</label>
          <input
            id={`${id}-unit`}
            type="text"
            className={refused("unit") ? "text-input invalid" : "text-input"}
            value={form.unit}
            maxLength={UNIT_MAX + 10}
            autoComplete="off"
            aria-invalid={refused("unit")}
            aria-describedby={`${id}-unit-error ${id}-unit-help`}
            onChange={(event) => {
              onForm({ unit: event.target.value });
            }}
          />
          <FieldError id={`${id}-unit`} path={at("unit")} invalid={invalid} />
          <p id={`${id}-unit-help`} className="secondary">
            {t("catalog.schemas.unitHelp")}
          </p>
        </div>
      ) : null}
    </div>
  );
}

/** Whether a choice's identifier stays: read fixed, and fixed still by the version read. */
const fixedChoice = (row: Row, locked: boolean, fixedValues: readonly string[], place: number) =>
  locked && row.fixedChoices[place] === true && fixedValues.includes(row.form.choices[place]?.value ?? "");

/** A list's choices, by name. One already published is renamed, never removed. */
function Choices({
  id,
  row,
  locked,
  fixedValues,
  at,
  invalid,
  onChoices,
  focusLater,
}: {
  readonly id: string;
  readonly row: Row;
  readonly locked: boolean;
  readonly fixedValues: readonly string[];
  readonly at: (field: string) => string;
  readonly invalid: SchemaInvalidFields;
  readonly onChoices: (choices: readonly ChoiceForm[], fixedChoices: readonly boolean[]) => void;
  readonly focusLater: (id: string) => void;
}) {
  const { choices } = row.form;
  return (
    <fieldset className="plain-fieldset stack" aria-describedby={`${id}-choices-error`}>
      <legend className="label">{t("catalog.schemas.choices")}</legend>
      {choices.map((choice, place) => {
        const cid = `${id}-c${String(place)}`;
        const path = at(`choices.${String(place)}.label`);
        const fixed = fixedChoice(row, locked, fixedValues, place);
        const n = place + 1;
        return (
          <div key={place} className="choice-field">
            <div className="fieldbox">
              <label htmlFor={`${cid}-label`}>{t("catalog.schemas.choiceLabel", { n })}</label>
              <input
                id={`${cid}-label`}
                type="text"
                className={invalid[path] === undefined ? "text-input" : "text-input invalid"}
                value={choice.label}
                maxLength={LABEL_MAX + 20}
                autoComplete="off"
                aria-invalid={invalid[path] !== undefined}
                aria-describedby={`${cid}-label-error`}
                onChange={(event) => {
                  const label = event.target.value;
                  onChoices(
                    choices.map((one, i) => {
                      if (i !== place) return one;
                      // A new choice's identifier follows its name until it's typed.
                      const follows = !fixed && (one.value === "" || one.value === keyFrom(one.label));
                      return { ...one, label, ...(follows ? { value: keyFrom(label) } : {}) };
                    }),
                    row.fixedChoices,
                  );
                }}
              />
              <FieldError id={`${cid}-label`} path={path} invalid={invalid} />
            </div>
            {fixed ? null : (
              <button
                type="button"
                className="link-button"
                aria-label={t("catalog.schemas.removeChoiceLabel", { n })}
                onClick={() => {
                  focusLater(`${id}-add-choice`);
                  onChoices(
                    choices.filter((_, i) => i !== place),
                    row.fixedChoices.filter((_, i) => i !== place),
                  );
                }}
              >
                {t("catalog.schemas.removeChoice")}
              </button>
            )}
          </div>
        );
      })}
      <FieldError id={`${id}-choices`} path={at("choices")} invalid={invalid} />
      <button
        id={`${id}-add-choice`}
        type="button"
        className="secondary-button wide-button"
        aria-disabled={choices.length >= CHOICES_MAX}
        onClick={() => {
          if (choices.length >= CHOICES_MAX) return;
          focusLater(`${id}-c${String(choices.length)}-label`);
          onChoices([...choices, blankChoice()], [...row.fixedChoices, false]);
        }}
      >
        {t("catalog.schemas.addChoice")}
      </button>
    </fieldset>
  );
}

/** The attribute's identifier and its choices', which follow their names: folded away until one is
 * refused or the operator opens them. Those published read as text. */
function Identifiers({
  id,
  row,
  locked,
  fixedValues,
  at,
  invalid,
  onKey,
  onChoices,
}: {
  readonly id: string;
  readonly row: Row;
  readonly locked: boolean;
  readonly fixedValues: readonly string[];
  readonly at: (field: string) => string;
  readonly invalid: SchemaInvalidFields;
  readonly onKey: (key: string) => void;
  readonly onChoices: (choices: readonly ChoiceForm[]) => void;
}) {
  const { key, type, choices } = row.form;
  const listed = type === "choice" ? choices : [];
  const refused = [at("key"), ...listed.map((_, place) => at(`choices.${String(place)}.value`))].some(
    (path) => invalid[path] !== undefined,
  );
  const [chosen, setChosen] = useState(false);
  const said = (label: string, value: string) => (
    <Facts facts={[{ label, value: <span className="reference">{value}</span> }]} />
  );
  return (
    <details
      className="action"
      open={chosen || refused}
      onToggle={(event) => {
        setChosen(event.currentTarget.open);
      }}
    >
      <summary>
        <span>{t("catalog.schemas.ids")}</span>
        <Icon name="chevron" />
      </summary>
      <div className="stack">
        <p className="secondary">{t("catalog.schemas.idsHelp")}</p>
        {locked ? (
          <div>
            {said(t("catalog.schemas.keyField"), key)}
            <FieldError id={`${id}-key`} path={at("key")} invalid={invalid} />
          </div>
        ) : (
          <IdentifierField
            id={`${id}-key`}
            label={t("catalog.schemas.keyField")}
            help={t("catalog.schemas.keyHelp")}
            path={at("key")}
            value={key}
            invalid={invalid}
            onChange={onKey}
          />
        )}
        {listed.map((choice, place) => {
          const label = t("catalog.schemas.choiceValue", { n: place + 1 });
          return fixedChoice(row, locked, fixedValues, place) ? (
            <div key={place}>{said(label, choice.value)}</div>
          ) : (
            <IdentifierField
              key={place}
              id={`${id}-c${String(place)}-value`}
              label={label}
              path={at(`choices.${String(place)}.value`)}
              value={choice.value}
              invalid={invalid}
              onChange={(value) => {
                onChoices(choices.map((one, i) => (i === place ? { ...one, value } : one)));
              }}
            />
          );
        })}
      </div>
    </details>
  );
}

function IdentifierField({
  id,
  label,
  help,
  path,
  value,
  invalid,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly help?: string;
  readonly path: string;
  readonly value: string;
  readonly invalid: SchemaInvalidFields;
  readonly onChange: (value: string) => void;
}) {
  const refused = invalid[path] !== undefined;
  return (
    <div className="fieldbox">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        className={refused ? "text-input invalid" : "text-input"}
        value={value}
        maxLength={60}
        autoComplete="off"
        spellCheck={false}
        aria-invalid={refused}
        aria-describedby={help === undefined ? `${id}-error` : `${id}-error ${id}-help`}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      <FieldError id={id} path={path} invalid={invalid} />
      {help === undefined ? null : (
        <p id={`${id}-help`} className="secondary">
          {help}
        </p>
      )}
    </div>
  );
}
