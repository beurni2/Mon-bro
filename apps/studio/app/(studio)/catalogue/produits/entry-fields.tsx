"use client";
// The fields of a product of the catalog (studio §6.3, §12 FS-04; cat §2.1, §2.2; FQ53; T64), which its editor
// (./[id]/modifier/fields.tsx) and "Ajouter un produit" (./nouveau/add-product.tsx) are made of: a text, an attribute
// its category's published schema lists, its pack, a choice of ticks. Each field refused says why beside it, and, once
// the entry was read again under the operator's changes, each one someone else changed too says the value saved
// meanwhile.
import type { ReactNode } from "react";

import { UNITS } from "../../../../src/catalog.ts";
import type { Attribute } from "../../../../src/entries.ts";
import {
  PACK_UNITS,
  type FormValues,
  type Invalid,
  type InvalidFields,
  type SchemaAttribute,
  unreferenced,
} from "../../../../src/entry-form.ts";
import { t } from "../../../../src/strings.ts";

/** Why a field was refused, in its words. `known`: the entry that has this name already. */
export function invalidText(name: string, why: Invalid, known = ""): string {
  switch (why) {
    case "missing":
      if (name === "conditions") return t("catalog.entries.edit.invalid.missingConditions");
      if (name === "pack_size") return t("catalog.entries.edit.invalid.missingPackSize");
      if (name === "pack_container") return t("catalog.entries.edit.invalid.missingPack");
      return t("catalog.entries.edit.invalid.missing");
    case "unsized":
      return t("catalog.entries.edit.invalid.unsized");
    case "format":
      if (name === "brand" || name === "model") return t("catalog.entries.edit.invalid.formatName");
      if (name === "gtin") return t("catalog.entries.edit.invalid.formatGtin");
      if (name === "pack_count") return t("catalog.entries.edit.invalid.formatCount");
      if (name === "pack_size") return t("catalog.entries.edit.invalid.formatNumber");
      if (name === "image") return t("catalog.entries.edit.invalid.photoWithdrawn");
      return t("catalog.entries.edit.invalid.format");
    case "tooLong":
      return t("catalog.entries.edit.invalid.tooLong");
    case "tooMany":
      if (name === "aliases") return t("catalog.entries.edit.invalid.tooManyAliases");
      if (name === "required") return t("catalog.entries.edit.invalid.tooManyRequired");
      return t("catalog.entries.edit.invalid.tooManyAttributes");
    case "kept":
      return t(name === "model" ? "catalog.entries.edit.invalid.keptModel" : "catalog.entries.edit.invalid.kept");
    case "fixed":
      return t("catalog.entries.edit.invalid.fixed");
    case "known":
      return t("catalog.entries.edit.invalid.known", { title: known });
  }
}

/** The fields a form shows beside a control, so a refusal of another (the form's own, or too many
 * attributes) is said in the form's panel. */
export const PLACED = new Set([
  "title",
  "brand",
  "model",
  "grade",
  "gtin",
  "pack_count",
  "pack_size",
  "pack_container",
  "conditions",
  "required",
  "aliases",
]);
export const placed = (name: string) => PLACED.has(name) || name.startsWith("attribute_");

/** What was saved meanwhile in a field the operator changed too, under it. */
export function FieldNote({ name, note }: { readonly name: string; readonly note: string | undefined }) {
  return note === undefined ? null : (
    <p id={`note-${name}`} className="field-note">
      {note}
    </p>
  );
}

const describedBy = (name: string, help: boolean, note: boolean) =>
  [help ? `help-${name}` : null, note ? `note-${name}` : null, `error-${name}`].filter(Boolean).join(" ");

/** A field's refusal, under it; its id is what the control is described by. */
export function FieldError({
  name,
  invalid,
  known,
}: {
  readonly name: string;
  readonly invalid: InvalidFields | undefined;
  readonly known?: string | undefined;
}) {
  const why = invalid?.[name];
  return (
    <p id={`error-${name}`} className="field-error">
      {why === undefined ? null : invalidText(name, why, known)}
    </p>
  );
}

function Box({ wide = false, children }: { readonly wide?: boolean; readonly children: ReactNode }) {
  return <div className={wide ? "fieldbox wide" : "fieldbox"}>{children}</div>;
}

