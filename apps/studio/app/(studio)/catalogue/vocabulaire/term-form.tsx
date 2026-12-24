"use client";
// S02 / Vocabulaire: a word added, and one changed (studio §4.4; ai §17; ADR-041; T51, T54, T68): the
// word, what it stands for, and the reason. What follows the kind chosen: a category; a category, one
// of its published attributes and the value; or two to five categories, as boxes. A word's kind doesn't
// change (the contract's), so the change form shows it as text.
// A refusal shows at its field while the field is as sent, with one line above the form; a word
// another holds names what that one stands for and links to it. A change's form sends back what it
// started from (`base-*`), so a change made meanwhile is laid under the fields the operator didn't
// touch; the form then starts from the word as read again. The form posts before the page's scripts run
// (`action`), and through them without React's reset (`sendWith`), to ./term-actions.ts, which checks
// every field (./term-steps.ts). Focus moves, after a press, to the first refused field or the
// problem's title: the button pressed was disabled while the step ran, so focus would otherwise be
// lost (T51).
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { t, type StringKey } from "../../../../src/strings.ts";
import {
  attributeOf,
  CLARIFY_MAX,
  CLARIFY_MIN,
  FIELDS,
  PHRASE_MAX,
  takenWords,
  type FormAttribute,
  type FormCategory,
  type Holder,
  type TermField,
  type TermInvalid,
  type TermStart,
  type TermTyped,
} from "../../../../src/term-form.ts";
import {
  KINDS,
  kindWords,
  termHref,
  vocabularyPlaceQuery,
  type VocabularyKind,
  type VocabularyPlace,
} from "../../../../src/vocabulary.ts";
import { useStep } from "../../../use-step.ts";
import { Leave } from "../../leave.tsx";
import { PageHead } from "../../head.tsx";
import { ReasonField } from "../../reason-field.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { sendWith } from "../../send-with.ts";
import { createTermStep, saveTermStep } from "./term-actions.ts";
import type { CreateState, SaveState, TermProblem } from "./term-steps.ts";
import { OperatorLine } from "../../viewer-access.tsx";
import { Doing } from "../../../interrupted.tsx";

const LIST = "/catalogue/vocabulaire";

/** A category the term names that the form's list doesn't hold (inactive, or gone), kept by its name so
 * the form never drops it unseen. */
type NamedCategory = TermStart["categories"][number];

/** The term a change starts from, only what the form shows (T9; src/term-form.ts startOf). */
export type EditedTerm = TermStart & { readonly id: string; readonly kind: VocabularyKind };

const BLANK: TermTyped = {
  kind: "category",
  phrase: "",
  category: "",
  attribute: "",
  value: "",
  categories: [],
  reason: "",
};

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

/** Whether a field is still as it was sent, so its refusal still applies. A field's refusal also lapses
 * when the fields it depends on changed: the kind, the category, the attribute. */
function asSent(sent: TermTyped | null, values: TermTyped, field: TermField): boolean {
  if (sent === null) return true;
  const same = (key: keyof TermTyped) => {
    const before = sent[key];
    const now = values[key];
    return typeof before === "string" || typeof now === "string" ? before === now : sameList(before, now);
  };
  switch (field) {
    case "kind":
      return same("kind");
    case "phrase":
      return same("phrase");
    case "category":
      return same("kind") && same("category");
    case "attribute":
      return same("kind") && same("category") && same("attribute");
    case "value":
      return same("kind") && same("category") && same("attribute") && same("value");
    case "categories":
      return same("kind") && same("categories");
    case "reason":
      return same("reason");
  }
}

