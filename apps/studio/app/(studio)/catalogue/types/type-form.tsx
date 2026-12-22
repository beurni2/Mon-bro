"use client";
// F24's forms (handoff 3; cat §2.1, §3.1): a shop type's associations, changed on its page ("Catégories
// présentées", "Familles présentées", "Motif", "Enregistrer ces associations"), and a new type's name
// and categories (./nouveau). F24 draws one category and one family field; a type holds up to 30 and
// 200, so each is a group of boxes, the categories by their path, the families the type shows and
// those the page's search found (a known difference, design/reference/INVENTORY.md). Each form posts
// before the page's scripts run (`action`), and through them without React's reset (`sendWith`), to
// ./actions.ts, which checks every field. A refusal shows beside its field while the field is as
// sent; a change that got no answer says the type may have been saved, and the next press reads it
// first (./steps.ts). The form sends what it started from (`base-*`, with its version as `If-Match`):
// after a change made meanwhile, it starts again from the type as read then, the other operator's
// values laid under the fields this one didn't touch; the page's address is the form's permalink, so
// a press before the scripts run finds its answer even when the page reads the type at a new version.
// Built from components (T50).
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";

import type { FoundFamily, PickedShopType, ShopTypeFamily, TypeInvalid } from "../../../../src/shop-types.ts";
import { TYPE_NAME_MAX } from "../../../../src/shop-types.ts";
import { t } from "../../../../src/strings.ts";
import { ReasonField } from "../../reason-field.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { sendWith } from "../produits/[id]/flow.tsx";
import { createTypeStep, saveTypeStep } from "./actions.ts";
import type { CreateState, SaveState, TypeProblem } from "./steps.ts";
import { TypeNote } from "./type-note.tsx";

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
function useFocusAfter(state: unknown, problem: boolean, invalid: TypeInvalid | undefined) {
  const shown = useRef<unknown>(null);
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before === null) return;
    const target = problem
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
      <label htmlFor="field-name" className="card-lead">
        {t("catalog.shopTypes.name")}
      </label>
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
      <legend id="categories-legend" className="card-lead" tabIndex={-1}>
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
        <StatusPanel
          tone="critical"
          icon="clock"
          title={t("catalog.shopTypes.unknownTitle")}
          role="alert"
          titleId="problem-title"
          level={3}
        >
          <p>{t("catalog.shopTypes.saveUnknown")}</p>
        </StatusPanel>
      );
    case "refused":
      return (
        <StatusPanel
          tone="critical"
          icon="warning"
          title={t("catalog.shopTypes.failedTitle")}
          role="alert"
          titleId="problem-title"
          level={3}
        >
          <p>{t(doubt ? "common.notTaken" : "common.unchangedRefused")}</p>
          {problem.reference === null ? null : (
            <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
          )}
          {maybe}
        </StatusPanel>
      );
    case "unchanged":
      return (
        <StatusPanel
          tone="neutral"
          icon="info"
          title={t("catalog.shopTypes.unchangedTitle")}
          role="status"
          titleId="problem-title"
          level={3}
        >
          <p>{t("catalog.shopTypes.unchanged")}</p>
        </StatusPanel>
      );
    case "gone":
      return (
        <StatusPanel
          tone="critical"
          icon="warning"
          title={t("catalog.shopTypes.goneTitle")}
          role="alert"
          titleId="problem-title"
          level={3}
        >
          <p>{t("catalog.shopTypes.gone")}</p>
          <Link className="link-button" href="/catalogue/types" prefetch={false}>
            {t("catalog.shopTypes.back")}
          </Link>
        </StatusPanel>
      );
    case "changed": {
      const none = t("catalog.shopTypes.changedNone");
      const { current } = problem;
      return (
        <StatusPanel
          tone="critical"
          icon="warning"
          title={t("catalog.shopTypes.changedTitle")}
          role="alert"
          titleId="problem-title"
          level={3}
        >
          <p>{t("catalog.shopTypes.changed")}</p>
          <ul className="plain-list">
            <li>{t("catalog.shopTypes.changedName", { name: current.name })}</li>
            <li>
              {t("catalog.shopTypes.changedCategories", {
                list:
                  current.categoryIds.length === 0
                    ? none
                    : current.categoryIds
                        .map(
                          (id) =>
                            categories.find((category) => category.id === id)?.path ??
                            t("catalog.shopTypes.unknownCategory", { id }),
                        )
                        .join(", "),
              })}
            </li>
            <li>
              {t("catalog.shopTypes.changedFamilies", {
                list: current.families.length === 0 ? none : current.families.map((family) => family.title).join(", "),
              })}
            </li>
          </ul>
          {maybe}
        </StatusPanel>
      );
    }
    case "doubtChanged":
      return (
        <StatusPanel
          tone="critical"
          icon="warning"
          title={t("catalog.shopTypes.failedTitle")}
          role="alert"
          titleId="problem-title"
          level={3}
        >
          <p>{t("catalog.shopTypes.doubtChanged")}</p>
          <Link className="link-button" href="/catalogue/types" prefetch={false}>
            {t("catalog.shopTypes.back")}
          </Link>
        </StatusPanel>
      );
  }
}