/** One field typed in: its label, its box, its help and its refusal. */
export function TextField({
  name,
  label,
  value,
  onChange,
  invalid,
  help,
  maxLength,
  inputMode,
  wide = false,
  note,
  known,
}: {
  readonly name: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly invalid: InvalidFields | undefined;
  /** The entry that has this name already. */
  readonly known?: string | undefined;
  readonly help?: string;
  readonly maxLength: number;
  readonly inputMode?: "decimal" | "numeric";
  readonly wide?: boolean;
  readonly note?: string | undefined;
}) {
  const refused = invalid?.[name] !== undefined;
  return (
    <Box wide={wide}>
      <label htmlFor={`field-${name}`}>{label}</label>
      <input
        id={`field-${name}`}
        name={name}
        type="text"
        className={refused ? "text-input invalid" : "text-input"}
        value={value}
        maxLength={maxLength}
        inputMode={inputMode}
        autoComplete="off"
        spellCheck={false}
        aria-invalid={refused}
        aria-describedby={describedBy(name, help !== undefined, note !== undefined)}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      <FieldError name={name} invalid={invalid} known={known} />
      {help === undefined ? null : (
        <p id={`help-${name}`} className="secondary">
          {help}
        </p>
      )}
      <FieldNote name={name} note={note} />
    </Box>
  );
}

