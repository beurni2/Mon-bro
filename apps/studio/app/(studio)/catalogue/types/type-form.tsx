"use client";
// The shop types' forms (studio §6.4, §12; cat §2.1, §3.1): a type's name, the categories and the
// families it presents, changed on ./[id]/modifier; a new type's name and categories (./nouveau). A
// type holds up to 30 categories and 200 families, so each is a group of boxes: the categories by
// their path, the families the type has and those the search found. Each form posts before the page's
// scripts run (`action`), and through them without React's reset (`sendWith`), to ./actions.ts, which
// checks every field. A refusal shows beside its field while the field is as sent; a change that got no
// answer says the type may have been saved, and the next press reads it first (./steps.ts). The form
// sends what it started from (`base-*`, with its version as `If-Match`): after a change made meanwhile,
// it starts again from the type as read then, the other operator's values laid under the fields this
// one didn't touch; the page's address is the form's permalink, so a press before the scripts run finds
// its answer even when the page reads the type at a new version.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { askedBy } from "../../../../src/live-search.ts";
import type { FoundFamily, PickedShopType, ShopTypeFamily, TypeInvalid } from "../../../../src/shop-types.ts";
import { TYPE_NAME_MAX } from "../../../../src/shop-types.ts";
import { t } from "../../../../src/strings.ts";
import { useStep } from "../../../use-step.ts";
import { Facts, Lines } from "../../facts.tsx";
import { Leave } from "../../leave.tsx";
import { PageHead } from "../../head.tsx";
import { useLiveForm } from "../../live-form.tsx";
import { ReasonField } from "../../reason-field.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { sendWith } from "../../send-with.ts";
import { createTypeStep, saveTypeStep } from "./actions.ts";
import { typeHref, TYPES } from "./links.ts";
import type { CreateState, SaveState, TypeProblem } from "./steps.ts";
import { Doing } from "../../../interrupted.tsx";

export interface CategoryChoice {
  readonly id: string;
  readonly path: string;
}

/** The family search's answer, as the page read it: null families when the search failed. */
export interface FoundFamilies {
  readonly q: string;
  readonly families: readonly FoundFamily[] | null;
}

interface Values {
  readonly name: string;
  readonly categoryIds: readonly string[];
  readonly familyIds: readonly string[];
  readonly reason: string;
}

const toggled = (ids: readonly string[], id: string, on: boolean) =>
  on ? (ids.includes(id) ? ids : [...ids, id]) : ids.filter((other) => other !== id);

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

/** Whether a field is still as it was sent, so its refusal still applies. */
function sameField(sent: Values, values: Values, key: keyof Values): boolean {
  const before = sent[key];
  const now = values[key];
  if (typeof before === "string" || typeof now === "string") return before === now;
  return sameList(before, now);
}

/** The words for a refused field. */
function nameWords(why: NonNullable<TypeInvalid["name"]>): string {
  switch (why) {
    case "missing":
      return t("catalog.shopTypes.invalid.nameMissing");
    case "tooLong":
      return t("catalog.shopTypes.invalid.nameTooLong");
    case "taken":
      return t("catalog.shopTypes.invalid.nameTaken");
    default:
      return t("catalog.shopTypes.invalid.nameFormat");
  }
}

/** Takes the focus to what the operator must read after a press: the problem, else the first refused
 * field. The button pressed was disabled while the step ran, so focus would be lost (T51). */
function useFocusAfter(state: { readonly view: string }, problem: boolean, invalid: TypeInvalid | undefined) {
  const shown = useRef<unknown>(null);
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before === null) return;
    // A refusal replaces the form, and the button pressed with it: its title takes the focus.
    const target =
      problem || state.view === "refused"
        ? "problem-title"
        : invalid?.name !== undefined
          ? "field-name"
          : invalid?.categories !== undefined
            ? "categories-legend"
            : invalid?.families !== undefined
              ? "families-legend"
              : invalid?.reason !== undefined
                ? "field-reason"
                : null;
    if (target !== null) document.getElementById(target)?.focus();
  }, [state, problem, invalid]);
}

