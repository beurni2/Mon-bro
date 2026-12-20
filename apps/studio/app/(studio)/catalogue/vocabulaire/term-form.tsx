"use client";
// S02 / Vocabulaire / Nouveau terme and Modifier's form (handoff 4's F20 and F21; ai §17; ADR-041; T51,
// T54, T68), from F20's frame: "Terme local", "Type" and what the term stands for in one card; beside
// it "Motif", "Créer le terme" (or "Enregistrer") and "Annuler", the access, and F20's note that the
// server checks clashes and references. What the term stands for follows its kind: "Terme du
// catalogue" (a category) for a synonym; a category, one of its published schema's attributes and the
// value for a value's synonym; two to five categories, as boxes, for a phrase to clarify. A term's kind
// doesn't change (the contract's), so the change form shows it as text.
// A refusal shows at its field while the field is as sent, as F21 does, with the page's title "Corriger
// le terme" and how many fields were refused; a phrase another term holds names that term and links to
// it. F21's "Terme non enregistré" panel says the API refused the send, and nothing changed unless an
// earlier send is in doubt. A change's form sends back what it started from (`base-*`), so a change
// made meanwhile is laid under the fields the operator didn't touch; the form then starts from the term
// as read again. The form posts before the page's scripts run (`action`), and through them
// without React's reset (`sendWith`), to ./term-actions.ts, which checks every field (./term-steps.ts).
// Focus moves, after a press, to the problem's title or to the first refused field: the button pressed
// was disabled while the step ran, so focus would otherwise be lost (T51).
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";

import type { StudioRole } from "../../../../src/roles.ts";
import { t, type StringKey } from "../../../../src/strings.ts";
import {
  attributeOf,
  CLARIFY_MAX,
  CLARIFY_MIN,
  FIELDS,
  PHRASE_MAX,
  refusedWords,
  takenWords,
  type FormAttribute,
  type FormCategory,
  type Holder,
  type TermField,
  type TermInvalid,
  type TermStart,
  type TermTyped,
} from "../../../../src/term-form.ts";
import { KINDS, kindWords, termHref, type VocabularyKind } from "../../../../src/vocabulary.ts";
import { Icon } from "../../../icons.tsx";
import { AccessCard } from "../../access.tsx";
import { PageHead } from "../../head.tsx";
import { ReasonField } from "../../reason-field.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { sendWith } from "../produits/[id]/flow.tsx";
import { createTermStep, saveTermStep } from "./term-actions.ts";
import type { CreateState, SaveState, TermProblem } from "./term-steps.ts";

const LIST = "/catalogue/vocabulaire";

/** The page's head, from its server: where it is and the environment's badge. */
export interface Head {
  readonly section: string;
  readonly badge: string | null;
}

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

/** A field's label, control, help and the words of its refusal. */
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
      <label htmlFor={id} className="card-lead">
        {label}
      </label>
      {children}
      {help === undefined ? null : (
        <p id={`${id}-help`} className="secondary">
          {help}
        </p>
      )}
      <p id={`${id}-error`} className="field-error">
        {refused}
      </p>
    </div>
  );
}

const describedBy = (id: string, help: boolean) => (help ? `${id}-help ${id}-error` : `${id}-error`);