const INVALID_KEYS = {
  kind: { missing: "vocabulary.form.invalid.kindMissing" },
  phrase: {
    missing: "vocabulary.form.invalid.phraseMissing",
    tooLong: "vocabulary.form.invalid.phraseTooLong",
    format: "vocabulary.form.invalid.phraseFormat",
    taken: "vocabulary.form.invalid.phraseTaken",
  },
  category: {
    missing: "vocabulary.form.invalid.categoryMissing",
    inactive: "vocabulary.form.invalid.categoryInactive",
    refused: "vocabulary.form.invalid.categoryRefused",
  },
  attribute: { missing: "vocabulary.form.invalid.attributeMissing" },
  value: {
    missing: "vocabulary.form.invalid.valueMissing",
    format: "vocabulary.form.invalid.valueFormat",
    refused: "vocabulary.form.invalid.valueRefused",
  },
  categories: {
    count: "vocabulary.form.invalid.categoriesCount",
    inactive: "vocabulary.form.invalid.categoriesInactive",
    refused: "vocabulary.form.invalid.categoriesRefused",
  },
  reason: { missing: "vocabulary.form.invalid.reasonMissing" },
} as const satisfies { readonly [F in TermField]: Readonly<Record<NonNullable<TermInvalid[F]>, StringKey>> };

/** The words at each refused field, while it's as sent; a phrase taken names its holder. */
function refusalsOf(
  invalid: TermInvalid | undefined,
  holder: Holder | undefined,
  sent: TermTyped | null,
  values: TermTyped,
): Partial<Record<TermField, string>> {
  const shown: Partial<Record<TermField, string>> = {};
  if (invalid === undefined) return shown;
  for (const field of FIELDS) {
    const why = invalid[field];
    if (why === undefined || !asSent(sent, values, field)) continue;
    shown[field] =
      field === "phrase" && why === "taken"
        ? takenWords(holder ?? null)
        : t((INVALID_KEYS[field] as Readonly<Record<string, StringKey>>)[why] ?? "common.unavailable");
  }
  return shown;
}

const says = (refused: Partial<Record<TermField, string>>) => FIELDS.some((field) => refused[field] !== undefined);

/** The ids each field's control has: the first refused one takes the focus after a press. */
const FIELD_IDS: Readonly<Record<TermField, string>> = {
  kind: "field-kind",
  phrase: "field-phrase",
  category: "field-category",
  attribute: "field-attribute",
  value: "field-value",
  categories: "field-categories",
  reason: "field-reason",
};

function useFocusAfter(state: unknown, problem: boolean, refused: Partial<Record<TermField, string>>) {
  const shown = useRef<unknown>(null);
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before === null || before === state) return;
    const first = FIELDS.find((field) => refused[field] !== undefined);
    const target = first !== undefined ? FIELD_IDS[first] : problem ? "problem-title" : null;
    if (target !== null) document.getElementById(target)?.focus();
    // Only a new answer moves the focus, never a field typed in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
}

/** A field's label, control, the words of its refusal and its help. */
function FieldBox({
  id,
  label,
  help,
  refused,
  children,
}: {
  readonly id: string;
  readonly label: string;
  readonly help?: string;
  readonly refused: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <div className="fieldbox">
      <label htmlFor={id}>{label}</label>
      {children}
      <p id={`${id}-error`} className="field-error">
        {refused}
      </p>
      {help === undefined ? null : (
        <p id={`${id}-help`} className="secondary">
          {help}
        </p>
      )}
    </div>
  );
}

const describedBy = (id: string, help: boolean) => (help ? `${id}-error ${id}-help` : `${id}-error`);

function CategorySelect({
  categories,
  named,
  value,
  refused,
  onChange,
}: {
  readonly categories: readonly FormCategory[];
  readonly named: readonly NamedCategory[];
  readonly value: string;
  readonly refused: string | undefined;
  readonly onChange: (value: string) => void;
}) {
  const kept = named.find((category) => category.id === value && !categories.some((other) => other.id === value));
  return (
    <FieldBox id="field-category" label={t("vocabulary.form.category")} refused={refused}>
      <select
        id="field-category"
        name="category"
        className={refused === undefined ? "select-input" : "select-input invalid"}
        value={value}
        aria-invalid={refused !== undefined}
        aria-describedby={describedBy("field-category", false)}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      >
        <option value="">{t("vocabulary.form.categoryChoose")}</option>
        {categories.map((category) => (
          <option key={category.id} value={category.id}>
            {category.path}
          </option>
        ))}
        {kept === undefined ? null : (
          <option value={kept.id}>{t("vocabulary.form.unlisted", { name: kept.name })}</option>
        )}
      </select>
    </FieldBox>
  );
}