function NameField({
  value,
  refused,
  onChange,
}: {
  readonly value: string;
  readonly refused: string | null;
  readonly onChange: (value: string) => void;
}) {
  return (
    <div className="fieldbox">
      <label htmlFor="field-name">{t("catalog.shopTypes.name")}</label>
      <input
        id="field-name"
        name="name"
        type="text"
        className={refused === null ? "text-input" : "text-input invalid"}
        value={value}
        maxLength={TYPE_NAME_MAX + 20}
        autoComplete="off"
        aria-invalid={refused !== null}
        aria-describedby="error-name help-name"
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      <p id="error-name" className="field-error">
        {refused}
      </p>
      <p id="help-name" className="secondary">
        {t("catalog.shopTypes.nameHelp")}
      </p>
    </div>
  );
}

/** "Catégories présentées": every category by its path; one the type holds that isn't listed any more
 * stays, by its id, so a save never drops it unseen. */
function CategoriesField({
  categories,
  checked,
  refused,
  onToggle,
}: {
  readonly categories: readonly CategoryChoice[];
  readonly checked: readonly string[];
  readonly refused: string | null;
  readonly onToggle: (id: string, on: boolean) => void;
}) {
  const unknown = checked.filter((id) => !categories.some((category) => category.id === id));
  const choices = [
    ...categories,
    ...unknown.map((id) => ({ id, path: t("catalog.shopTypes.unknownCategory", { id }) })),
  ];
  return (
    <fieldset className="choices" aria-describedby="categories-error categories-help">
      <legend id="categories-legend" tabIndex={-1}>
        {t("catalog.shopTypes.categories")}
      </legend>
      {choices.map((category) => (
        <label key={category.id} className="choice">
          <input
            type="checkbox"
            name="category"
            value={category.id}
            checked={checked.includes(category.id)}
            onChange={(event) => {
              onToggle(category.id, event.target.checked);
            }}
          />
          <span>{category.path}</span>
        </label>
      ))}
      <p id="categories-error" className="field-error">
        {refused}
      </p>
      <p id="categories-help" className="secondary">
        {t("catalog.shopTypes.categoriesHelp")}
      </p>
    </fieldset>
  );
}

function FamilyBox({
  family,
  checked,
  onToggle,
}: {
  readonly family: ShopTypeFamily | FoundFamily;
  readonly checked: boolean;
  readonly onToggle: (family: ShopTypeFamily | FoundFamily, on: boolean) => void;
}) {
  return (
    <label className="choice">
      <input
        type="checkbox"
        name="family"
        value={family.id}
        checked={checked}
        onChange={(event) => {
          onToggle(family, event.target.checked);
        }}
      />
      <span>
        {"draft" in family && family.draft ? t("catalog.shopTypes.draftFamily", { title: family.title }) : family.title}
      </span>
    </label>
  );
}