function CategorySelect({
  label,
  categories,
  named,
  value,
  refused,
  onChange,
}: {
  readonly label: string;
  readonly categories: readonly FormCategory[];
  readonly named: readonly NamedCategory[];
  readonly value: string;
  readonly refused: string | undefined;
  readonly onChange: (value: string) => void;
}) {
  const kept = named.find((category) => category.id === value && !categories.some((other) => other.id === value));
  return (
    <FieldBox id="field-category" label={label} refused={refused}>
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
        label={t("vocabulary.form.valueCategory")}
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
    <fieldset className="choices" aria-describedby="categories-help categories-error">
      <legend id="categories-legend" className="card-lead">
        {t("vocabulary.form.categories")}
      </legend>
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

/** How the last send ended, above the reason. */
function ProblemPanel({
  problem,
  mode,
  doubt,
  termId,
}: {
  readonly problem: TermProblem;
  readonly mode: "create" | "save";
  readonly doubt: boolean;
  readonly termId: string | null;
}) {
  const maybe = doubt ? <p className="strong">{t(`vocabulary.form.${mode}.maybeDone`)}</p> : null;
  const panel = (
    tone: "critical" | "neutral",
    title: StringKey,
    body: ReactNode,
    role: "alert" | "status" = "alert",
  ) => (
    <StatusPanel tone={tone} title={t(title)} role={role} titleId="problem-title" level={2}>
      {body}
    </StatusPanel>
  );
  switch (problem.kind) {
    case "fields":
      return panel(
        "critical",
        "vocabulary.form.notSavedTitle",
        <>
          <p>{t(doubt ? "vocabulary.form.fieldsRefusedDoubt" : "vocabulary.form.fieldsRefused")}</p>
          {maybe}
        </>,
      );
    case "unreachable":
      return panel("critical", `vocabulary.form.${mode}.unknownTitle`, <p>{t(`vocabulary.form.${mode}.unknown`)}</p>);
    case "unread":
      return panel(
        "critical",
        "vocabulary.term.unavailableTitle",
        <>
          <p>{t("vocabulary.form.save.unread")}</p>
          <p className="secondary">{t("common.help")}</p>
        </>,
      );
    case "refused":
      return panel(
        "critical",
        "vocabulary.form.notSavedTitle",
        <>
          {/* With an attempt still in doubt, nothing says it wasn't made. */}
          <p>{t(doubt ? "common.notTaken" : "common.unchangedRefused")}</p>
          {problem.reference === null ? null : (
            <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          {maybe}
        </>,
      );
    case "doubtChanged":
      return panel(
        "critical",
        "vocabulary.form.create.doubtChangedTitle",
        <>
          <p>{t("vocabulary.form.create.doubtChanged")}</p>
          <Link className="link-button" href={LIST} prefetch={false}>
            {t("vocabulary.term.back")}
          </Link>
        </>,
      );
    case "unchanged":
      return panel(
        "neutral",
        "vocabulary.form.save.unchangedTitle",
        <p>{t("vocabulary.form.save.unchanged")}</p>,
        "status",
      );
    case "gone":
      return panel(
        "critical",
        "vocabulary.term.notFoundTitle",
        <>
          <p>{t("vocabulary.term.notFound")}</p>
          <Link className="link-button" href={LIST} prefetch={false}>
            {t("vocabulary.term.back")}
          </Link>
        </>,
      );
    case "changed":
      return panel(
        "critical",
        "vocabulary.form.save.changedTitle",
        <>
          <p>
            {t("vocabulary.form.save.changed", {
              phrase: problem.current.phrase,
              catalog: problem.current.catalog,
              version: String(problem.current.version),
            })}
          </p>
          <p>{t("vocabulary.form.save.changedNext")}</p>
          {termId === null ? null : (
            <Link className="link-button" href={termHref(termId)} prefetch={false}>
              {t("vocabulary.form.save.seeTerm")}
            </Link>
          )}
          {maybe}
        </>,
      );
  }
}

/** The form both pages share: the term's fields in one card, the reason and the send beside them. */
function TermFields({
  mode,
  head,
  sections,
  title,
  categories,
  edited,
  state,
  act,
  pending,
  roles,
}: {
  readonly mode: "create" | "save";
  readonly head: Head;
  readonly sections: ReactNode;
  readonly title: string;
  readonly categories: readonly FormCategory[];
  readonly edited: EditedTerm | null;
  readonly state: Extract<CreateState | SaveState, { view: "form" }>;
  readonly act: (form: FormData) => void;
  readonly pending: boolean;
  readonly roles: readonly StudioRole[] | null;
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
  if (answered !== state) {
    setAnswered(state);
    if (state.problem?.kind === "changed") {
      setStart(state.problem.current);
      setValues({ ...(state.typed ?? values), reason: values.reason });
    }
  }
  const refused = refusalsOf(state.invalid, state.holder, sent, values);
  useFocusAfter(state, state.problem !== undefined, refused);
  const change = (next: Partial<TermTyped>) => {
    setValues((now) => ({ ...now, ...next }));
  };
  // Every category the term named, as first read or since, by name.
  const named = [...(start?.categories ?? []), ...(edited?.categories ?? [])];
  const kind = edited?.kind ?? KINDS.find((one) => one === values.kind) ?? "category";
  const anyRefused = FIELDS.some((field) => refused[field] !== undefined);
  const reasonInvalid = (touched && values.reason.trim() === "") || refused.reason !== undefined;
  const doubt = state.unanswered !== undefined;
  const holder = state.holder;
  const operation = mode === "create" ? "createStudioVocabularyTerm" : "updateStudioVocabularyTerm";
  // The term as the form starts from it: its phrase and the version the next change sends as If-Match.
  const sub =
    start === null ? null : t("vocabulary.form.save.sub", { phrase: start.phrase, version: String(start.version) });
  return (
    <>
      <PageHead {...head} title={anyRefused ? t("vocabulary.form.fixTitle") : title}>
        {anyRefused ? (
          <p className="secondary">{refusedWords(FIELDS.filter((field) => refused[field] !== undefined).length)}</p>
        ) : sub === null ? null : (
          <p className="secondary">{sub}</p>
        )}
      </PageHead>
      {sections}
      <form
        action={act}
        onSubmit={(event) => {
          setSent(values);
          sendWith(act)(event);
        }}
        className="recordgrid"
        aria-label={title}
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
          </>
        )}
        <section className="card stack" aria-labelledby="term-fields">
          <h2 id="term-fields" className="visually-hidden">
            {t("vocabulary.form.fieldsTitle")}
          </h2>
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
              placeholder={t("vocabulary.form.phrasePlaceholder")}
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
              <p className="card-lead">{t("vocabulary.form.kind")}</p>
              <p id="field-kind" tabIndex={-1}>
                {kindWords(edited.kind)}
              </p>
              <p className="secondary">{t("vocabulary.form.kindKept")}</p>
              <p className="field-error">{refused.kind}</p>
            </div>
          )}
          {kind === "category" ? (
            <CategorySelect
              label={t("vocabulary.form.category")}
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
        </section>
        <div className="stack">
          {state.problem === undefined ? null : (
            <ProblemPanel problem={state.problem} mode={mode} doubt={doubt} termId={edited?.id ?? null} />
          )}
          <section className="card stack" aria-labelledby="term-send">
            <h2 id="term-send" className="visually-hidden">
              {t(`vocabulary.form.${mode}.sendTitle`)}
            </h2>
            <div className="decision">
              <ReasonField
                label={t("vocabulary.form.reason")}
                help={t("vocabulary.form.reasonHelp")}
                missing={t("vocabulary.form.invalid.reasonMissing")}
                placeholder={t("vocabulary.form.reasonPlaceholder")}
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
            {/* Said once: the problem's panel says it for these. */}
            {doubt && !["unreachable", "fields", "refused", "changed"].includes(state.problem?.kind ?? "") ? (
              <p className="strong" role="status">
                {t(`vocabulary.form.${mode}.maybeDone`)}
              </p>
            ) : null}
            <button type="submit" className="primary wide-button" disabled={pending || state.problem?.kind === "gone"}>
              {pending ? t(`vocabulary.form.${mode}.sending`) : t(`vocabulary.form.${mode}.submit`)}
            </button>
            <Link
              className="link-button centred-link"
              href={edited === null ? LIST : termHref(edited.id)}
              prefetch={false}
            >
              {t("vocabulary.form.cancel")}
            </Link>
          </section>
          <AccessCard operation={operation} roles={roles} />
          <section className="panel status neutral with-icon">
            <Icon name="info" />
            <p>{t(`vocabulary.form.${mode}.note`)}</p>
          </section>
        </div>
      </form>
    </>
  );
}

/** F20: a new term. */
export function NewTermForm({
  head,
  sections,
  categories,
  roles,
  initial,
}: {
  readonly head: Head;
  readonly sections: ReactNode;
  readonly categories: readonly FormCategory[];
  readonly roles: readonly StudioRole[] | null;
  readonly initial: CreateState;
}) {
  const [state, act, pending] = useActionState(createTermStep, initial, `${LIST}/nouveau`);
  const refusedNow = state.view === "refused";
  useEffect(() => {
    // The refusal replaces the form: its title takes the focus the button had (T51).
    if (refusedNow) document.getElementById("problem-title")?.focus();
  }, [refusedNow]);
  if (state.view === "refused") {
    return (
      <>
        <PageHead {...head} title={t("refused.title")} />
        <Refused
          operation="createStudioVocabularyTerm"
          scope="action"
          roles={state.roles}
          reference={state.reference}
          titleId="problem-title"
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
      head={head}
      sections={sections}
      title={t("vocabulary.form.create.title")}
      categories={categories}
      edited={null}
      state={state}
      act={act}
      pending={pending}
      roles={roles}
    />
  );
}

/** A term changed: the same fields, its kind kept. */
export function EditTermForm({
  head,
  sections,
  term,
  categories,
  roles,
  initial,
}: {
  readonly head: Head;
  readonly sections: ReactNode;
  readonly term: EditedTerm;
  readonly categories: readonly FormCategory[];
  readonly roles: readonly StudioRole[] | null;
  readonly initial: SaveState;
}) {
  const permalink = `${termHref(term.id)}/modifier`;
  const [state, act, pending] = useActionState(saveTermStep, initial, permalink);
  const ended = state.view === "retired" || state.view === "refused";
  useEffect(() => {
    // A term found retired, or the change refused, ends the form: its panel's title takes the focus the
    // button had (T51).
    if (ended) document.getElementById("problem-title")?.focus();
  }, [ended]);
  if (state.view === "refused") {
    return (
      <>
        <PageHead {...head} title={t("refused.title")} />
        <Refused
          operation="updateStudioVocabularyTerm"
          scope="action"
          roles={state.roles}
          reference={state.reference}
          titleId="problem-title"
        >
          <Link className="secondary-button" href={termHref(term.id)} prefetch={false}>
            {t("vocabulary.form.save.backToTerm")}
          </Link>
        </Refused>
      </>
    );
  }
  if (state.view === "retired") {
    return (
      <>
        <PageHead {...head} title={t("vocabulary.form.save.title")} />
        {sections}
        <StatusPanel tone="neutral" role="status" titleId="problem-title" title={t("vocabulary.term.retiredTitle")}>
          <p>{t("vocabulary.form.save.retired")}</p>
          <Link className="link-button" href={termHref(term.id)} prefetch={false}>
            {t("vocabulary.form.save.backToTerm")}
            <Icon name="chevron" />
          </Link>
        </StatusPanel>
      </>
    );
  }
  return (
    <TermFields
      mode="save"
      head={head}
      sections={sections}
      title={t("vocabulary.form.save.title")}
      categories={categories}
      edited={term}
      state={state}
      act={act}
      pending={pending}
      roles={roles}
    />
  );
}