const attributeWords = (attribute: FormAttribute) =>
  attribute.type === "number" && attribute.unit !== null
    ? t("vocabulary.form.attributeUnit", { label: attribute.label, unit: attribute.unit })
    : attribute.label;

/** A value's synonym: the category, one of its published schema's attributes, and the value. */
function ValueFields({
  categories,
  named,
  kept,
  values,
  refused,
  onChange,
}: {
  readonly categories: readonly FormCategory[];
  readonly named: readonly NamedCategory[];
  /** The term's own attribute and value, as shown, when the schema doesn't offer them any more. */
  readonly kept: EditedTerm["value"] | null;
  readonly values: TermTyped;
  readonly refused: Partial<Record<TermField, string>>;
  readonly onChange: (change: Partial<TermTyped>) => void;
}) {
  const category = categories.find((one) => one.id === values.category);
  const attributes = category?.attributes ?? [];
  const attribute = attributes.find((one) => attributeOf(one) === values.attribute);
  const keptAttribute = kept !== null && attribute === undefined && values.attribute !== "" ? kept : null;
  return (
    <>
      <CategorySelect
        categories={categories}
        named={named}
        value={values.category}
        refused={refused.category}
        onChange={(next) => {
          const offered = categories.find((one) => one.id === next)?.attributes ?? [];
          // An attribute the new category's schema doesn't hold, and its value, start again.
          onChange(
            offered.some((one) => attributeOf(one) === values.attribute)
              ? { category: next }
              : { category: next, attribute: "", value: "" },
          );
        }}
      />
      <FieldBox
        id="field-attribute"
        label={t("vocabulary.form.attribute")}
        help={
          category !== undefined && attributes.length === 0
            ? t("vocabulary.form.noSchema")
            : t("vocabulary.form.attributeHelp")
        }
        refused={refused.attribute}
      >
        <select
          id="field-attribute"
          name="attribute"
          className={refused.attribute === undefined ? "select-input" : "select-input invalid"}
          value={values.attribute}
          aria-invalid={refused.attribute !== undefined}
          aria-describedby={describedBy("field-attribute", true)}
          onChange={(event) => {
            onChange({ attribute: event.target.value, value: "" });
          }}
        >
          <option value="">{t("vocabulary.form.attributeChoose")}</option>
          {attributes.map((one) => (
            <option key={one.key} value={attributeOf(one)}>
              {attributeWords(one)}
            </option>
          ))}
          {keptAttribute === null ? null : (
            <option value={values.attribute}>{t("vocabulary.form.unlisted", { name: keptAttribute.label })}</option>
          )}
        </select>
      </FieldBox>
      <ValueField
        attribute={attribute ?? null}
        kept={keptAttribute}
        typedAttribute={values.attribute}
        value={values.value}
        refused={refused.value}
        onChange={(value) => {
          onChange({ value });
        }}
      />
    </>
  );
}

function ValueField({
  attribute,
  kept,
  typedAttribute,
  value,
  refused,
  onChange,
}: {
  readonly attribute: FormAttribute | null;
  readonly kept: EditedTerm["value"] | null;
  readonly typedAttribute: string;
  readonly value: string;
  readonly refused: string | undefined;
  readonly onChange: (value: string) => void;
}) {
  const label = t("vocabulary.form.value");
  const className = refused === undefined ? "select-input" : "select-input invalid";
  const shared = {
    id: "field-value",
    name: "value",
    value,
    "aria-invalid": refused !== undefined,
  } as const;
  // The term's own value, from an attribute the schema doesn't hold any more: kept as it was.
  if (attribute === null && kept !== null && typedAttribute !== "") {
    return (
      <FieldBox id="field-value" label={label} refused={refused}>
        <select
          {...shared}
          className={className}
          aria-describedby={describedBy("field-value", false)}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        >
          <option value={value}>{kept.display}</option>
        </select>
      </FieldBox>
    );
  }
  if (attribute === null || attribute.type !== "number") {
    const options =
      attribute === null
        ? []
        : attribute.type === "boolean"
          ? [
              { value: "oui", label: t("vocabulary.form.yes") },
              { value: "non", label: t("vocabulary.form.no") },
            ]
          : attribute.choices;
    return (
      <FieldBox id="field-value" label={label} refused={refused}>
        <select
          {...shared}
          className={className}
          disabled={attribute === null}
          aria-describedby={describedBy("field-value", false)}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        >
          <option value="">{t("vocabulary.form.valueChoose")}</option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </FieldBox>
    );
  }
  return (
    <FieldBox
      id="field-value"
      label={label}
      help={
        attribute.unit === null
          ? t("vocabulary.form.numberHelp")
          : t("vocabulary.form.numberUnitHelp", { unit: attribute.unit })
      }
      refused={refused}
    >
      <input
        {...shared}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        maxLength={24}
        className={refused === undefined ? "text-input" : "text-input invalid"}
        aria-describedby={describedBy("field-value", true)}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </FieldBox>
  );
}