function ProblemPanel({
  problem,
  doubt,
  categories,
}: {
  readonly problem: TypeProblem;
  readonly doubt: boolean;
  readonly categories: readonly CategoryChoice[];
}) {
  const maybe = doubt ? <p className="strong">{t("catalog.shopTypes.maybeOwn")}</p> : null;
  switch (problem.kind) {
    case "unreachable":
      return (
        <StatusPanel tone="neutral" title={t("catalog.shopTypes.unknownTitle")} role="alert" titleId="problem-title">
          <p>{t("catalog.shopTypes.saveUnknown")}</p>
        </StatusPanel>
      );
    case "refused":
      return (
        <StatusPanel
          tone="critical"
          title={t(doubt ? "review.notTakenTitle" : "catalog.shopTypes.failedTitle")}
          role="alert"
          titleId="problem-title"
        >
          {maybe ?? <p>{t("common.unchangedRefused")}</p>}
          {problem.reference === null ? null : (
            <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
          )}
        </StatusPanel>
      );
    case "unchanged":
      return (
        <StatusPanel tone="neutral" title={t("catalog.shopTypes.unchangedTitle")} role="status" titleId="problem-title">
          <p>{t("catalog.shopTypes.unchanged")}</p>
        </StatusPanel>
      );
    case "gone":
      return (
        <StatusPanel tone="critical" title={t("catalog.shopTypes.goneTitle")} role="alert" titleId="problem-title">
          <p>{t("catalog.shopTypes.gone")}</p>
          <Link className="link-button" href={TYPES} prefetch={false}>
            {t("catalog.shopTypes.back")}
          </Link>
        </StatusPanel>
      );
    case "changed": {
      const none = [t("catalog.shopTypes.changedNone")];
      const { current } = problem;
      return (
        <StatusPanel
          tone={doubt ? "neutral" : "critical"}
          title={t("catalog.shopTypes.changedTitle")}
          role="alert"
          titleId="problem-title"
        >
          <p>{t("catalog.shopTypes.changed")}</p>
          <section className="stack" aria-labelledby="now-title">
            <h3 id="now-title">{t("catalog.shopTypes.changedNow")}</h3>
            <Facts
              facts={[
                { label: t("catalog.shopTypes.name"), value: current.name },
                {
                  label: t("catalog.shopTypes.colCategories"),
                  value: (
                    <Lines
                      lines={
                        current.categoryIds.length === 0
                          ? none
                          : current.categoryIds.map(
                              (id) =>
                                categories.find((category) => category.id === id)?.path ??
                                t("catalog.shopTypes.unknownCategory", { id }),
                            )
                      }
                    />
                  ),
                },
                {
                  label: t("catalog.shopTypes.families"),
                  value: (
                    <Lines
                      lines={
                        current.families.length === 0
                          ? [t("catalog.shopTypes.noneFamily")]
                          : current.families.map((family) => family.title)
                      }
                    />
                  ),
                },
              ]}
            />
          </section>
          {maybe}
        </StatusPanel>
      );
    }
    case "doubtChanged":
      return (
        <StatusPanel tone="neutral" title={t("catalog.shopTypes.unknownTitle")} role="alert" titleId="problem-title">
          <p>{t("catalog.shopTypes.doubtChanged")}</p>
          <Link className="link-button" href={TYPES} prefetch={false}>
            {t("catalog.shopTypes.back")}
          </Link>
        </StatusPanel>
      );
  }
}

/** What the form started from: the type as the page read it, or as read again after a change made
 * meanwhile. Its version goes as `If-Match`; its fields go back with the form (`base-*`), so the next
 * change made meanwhile is laid under the fields the operator didn't touch (./steps.ts `moved`). */
interface Base {
  readonly version: number;
  readonly name: string;
  readonly categoryIds: readonly string[];
  readonly families: readonly ShopTypeFamily[];
}

type Family = ShopTypeFamily | FoundFamily;

/** The families ticked that the base doesn't hold, by title: found by a search, or kept from one. */
function addedOf(familyIds: readonly string[], base: Base, known: readonly (readonly Family[])[]): readonly Family[] {
  const onBase = new Set(base.families.map((family) => family.id));
  return familyIds
    .filter((id) => !onBase.has(id))
    .map(
      (id) =>
        known.flat().find((family) => family.id === id) ?? {
          id,
          title: t("catalog.shopTypes.unknownFamily", { id }),
        },
    );
}

/** A type's name, categories, families and the reason. The page keys it by the type's id and version,
 * so a save that went through starts it again from the type as saved. */