/** An attribute's control by its type: a number typed in its unit, Oui or Non, or a choice. */
export function AttributeField({
  attribute,
  value,
  onChange,
  invalid,
  stated,
  note,
}: {
  readonly attribute: SchemaAttribute;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly invalid: InvalidFields | undefined;
  /** What the entry states for it, offered still when the schema no longer lists that choice. */
  readonly stated: Attribute | undefined;
  readonly note: string | undefined;
}) {
  const name = `attribute_${attribute.key}`;
  if (attribute.type === "number") {
    return (
      <TextField
        name={name}
        label={attribute.label}
        value={value}
        onChange={onChange}
        invalid={invalid}
        note={note}
        maxLength={12}
        inputMode="decimal"
        help={
          "unit" in attribute && typeof attribute.unit === "string" && attribute.unit !== ""
            ? t("catalog.entries.edit.numberIn", { unit: attribute.unit })
            : t("catalog.entries.edit.numberHelp")
        }
      />
    );
  }
  const options =
    attribute.type === "boolean"
      ? [
          { value: "true", label: t("catalog.entries.edit.yes") },
          { value: "false", label: t("catalog.entries.edit.no") },
        ]
      : "choices" in attribute
        ? attribute.choices
        : [];
  // A value the entry states that the schema no longer offers stays a choice, as the entry says it.
  const statedValue = stated === undefined ? null : typeof stated.value === "string" ? stated.value : null;
  const all =
    statedValue !== null && statedValue === value && !options.some((option) => option.value === value)
      ? [...options, { value, label: stated?.display ?? value }]
      : options;
  const refused = invalid?.[name] !== undefined;
  return (
    <Box>
      <label htmlFor={`field-${name}`}>{attribute.label}</label>
      <select
        id={`field-${name}`}
        name={name}
        className={refused ? "select-input invalid" : "select-input"}
        value={value}
        aria-invalid={refused}
        aria-describedby={describedBy(name, false, note !== undefined)}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      >
        <option value="">{t("catalog.entries.edit.unset")}</option>
        {all.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <FieldError name={name} invalid={invalid} />
      <FieldNote name={name} note={note} />
    </Box>
  );
}

/** What one weighs or holds, and its unit. Without a reference, its prices are compared by it (FQ158). */
export function SizeFields({
  values,
  set,
  invalid,
  each = false,
}: {
  readonly values: FormValues;
  readonly set: (patch: Partial<FormValues>) => void;
  readonly invalid: InvalidFields | undefined;
  /** In a pack: of each unit, not of the whole. */
  readonly each?: boolean;
}) {
  const unitRefused = invalid?.["pack_size"] !== undefined;
  return (
    <>
      <TextField
        name="pack_size"
        label={t(each ? "catalog.entries.edit.packSizeEach" : "catalog.entries.edit.packSize")}
        help={t(unreferenced(values) ? "catalog.entries.edit.packSizeCompares" : "catalog.entries.edit.packSizeHelp")}
        value={values.packSize}
        onChange={(packSize) => {
          set({ packSize });
        }}
        invalid={invalid}
        maxLength={12}
        inputMode="decimal"
      />
      <Box>
        <label htmlFor="field-pack_unit">{t("catalog.entries.edit.packUnit")}</label>
        <select
          id="field-pack_unit"
          name="pack_unit"
          className={unitRefused ? "select-input invalid" : "select-input"}
          value={values.packUnit}
          aria-invalid={unitRefused}
          aria-describedby="error-pack_size"
          onChange={(event) => {
            set({ packUnit: event.target.value });
          }}
        >
          <option value="">{t("catalog.entries.edit.unitNone")}</option>
          {PACK_UNITS.map((unit) => (
            <option key={unit} value={unit}>
              {UNITS[unit]}
            </option>
          ))}
        </select>
      </Box>
    </>
  );
}

/** The pack: how many units, their container, and the amount in each, unless it's said to have none (`unsized`). */
export function PackFields({
  values,
  set,
  invalid,
  note,
  unsized = false,
}: {
  readonly values: FormValues;
  readonly set: (patch: Partial<FormValues>) => void;
  readonly invalid: InvalidFields | undefined;
  readonly note: string | undefined;
  readonly unsized?: boolean;
}) {
  return (
    <fieldset className="fieldbox wide fieldset" {...(note === undefined ? {} : { "aria-describedby": "note-pack" })}>
      <legend className="field-label">{t("catalog.entries.entry.fieldPack")}</legend>
      <FieldNote name="pack" note={note} />
      <div className="fieldgrid">
        <TextField
          name="pack_count"
          label={t("catalog.entries.edit.packCount")}
          value={values.packCount}
          onChange={(packCount) => {
            set({ packCount });
          }}
          invalid={invalid}
          maxLength={6}
          inputMode="numeric"
        />
        <TextField
          name="pack_container"
          label={t("catalog.entries.edit.packContainer")}
          help={t("catalog.entries.edit.packContainerHelp")}
          value={values.packContainer}
          onChange={(packContainer) => {
            set({ packContainer });
          }}
          invalid={invalid}
          maxLength={40}
        />
        {unsized ? null : <SizeFields values={values} set={set} invalid={invalid} each />}
      </div>
    </fieldset>
  );
}

/** Ticks, one 48-point line each; one the published version fixes can't be changed, and is sent as
 * it stands. */
export function Ticks({
  name,
  legend,
  help,
  options,
  ticked,
  fixed,
  onChange,
  invalid,
  listed = [],
  note,
}: {
  readonly name: string;
  readonly legend: string;
  readonly help?: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly ticked: readonly string[];
  readonly fixed: (value: string) => boolean;
  readonly onChange: (ticked: readonly string[]) => void;
  readonly invalid: InvalidFields | undefined;
  /** The options the server is told the form showed (`<name>_listed`): one it isn't told keeps its
   * tick as the entry says. */
  readonly listed?: readonly string[];
  readonly note?: string | undefined;
}) {
  const refused = invalid?.[name] !== undefined;
  return (
    <fieldset
      id={`field-${name}`}
      className="fieldbox wide fieldset choices"
      aria-describedby={describedBy(name, help !== undefined, note !== undefined)}
    >
      <legend className="field-label">{legend}</legend>
      {options.map((option) => {
        const locked = fixed(option.value);
        const on = ticked.includes(option.value);
        return (
          <label key={option.value} className="choice">
            <input
              type="checkbox"
              name={locked ? undefined : name}
              value={option.value}
              checked={on}
              disabled={locked}
              aria-invalid={refused}
              onChange={(event) => {
                onChange(
                  event.target.checked ? [...ticked, option.value] : ticked.filter((value) => value !== option.value),
                );
              }}
            />
            <span>
              {option.label}
              {locked && help === undefined ? (
                <span className="secondary"> · {t("catalog.entries.edit.fixedHelp")}</span>
              ) : null}
            </span>
            {locked && on ? <input type="hidden" name={name} value={option.value} /> : null}
          </label>
        );
      })}
      {listed.map((value) => (
        <input key={value} type="hidden" name={`${name}_listed`} value={value} />
      ))}
      {help === undefined ? null : (
        <p id={`help-${name}`} className="secondary">
          {help}
        </p>
      )}
      <FieldNote name={name} note={note} />
      <FieldError name={name} invalid={invalid} />
    </fieldset>
  );
}