/** A phrase to clarify: two to five categories, as boxes, by their path; one the term names that the
 * list doesn't hold stays, by its name. */
function CategoriesField({
  categories,
  named,
  checked,
  refused,
  onChange,
}: {
  readonly categories: readonly FormCategory[];
  readonly named: readonly NamedCategory[];
  readonly checked: readonly string[];
  readonly refused: string | undefined;
  readonly onChange: (ids: readonly string[]) => void;
}) {
  const unlisted = checked
    .filter((id) => !categories.some((category) => category.id === id))
    .map((id) => ({
      id,
      path: t("vocabulary.form.unlisted", { name: named.find((category) => category.id === id)?.name ?? id }),
    }));
  return (
    <fieldset className="choices" aria-describedby="categories-error categories-help">
      <legend>{t("vocabulary.form.categories")}</legend>
      <p id="categories-help" className="secondary">
        {t("vocabulary.form.categoriesHelp", { min: String(CLARIFY_MIN), max: String(CLARIFY_MAX) })}
      </p>
      {[...categories, ...unlisted].map((category, index) => (
        <label key={category.id} className="choice">
          <input
            // The first box takes the focus after a refusal (T51).
            id={index === 0 ? "field-categories" : undefined}
            type="checkbox"
            name="categories"
            value={category.id}
            checked={checked.includes(category.id)}
            aria-invalid={refused !== undefined}
            onChange={(event) => {
              onChange(
                event.target.checked
                  ? [...checked.filter((id) => id !== category.id), category.id]
                  : checked.filter((id) => id !== category.id),
              );
            }}
          />
          <span>{category.path}</span>
        </label>
      ))}
      <p id="categories-error" className="field-error">
        {refused}
      </p>
    </fieldset>
  );
}

/** How the last send ended, above the form; a field refused is said at its field. */
function ProblemPanel({
  problem,
  mode,
  doubt,
}: {
  readonly problem: TermProblem;
  readonly mode: "create" | "save";
  readonly doubt: boolean;
}) {
  const maybe = doubt ? <p className="strong">{t(`vocabulary.form.${mode}.maybeDone`)}</p> : null;
  switch (problem.kind) {
    case "unreachable":
      return (
        <StatusPanel
          tone="neutral"
          title={t(`vocabulary.form.${mode}.unknownTitle`)}
          role="alert"
          titleId="problem-title"
        >
          <p>{t(`vocabulary.form.${mode}.unknown`)}</p>
        </StatusPanel>
      );
    case "unread":
      return (
        <StatusPanel tone="critical" title={t("vocabulary.term.unavailableTitle")} role="alert" titleId="problem-title">
          <p>{t("vocabulary.form.save.unread")}</p>
          <p className="secondary">{t("common.help")}</p>
        </StatusPanel>
      );
    case "fields":
    case "refused":
      return (
        <StatusPanel
          tone="critical"
          title={t(doubt ? "vocabulary.form.notTakenTitle" : "vocabulary.form.notSavedTitle")}
          role="alert"
          titleId="problem-title"
        >
          {/* With an attempt still in doubt, nothing says it wasn't made. */}
          {maybe ?? <p>{t("common.unchangedRefused")}</p>}
          {problem.kind === "fields" || problem.reference === null ? null : (
            <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
          )}
          {problem.kind === "fields" ? null : <p className="secondary">{t("common.help")}</p>}
        </StatusPanel>
      );
    case "doubtChanged":
      return (
        <StatusPanel
          tone="neutral"
          title={t("vocabulary.form.create.doubtChangedTitle")}
          role="alert"
          titleId="problem-title"
        >
          <p>{t("vocabulary.form.create.doubtChanged")}</p>
          <Link className="link-button" href={LIST} prefetch={false}>
            {t("vocabulary.term.back")}
          </Link>
        </StatusPanel>
      );
    case "unchanged":
      return (
        <StatusPanel
          tone="neutral"
          title={t("vocabulary.form.save.unchangedTitle")}
          role="status"
          titleId="problem-title"
        >
          <p>{t("vocabulary.form.save.unchanged")}</p>
        </StatusPanel>
      );
    case "gone":
      return (
        <StatusPanel tone="critical" title={t("vocabulary.term.notFoundTitle")} role="alert" titleId="problem-title">
          <p>{t("vocabulary.term.notFound")}</p>
          <Link className="link-button" href={LIST} prefetch={false}>
            {t("vocabulary.term.back")}
          </Link>
        </StatusPanel>
      );
    case "changed":
      return (
        <StatusPanel
          tone={doubt ? "neutral" : "critical"}
          title={t("vocabulary.form.save.changedTitle")}
          role="alert"
          titleId="problem-title"
        >
          <p>
            {t("vocabulary.form.save.changed", {
              phrase: problem.current.phrase,
              catalog: problem.current.catalog,
            })}
          </p>
          <p>{t("vocabulary.form.save.changedNext")}</p>
          {maybe}
        </StatusPanel>
      );
  }
}