export function EditTypeForm({
  type,
  categories,
  found,
  initial,
  permalink,
}: {
  readonly type: PickedShopType;
  readonly categories: readonly CategoryChoice[];
  readonly found: FoundFamilies | null;
  readonly initial: SaveState;
  /** The page's address: a press before the scripts run posts there, and its answer finds this form
   * by it, even when the page then reads the type at another version. */
  readonly permalink: string;
}) {
  const [state, act, pending] = useStep(saveTypeStep, initial, permalink);
  // What was typed, when the page is the answer to a press before its scripts ran; read at the start.
  const typed = state.view === "form" ? state.typed : undefined;
  const [base, setBase] = useState<Base>(() => ({
    version: type.version,
    name: type.name,
    categoryIds: type.categoryIds,
    families: type.families,
  }));
  const [values, setValues] = useState<Values>(() => ({
    name: typed?.name ?? type.name,
    categoryIds: typed?.categoryIds ?? type.categoryIds,
    familyIds: typed?.familyIds ?? type.families.map((family) => family.id),
    reason: typed?.reason ?? "",
  }));
  const [added, setAdded] = useState<readonly Family[]>(() =>
    addedOf(typed?.familyIds ?? [], base, [found?.families ?? []]),
  );
  // The form as last sent, so a refusal shows only while its field is as sent; a page answered before
  // the scripts ran was sent as typed.
  const [sent, setSent] = useState<Values | null>(() => (typed === undefined ? null : { ...typed }));
  const [touched, setTouched] = useState(false);
  // A change made meanwhile (./steps.ts `moved`): the form now starts from the type as read again, and
  // shows what the step laid under the fields the operator didn't touch.
  const [answered, setAnswered] = useState(state);
  if (answered !== state) {
    setAnswered(state);
    if (state.view === "form" && state.problem?.kind === "changed" && state.version !== undefined) {
      const next: Base = { version: state.version, ...state.problem.current };
      const form = state.typed ?? values;
      setBase(next);
      setValues({ ...form, reason: values.reason });
      setAdded(addedOf(form.familyIds, next, [added, base.families, found?.families ?? []]));
    }
  }
  const invalid = state.view === "form" ? state.invalid : undefined;
  useFocusAfter(state, state.view === "form" && state.problem !== undefined, invalid);
  const onBase = new Set(base.families.map((family) => family.id));
  // A family found stays where it was found while ticked, so the focus stays on its box (T51); one
  // ticked in an earlier search joins the type's families.
  const results = (found?.families ?? []).filter((family) => !onBase.has(family.id));
  // The family search is a form of its own, whose field stands among the families: it changes the
  // address without drawing the type's form again.
  const here = `${typeHref(type.id)}/modifier`;
  const nothing =
    found === null
      ? null
      : found.families === null
        ? t("catalog.shopTypes.searchUnavailable")
        : results.length === 0
          ? t("catalog.shopTypes.foundNone", { q: found.q })
          : null;
  const {
    form: familySearch,
    drawn,
    status: searchStatus,
  } = useLiveForm({
    action: here,
    shown: askedBy([["famille", found?.q ?? ""]]),
    says: nothing,
    held: pending,
  });

  if (state.view === "refused") {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused
          operation="updateShopType"
          scope="action"
          roles={state.roles}
          reference={state.reference}
          titleId="problem-title"
          earlier={state.uncertain === true}
        >
          <Link className="secondary-button" href={TYPES} prefetch={false}>
            {t("catalog.shopTypes.back")}
          </Link>
        </Refused>
      </>
    );
  }
  const asSent = (key: keyof Values) => sent === null || sameField(sent, values, key);
  const nameRefused = invalid?.name !== undefined && asSent("name") ? nameWords(invalid.name) : null;
  const categoriesRefused =
    invalid?.categories !== undefined && asSent("categoryIds")
      ? t(`catalog.shopTypes.invalid.categories${invalid.categories === "tooMany" ? "TooMany" : "Refused"}`)
      : null;
  const familiesRefused =
    invalid?.families !== undefined && asSent("familyIds")
      ? t(`catalog.shopTypes.invalid.families${invalid.families === "tooMany" ? "TooMany" : "Refused"}`)
      : null;
  const reasonInvalid = (touched && values.reason.trim() === "") || (invalid?.reason !== undefined && asSent("reason"));
  const doubt = state.unanswered === true;
  const shown = [...base.families, ...added.filter((family) => !results.some((other) => other.id === family.id))];
  const toggleFamily = (family: Family, on: boolean) => {
    setValues((before) => ({ ...before, familyIds: toggled(before.familyIds, family.id, on) }));
    if (!onBase.has(family.id) && on) setAdded((before) => [...before.filter((x) => x.id !== family.id), family]);
  };
  return (
    <>
      <PageHead title={t("catalog.shopTypes.editTitle", { name: base.name })} />
      <form ref={familySearch} id="family-search" method="get" action={here} role="search" hidden />
      <form
        action={act}
        onSubmit={(event) => {
          setSent(values);
          sendWith(act)(event);
        }}
        className="edit-form"
        noValidate
      >
        <input type="hidden" name="type" value={type.id} />
        <input type="hidden" name="version" value={String(base.version)} />
        <input type="hidden" name="base-name" value={base.name} />
        {base.categoryIds.map((id) => (
          <input key={`c-${id}`} type="hidden" name="base-category" value={id} />
        ))}
        {base.families.map((family) => (
          <input key={`f-${family.id}`} type="hidden" name="base-family" value={family.id} />
        ))}
        {state.problem === undefined ? null : (
          <ProblemPanel problem={state.problem} doubt={doubt} categories={categories} />
        )}
        {state.problem === undefined && doubt ? (
          <p className="strong" role="status">
            {t(invalid === undefined ? "catalog.shopTypes.saveUnknown" : "common.earlier")}
          </p>
        ) : null}
        {invalid === undefined ? null : (
          <p className="strong" role="status">
            {t(doubt ? "common.fixFields" : "catalog.shopTypes.fixFields")}
          </p>
        )}
        <NameField
          value={values.name}
          refused={nameRefused}
          onChange={(name) => {
            setValues((before) => ({ ...before, name }));
          }}
        />
        <CategoriesField
          categories={categories}
          checked={values.categoryIds}
          refused={categoriesRefused}
          onToggle={(id, on) => {
            setValues((before) => ({ ...before, categoryIds: toggled(before.categoryIds, id, on) }));
          }}
        />
        <fieldset className="choices" aria-describedby="families-error families-help">
          <legend id="families-legend" tabIndex={-1}>
            {t("catalog.shopTypes.families")}
          </legend>
          <p id="families-help" className="secondary">
            {t("catalog.shopTypes.familiesHelp")}
          </p>
          {shown.length === 0 ? <p>{t("catalog.shopTypes.noFamily")}</p> : null}
          {shown.map((family) => (
            <FamilyBox
              key={family.id}
              family={family}
              checked={values.familyIds.includes(family.id)}
              onToggle={toggleFamily}
            />
          ))}
          <p id="families-error" className="field-error">
            {familiesRefused}
          </p>
        </fieldset>
        <div className="stack">
          <div className="filters" role="search">
            <div className="filter filter-search">
              <label htmlFor="family-q" className="label">
                {t("catalog.shopTypes.searchLabel")}
              </label>
              <input
                key={drawn}
                id="family-q"
                form="family-search"
                name="famille"
                type="search"
                className="text-input"
                maxLength={100}
                defaultValue={found?.q ?? ""}
              />
            </div>
            {searchStatus}
          </div>
          {found === null ? null : (
            <fieldset className="choices">
              <legend>{t("catalog.shopTypes.foundLegend", { q: found.q })}</legend>
              {nothing !== null ? (
                <p>{nothing}</p>
              ) : (
                results.map((family) => (
                  <FamilyBox
                    key={family.id}
                    family={family}
                    checked={values.familyIds.includes(family.id)}
                    onToggle={toggleFamily}
                  />
                ))
              )}
            </fieldset>
          )}
        </div>
        <TypeReason
          value={values.reason}
          invalid={reasonInvalid}
          onChange={(reason) => {
            setValues((before) => ({ ...before, reason }));
          }}
          onLeft={() => {
            setTouched(true);
          }}
        />
        <div className="actions-row">
          <button type="submit" className="primary" disabled={pending}>
            <Doing pending={pending} busy={t("catalog.shopTypes.saving")}>
              {t("catalog.shopTypes.save")}
            </Doing>
          </button>
          <Leave href={typeHref(type.id)} pending={pending} words={doubt ? t("catalog.shopTypes.toType") : null} />
        </div>
      </form>
    </>
  );
}