/** F24's form for one type: its name, categories, families and the reason. The page keys it by the
 * type's id and version, so a save that went through starts it again from the type as saved. */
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
  const [state, act, pending] = useActionState(saveTypeStep, initial, permalink);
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

  if (state.view === "refused") {
    return (
      <Refused operation="updateShopType" scope="action" roles={state.roles} reference={state.reference}>
        <Link className="secondary-button" href="/catalogue/types" prefetch={false}>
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
  const familiesRefused =
    invalid?.families !== undefined && asSent("familyIds")
      ? t(`catalog.shopTypes.invalid.families${invalid.families === "tooMany" ? "TooMany" : "Refused"}`)
      : null;
  const reasonInvalid = (touched && values.reason.trim() === "") || (invalid?.reason !== undefined && asSent("reason"));
  const doubt = state.unanswered === true;
  const onBase = new Set(base.families.map((family) => family.id));
  // A family found stays where it was found while ticked, so the focus stays on its box (T51); one
  // ticked in an earlier search joins the type's families.
  const results = (found?.families ?? []).filter((family) => !onBase.has(family.id));
  const shown = [...base.families, ...added.filter((family) => !results.some((other) => other.id === family.id))];
  const toggleFamily = (family: Family, on: boolean) => {
    setValues((before) => ({ ...before, familyIds: toggled(before.familyIds, family.id, on) }));
    if (!onBase.has(family.id) && on) setAdded((before) => [...before.filter((x) => x.id !== family.id), family]);
  };
  return (
    <form
      action={act}
      onSubmit={(event) => {
        setSent(values);
        sendWith(act)(event);
      }}
      className="card stack"
      aria-labelledby="edit-title"
      noValidate
    >
      <h2 id="edit-title">{t("catalog.shopTypes.editTitle", { name: base.name })}</h2>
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
          {t("catalog.shopTypes.saveUnknown")}
        </p>
      ) : null}
      {invalid === undefined ? null : (
        <p className="strong" role="status">
          {t("catalog.shopTypes.fixFields")}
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
        <legend id="families-legend" className="card-lead" tabIndex={-1}>
          {t("catalog.shopTypes.families")}
        </legend>
        {shown.length === 0 ? <p className="secondary">{t("catalog.shopTypes.noFamily")}</p> : null}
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
        <p id="families-help" className="secondary">
          {t("catalog.shopTypes.familiesHelp")}
        </p>
      </fieldset>
      {found === null ? null : (
        <fieldset className="choices">
          <legend className="card-lead">{t("catalog.shopTypes.foundLegend", { q: found.q })}</legend>
          {found.families === null ? (
            <p className="notice">{t("catalog.shopTypes.searchUnavailable")}</p>
          ) : results.length === 0 ? (
            <p className="secondary">{t("catalog.shopTypes.foundNone", { q: found.q })}</p>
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
      <div className="decision">
        <ReasonField
          label={t("catalog.shopTypes.reason")}
          help={t("catalog.shopTypes.reasonHelp")}
          missing={t("catalog.shopTypes.invalid.reasonMissing")}
          placeholder={t("catalog.shopTypes.reasonPlaceholder")}
          value={values.reason}
          required
          invalid={reasonInvalid}
          onChange={(reason) => {
            setValues((before) => ({ ...before, reason }));
          }}
          onBlur={() => {
            setTouched(true);
          }}
        />
        <button type="submit" className="primary" disabled={pending}>
          {pending ? t("catalog.shopTypes.saving") : t("catalog.shopTypes.save")}
        </button>
      </div>
    </form>
  );
}

/** A new type: its name, its categories and the reason; its families are added on its page. Part 7's
 * F43: the fields in their card, the actions and what a type does beside it, under it on a narrow
 * screen. */
export function NewTypeForm({
  categories,
  initial,
}: {
  readonly categories: readonly CategoryChoice[];
  readonly initial: CreateState;
}) {
  const [state, act, pending] = useActionState(createTypeStep, initial);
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
      <Refused operation="createShopType" scope="action" roles={state.roles} reference={state.reference}>
        <Link className="secondary-button" href="/catalogue/types" prefetch={false}>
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
      className="stack"
      aria-labelledby="new-title"
      noValidate
    >
      <h2 id="new-title" className="visually-hidden">
        {t("catalog.shopTypes.newTitle")}
      </h2>
      {state.problem === undefined ? null : state.problem.kind === "unreachable" ? (
        <StatusPanel
          tone="critical"
          icon="clock"
          title={t("catalog.shopTypes.unknownTitle")}
          role="alert"
          titleId="problem-title"
          level={3}
        >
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
          {t("catalog.shopTypes.createUnknown")}
        </p>
      ) : null}
      <div className="recordgrid">
        <div className="card stack">
          {invalid === undefined ? null : (
            <p className="strong" role="status">
              {t("catalog.shopTypes.fixFields")}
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
          <div className="decision">
            <ReasonField
              label={t("catalog.shopTypes.reason")}
              help={t("catalog.shopTypes.reasonHelp")}
              missing={t("catalog.shopTypes.invalid.reasonMissing")}
              placeholder={t("catalog.shopTypes.reasonPlaceholder")}
              value={values.reason}
              required
              invalid={reasonInvalid}
              onChange={(reason) => {
                setValues((before) => ({ ...before, reason }));
              }}
              onBlur={() => {
                setTouched(true);
              }}
            />
          </div>
        </div>
        <div className="stack">
          <button type="submit" className="primary" disabled={pending}>
            {pending ? t("catalog.shopTypes.creating") : t("catalog.shopTypes.newButton")}
          </button>
          <Link className="secondary-button wide-button" href="/catalogue/types" prefetch={false}>
            {t("catalog.shopTypes.back")}
          </Link>
          <TypeNote />
        </div>
      </div>
    </form>
  );
}