/** The form both pages share. */
function TermFields({
  mode,
  title,
  categories,
  edited,
  place = null,
  state,
  act,
  pending,
}: {
  readonly mode: "create" | "save";
  readonly title: string;
  readonly categories: readonly FormCategory[];
  readonly edited: EditedTerm | null;
  /** Where the term changed was opened from, for the way back. */
  readonly place?: VocabularyPlace | null;
  readonly state: Extract<CreateState | SaveState, { view: "form" }>;
  readonly act: (form: FormData) => void;
  readonly pending: boolean;
}) {
  // What was typed, when the page is the answer to a press before its scripts ran; read at the start.
  const [values, setValues] = useState<TermTyped>(() => state.typed ?? edited?.typed ?? BLANK);
  // A page answered before the scripts ran was sent as typed.
  const [sent, setSent] = useState<TermTyped | null>(() => state.typed ?? null);
  const [touched, setTouched] = useState(false);
  // What a change starts from: the term as the page read it, or as read again after a change made
  // meanwhile (./term-steps.ts), whose fields the step laid under the ones the operator didn't touch.
  const [start, setStart] = useState<TermStart | null>(edited);
  const [answered, setAnswered] = useState(state);
  // The fields refused were all changed while they were sent: none says it any more, so a panel does.
  const [lapsed, setLapsed] = useState(false);
  if (answered !== state) {
    setAnswered(state);
    setLapsed(state.problem?.kind === "fields" && !says(refusalsOf(state.invalid, state.holder, sent, values)));
    if (state.problem?.kind === "changed") {
      setStart(state.problem.current);
      setValues({ ...(state.typed ?? values), reason: values.reason });
    }
  }
  // Until the next answer comes, the last one's refusals aren't of what is being sent.
  const refused = pending ? {} : refusalsOf(state.invalid, state.holder, sent, values);
  useFocusAfter(state, state.problem !== undefined, refused);
  const change = (next: Partial<TermTyped>) => {
    setValues((now) => ({ ...now, ...next }));
  };
  // Every category the term named, as first read or since, by name.
  const named = [...(start?.categories ?? []), ...(edited?.categories ?? [])];
  const kind = edited?.kind ?? KINDS.find((one) => one === values.kind) ?? "category";
  const anyRefused = says(refused);
  const unsaid = lapsed && !anyRefused && !pending;
  const reasonInvalid = (touched && values.reason.trim() === "") || refused.reason !== undefined;
  const doubt = state.unanswered !== undefined;
  const holder = state.holder;
  const operation = mode === "create" ? "createStudioVocabularyTerm" : "updateStudioVocabularyTerm";
  const problem = state.problem;
  return (
    <>
      <PageHead title={title} />
      <form
        action={act}
        onSubmit={(event) => {
          setSent(values);
          sendWith(act)(event);
        }}
        className="edit-form"
        noValidate
      >
        {edited === null || start === null ? null : (
          <>
            <input type="hidden" name="term" value={edited.id} />
            <input type="hidden" name="version" value={String(start.version)} />
            <input type="hidden" name="kind" value={edited.kind} />
            <input type="hidden" name="base-phrase" value={start.typed.phrase} />
            <input type="hidden" name="base-category" value={start.typed.category} />
            <input type="hidden" name="base-attribute" value={start.typed.attribute} />
            <input type="hidden" name="base-value" value={start.typed.value} />
            {start.typed.categories.map((id) => (
              <input key={id} type="hidden" name="base-categories" value={id} />
            ))}
            {place === null
              ? null
              : vocabularyPlaceQuery(place).map(([name, value]) => (
                  <input key={name} type="hidden" name={name} value={value} />
                ))}
          </>
        )}
        {problem === undefined || (problem.kind === "fields" && !unsaid) ? null : (
          <ProblemPanel problem={problem} mode={mode} doubt={doubt} />
        )}
        {anyRefused ? (
          <p className="strong" role="status">
            {t(doubt ? "vocabulary.form.fixFieldsDoubt" : "vocabulary.form.fixFields")}
          </p>
        ) : null}
        {/* Said once: the problem's panel says it for these. */}
        {doubt && !["unreachable", "refused", "changed", "doubtChanged"].includes(problem?.kind ?? "") && !unsaid ? (
          <p className="strong" role="status">
            {t(`vocabulary.form.${mode}.maybeDone`)}
          </p>
        ) : null}
        <FieldBox
          id="field-phrase"
          label={t("vocabulary.form.phrase")}
          help={t("vocabulary.form.phraseHelp", { max: String(PHRASE_MAX) })}
          refused={
            refused.phrase === undefined ? null : (
              <>
                {refused.phrase}
                {holder === undefined ? null : (
                  <>
                    {" "}
                    <Link href={termHref(holder.id)} prefetch={false}>
                      {t("vocabulary.form.openHolder", { phrase: holder.phrase })}
                    </Link>
                  </>
                )}
              </>
            )
          }
        >
          <input
            id="field-phrase"
            name="phrase"
            type="text"
            className={refused.phrase === undefined ? "text-input" : "text-input invalid"}
            value={values.phrase}
            maxLength={PHRASE_MAX + 20}
            autoComplete="off"
            aria-invalid={refused.phrase !== undefined}
            aria-describedby={describedBy("field-phrase", true)}
            onChange={(event) => {
              change({ phrase: event.target.value });
            }}
          />
        </FieldBox>
        {edited === null ? (
          <FieldBox id="field-kind" label={t("vocabulary.form.kind")} refused={refused.kind}>
            <select
              id="field-kind"
              name="kind"
              className={refused.kind === undefined ? "select-input" : "select-input invalid"}
              value={kind}
              aria-invalid={refused.kind !== undefined}
              aria-describedby={describedBy("field-kind", false)}
              onChange={(event) => {
                change({ kind: event.target.value });
              }}
            >
              {KINDS.map((one) => (
                <option key={one} value={one}>
                  {kindWords(one)}
                </option>
              ))}
            </select>
          </FieldBox>
        ) : (
          <div className="fieldbox">
            <p className="strong">{t("vocabulary.form.kind")}</p>
            <p id="field-kind" tabIndex={-1}>
              {kindWords(edited.kind)}
            </p>
            <p className="field-error">{refused.kind}</p>
            <p className="secondary">{t("vocabulary.form.kindKept")}</p>
          </div>
        )}
        {kind === "category" ? (
          <CategorySelect
            categories={categories}
            named={named}
            value={values.category}
            refused={refused.category}
            onChange={(category) => {
              change({ category });
            }}
          />
        ) : kind === "attribute_value" ? (
          <ValueFields
            categories={categories}
            named={named}
            kept={start?.value ?? null}
            values={values}
            refused={refused}
            onChange={change}
          />
        ) : (
          <CategoriesField
            categories={categories}
            named={named}
            checked={values.categories}
            refused={refused.categories}
            onChange={(ids) => {
              change({ categories: ids });
            }}
          />
        )}
        <div className="stack">
          <ReasonField
            label={t("vocabulary.form.reason")}
            help={t("vocabulary.form.reasonHelp")}
            missing={t("vocabulary.form.invalid.reasonMissing")}
            value={values.reason}
            required
            invalid={reasonInvalid}
            onChange={(reason) => {
              change({ reason });
            }}
            onBlur={() => {
              setTouched(true);
            }}
          />
        </div>
        <OperatorLine operation={operation} />
        <div className="actions-row">
          <button type="submit" className="primary" disabled={pending || problem?.kind === "gone"}>
            <Doing pending={pending} busy={t(`vocabulary.form.${mode}.sending`)}>
              {t(`vocabulary.form.${mode}.submit`)}
            </Doing>
          </button>
          <Leave
            href={edited === null ? LIST : termHref(edited.id, place)}
            pending={pending}
            words={doubt ? t(edited === null ? "vocabulary.term.back" : "vocabulary.form.save.backToTerm") : null}
          />
        </div>
      </form>
    </>
  );
}