function TypeReason({
  value,
  invalid,
  onChange,
  onLeft,
}: {
  readonly value: string;
  readonly invalid: boolean;
  readonly onChange: (value: string) => void;
  readonly onLeft: () => void;
}) {
  return (
    <div className="stack">
      <ReasonField
        label={t("catalog.shopTypes.reason")}
        help={t("catalog.shopTypes.reasonHelp")}
        missing={t("catalog.shopTypes.invalid.reasonMissing")}
        value={value}
        required
        invalid={invalid}
        onChange={onChange}
        onBlur={onLeft}
      />
    </div>
  );
}

/** A new type: its name, its categories and the reason; its families are added on its page. */
export function NewTypeForm({
  categories,
  initial,
}: {
  readonly categories: readonly CategoryChoice[];
  readonly initial: CreateState;
}) {
  const [state, act, pending] = useStep(createTypeStep, initial);
  // What was typed, when the page is the answer to a press before its scripts ran; read at the start.
  const typed = state.view === "form" ? state.typed : undefined;
  const [values, setValues] = useState<Values>(() => ({
    name: typed?.name ?? "",
    categoryIds: typed?.categoryIds ?? [],
    familyIds: [],
    reason: typed?.reason ?? "",
  }));
  // A page answered before the scripts ran was sent as typed.
  const [sent, setSent] = useState<Values | null>(() => (typed === undefined ? null : { ...typed, familyIds: [] }));
  const [touched, setTouched] = useState(false);
  const invalid = state.view === "form" ? state.invalid : undefined;
  useFocusAfter(state, state.view === "form" && state.problem !== undefined, invalid);

  if (state.view === "refused") {
    return (
      <Refused
        operation="createShopType"
        scope="action"
        roles={state.roles}
        reference={state.reference}
        titleId="problem-title"
        earlier={state.uncertain === true}
      >
        <Link className="secondary-button" href={TYPES} prefetch={false}>
          {t("catalog.shopTypes.back")}
        </Link>
      </Refused>
    );
  }
  const asSent = (key: keyof Values) => sent === null || sameField(sent, values, key);
  const nameRefused = invalid?.name !== undefined && asSent("name") ? nameWords(invalid.name) : null;
  const categoriesRefused =
    invalid?.categories !== undefined && asSent("categoryIds")
      ? t(`catalog.shopTypes.invalid.categories${invalid.categories === "tooMany" ? "TooMany" : "Refused"}`)
      : null;
  const reasonInvalid = (touched && values.reason.trim() === "") || (invalid?.reason !== undefined && asSent("reason"));
  const doubt = state.unanswered !== undefined;
  return (
    <form
      action={act}
      onSubmit={(event) => {
        setSent(values);
        sendWith(act)(event);
      }}
      className="edit-form"
      noValidate
    >
      {state.problem === undefined ? null : state.problem.kind === "unreachable" ? (
        <StatusPanel tone="neutral" title={t("catalog.shopTypes.unknownTitle")} role="alert" titleId="problem-title">
          <p>{t("catalog.shopTypes.createUnknown")}</p>
        </StatusPanel>
      ) : (
        <ProblemPanel
          problem={state.problem}
          doubt={doubt && state.problem.kind === "refused"}
          categories={categories}
        />
      )}
      {doubt &&
      state.problem?.kind !== "unreachable" &&
      state.problem?.kind !== "doubtChanged" &&
      state.problem?.kind !== "refused" ? (
        <p className="strong" role="status">
          {t(invalid === undefined ? "catalog.shopTypes.createUnknown" : "catalog.shopTypes.doubtChanged")}
        </p>
      ) : null}
      {invalid === undefined ? null : (
        <p className="strong" role="status">
          {t(doubt ? "common.fixFields" : "catalog.shopTypes.fixFields")}
        </p>
      )}
      <NameField
        value={values.name}
        refused={nameRefused}
        onChange={(name) => {
          setValues((before) => ({ ...before, name }));
        }}
      />
      <CategoriesField
        categories={categories}
        checked={values.categoryIds}
        refused={categoriesRefused}
        onToggle={(id, on) => {
          setValues((before) => ({ ...before, categoryIds: toggled(before.categoryIds, id, on) }));
        }}
      />
      <TypeReason
        value={values.reason}
        invalid={reasonInvalid}
        onChange={(reason) => {
          setValues((before) => ({ ...before, reason }));
        }}
        onLeft={() => {
          setTouched(true);
        }}
      />
      <div className="actions-row">
        <button type="submit" className="primary" disabled={pending}>
          <Doing pending={pending} busy={t("catalog.shopTypes.creating")}>
            {t("catalog.shopTypes.newButton")}
          </Doing>
        </button>
        <Leave href={TYPES} pending={pending} words={doubt ? t("catalog.shopTypes.back") : null} />
      </div>
    </form>
  );
}