/** A new term. */
export function NewTermForm({
  categories,
  initial,
}: {
  readonly categories: readonly FormCategory[];
  readonly initial: CreateState;
}) {
  const [state, act, pending] = useStep(createTermStep, initial, `${LIST}/nouveau`);
  const refusedNow = state.view === "refused";
  useEffect(() => {
    // The refusal replaces the form: its title takes the focus the button had (T51).
    if (refusedNow) document.getElementById("problem-title")?.focus();
  }, [refusedNow]);
  if (state.view === "refused") {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused
          operation="createStudioVocabularyTerm"
          scope="action"
          roles={state.roles}
          reference={state.reference}
          titleId="problem-title"
          earlier={state.uncertain === true}
        >
          <Link className="secondary-button" href={LIST} prefetch={false}>
            {t("vocabulary.term.back")}
          </Link>
        </Refused>
      </>
    );
  }
  return (
    <TermFields
      mode="create"
      title={t("vocabulary.form.create.title")}
      categories={categories}
      edited={null}
      state={state}
      act={act}
      pending={pending}
    />
  );
}

/** A term changed: the same fields, its kind kept. */
export function EditTermForm({
  term,
  categories,
  place,
  initial,
}: {
  readonly term: EditedTerm;
  readonly categories: readonly FormCategory[];
  /** Where the term was opened from, for the way back. */
  readonly place: VocabularyPlace;
  readonly initial: SaveState;
}) {
  const permalink = termHref(term.id, place, { below: "modifier" });
  const [state, act, pending] = useStep(saveTermStep, initial, permalink);
  const ended = state.view === "retired" || state.view === "refused";
  useEffect(() => {
    // A term found retired, or the change refused, ends the form: its panel's title takes the focus the
    // button had (T51).
    if (ended) document.getElementById("problem-title")?.focus();
  }, [ended]);
  if (state.view === "refused") {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused
          operation="updateStudioVocabularyTerm"
          scope="action"
          roles={state.roles}
          reference={state.reference}
          titleId="problem-title"
          earlier={state.uncertain === true}
        >
          <Link className="secondary-button" href={termHref(term.id, place)} prefetch={false}>
            {t("vocabulary.form.save.backToTerm")}
          </Link>
        </Refused>
      </>
    );
  }
  const title = t("vocabulary.form.save.title", { phrase: term.phrase });
  if (state.view === "retired") {
    return (
      <>
        <PageHead title={title} />
        <StatusPanel tone="neutral" role="status" titleId="problem-title" title={t("vocabulary.retire.doneTitle")}>
          <p>{t("vocabulary.form.save.retired")}</p>
          {state.uncertain === true ? <p className="strong">{t("common.earlier")}</p> : null}
          <Link className="secondary-button" href={termHref(term.id, place)} prefetch={false}>
            {t("vocabulary.form.save.backToTerm")}
          </Link>
        </StatusPanel>
      </>
    );
  }
  return (
    <TermFields
      mode="save"
      title={title}
      categories={categories}
      edited={term}
      place={place}
      state={state}
      act={act}
      pending={pending}
    />
  );
}
