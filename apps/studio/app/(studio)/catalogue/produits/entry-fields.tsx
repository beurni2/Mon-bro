"use client";
// The fields of a product of the catalog (studio §6.3, §12 FS-04; cat §2.1, §2.2, §8.2; FQ53; T64),
// shared by its editor (./[id]/modifier/flow.tsx) and the pages that create one (./creation-flow.tsx):
// - a family: its generic name, the values every variant of it states, what a request must say, its
//   aliases;
// - a variant: its title, its brand and manufacturer's reference (an exact one only), each attribute
//   its category's published schema lists, its pack, the conditions it may be sold in, its grade and
//   verified barcode, its aliases.
// Only what can change is a field. What the published version fixes (src/entry-form.ts fixedOf), what
// a variant's family states and what an older schema left are read under them, each with why, and
// where another product is created instead; a fixed value is still sent with the form. Each field the
// server refused says why beside it, and, once the entry was read again under the operator's
// changes, each field someone else changed too says the value saved meanwhile. The fields can't be
// changed while a step runs, so what was sent is what the form shows.
import Link from "next/link";
import type { ReactNode } from "react";

import { capitalised, packText, UNITS } from "../../../../src/catalog.ts";
import type { Attribute, EntryKind } from "../../../../src/entries.ts";
import {
  CONDITIONS,
  PACK_UNITS,
  packOf,
  type FormValues,
  type Invalid,
  type InvalidFields,
  type SchemaAttribute,
} from "../../../../src/entry-form.ts";
import { t } from "../../../../src/strings.ts";
import { Facts, type Fact } from "../../facts.tsx";

const MAX = { family: 80, variant: 120 } as const;

/** What can't be typed in: the published version's identity, attributes and conditions. */
export interface Locks {
  readonly identity: boolean;
  readonly attributes: ReadonlySet<string>;
  readonly conditions: ReadonlySet<string>;
}

export const UNLOCKED: Locks = { identity: false, attributes: new Set(), conditions: new Set() };

/** Why a field was refused, in its words. */
export function invalidText(name: string, why: Invalid): string {
  switch (why) {
    case "missing":
      if (name === "conditions") return t("catalog.entries.edit.invalid.missingConditions");
      if (name === "pack_size") return t("catalog.entries.edit.invalid.missingPackSize");
      return t("catalog.entries.edit.invalid.missing");
    case "format":
      if (name === "gtin") return t("catalog.entries.edit.invalid.formatGtin");
      if (name === "pack_count") return t("catalog.entries.edit.invalid.formatCount");
      if (name === "pack_size") return t("catalog.entries.edit.invalid.formatNumber");
      if (name === "image") return t("catalog.entries.edit.invalid.formatImage");
      return t("catalog.entries.edit.invalid.format");
    case "tooLong":
      return t("catalog.entries.edit.invalid.tooLong");
    case "tooMany":
      if (name === "aliases") return t("catalog.entries.edit.invalid.tooManyAliases");
      if (name === "required") return t("catalog.entries.edit.invalid.tooManyRequired");
      return t("catalog.entries.edit.invalid.tooManyAttributes");
    case "kept":
      return t("catalog.entries.edit.invalid.kept");
    case "fixed":
      return t("catalog.entries.edit.invalid.fixed");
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
  "image",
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
function FieldError({ name, invalid }: { readonly name: string; readonly invalid: InvalidFields | undefined }) {
  const why = invalid?.[name];
  return (
    <p id={`error-${name}`} className="field-error">
      {why === undefined ? null : invalidText(name, why)}
    </p>
  );
}

function Box({ wide = false, children }: { readonly wide?: boolean; readonly children: ReactNode }) {
  return <div className={wide ? "fieldbox wide" : "fieldbox"}>{children}</div>;
}

/** One field typed in: its label, its box, its help and its refusal. */
function TextField({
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
}: {
  readonly name: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly invalid: InvalidFields | undefined;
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
      <FieldError name={name} invalid={invalid} />
      {help === undefined ? null : (
        <p id={`help-${name}`} className="secondary">
          {help}
        </p>
      )}
      <FieldNote name={name} note={note} />
    </Box>
  );
}

/** A new variant's kind: exact, with a brand and a reference, or generic, without. */
export function KindField({
  generic,
  onChange,
}: {
  readonly generic: boolean;
  readonly onChange: (generic: boolean) => void;
}) {
  return (
    <fieldset className="fieldset choices">
      <legend className="field-label">{t("catalog.entries.create.kindLegend")}</legend>
      {(["false", "true"] as const).map((value) => (
        <label key={value} className="choice">
          <input
            type="radio"
            name="generic"
            value={value}
            checked={String(generic) === value}
            onChange={() => {
              onChange(value === "true");
            }}
          />
          <span>{t(value === "true" ? "catalog.entries.create.generic" : "catalog.entries.create.exact")}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** An attribute's control by its type: a number typed in its unit, Oui or Non, or a choice. */
function AttributeField({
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

/** The attributes of the category's schema that can still change. */
function Attributes({
  open,
  values,
  set,
  invalid,
  stated,
  noteOf,
}: {
  readonly open: readonly SchemaAttribute[];
  readonly values: FormValues;
  readonly set: (patch: Partial<FormValues>) => void;
  readonly invalid: InvalidFields | undefined;
  readonly stated: readonly Attribute[];
  readonly noteOf: (name: string) => string | undefined;
}) {
  const entry = new Map(stated.map((a) => [a.key, a]));
  return open.map((attribute) => (
    <AttributeField
      key={attribute.key}
      attribute={attribute}
      value={values.attributes[attribute.key] ?? ""}
      invalid={invalid}
      stated={entry.get(attribute.key)}
      note={noteOf(`attribute_${attribute.key}`)}
      onChange={(typed) => {
        set({ attributes: { ...values.attributes, [attribute.key]: typed } });
      }}
    />
  ));
}

/** A value the form can't change: its label, its words, and what is still sent for it. */
interface Kept {
  readonly label: string;
  readonly value: string;
  /** The form's name for it, which a refusal may name. */
  readonly name?: string;
  readonly hidden?: readonly (readonly [string, string])[];
}

/** The values the form can't change, read, with why; a refusal that names one of them says so. */
function ReadOnly({
  id,
  title,
  values,
  invalid,
  children,
}: {
  readonly id: string;
  readonly title: string;
  readonly values: readonly Kept[];
  readonly invalid?: InvalidFields | undefined;
  readonly children?: ReactNode;
}) {
  if (values.length === 0) return null;
  return (
    <section className="stack" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <Facts facts={values.map(({ label, value }): Fact => ({ label, value }))} />
      {values.flatMap(({ hidden = [] }) =>
        hidden.map(([field, value]) => <input key={`${field}=${value}`} type="hidden" name={field} value={value} />),
      )}
      {values.map(({ name }) => (name === undefined ? null : <FieldError key={name} name={name} invalid={invalid} />))}
      {children}
    </section>
  );
}

/** A value as the form holds it, in words: "43 pouces", "Oui", "Full HD". */
function displayOf(attribute: SchemaAttribute, value: string): string {
  if (value === "") return t("catalog.entries.edit.unset");
  if (attribute.type === "boolean") return t(value === "true" ? "catalog.entries.edit.yes" : "catalog.entries.edit.no");
  if (attribute.type === "number") {
    const unit = "unit" in attribute && typeof attribute.unit === "string" ? attribute.unit : "";
    return unit === "" ? value : `${value}\u00A0${unit}`;
  }
  return ("choices" in attribute ? attribute.choices.find((c) => c.value === value)?.label : undefined) ?? value;
}

/** The pack: how many units, their container, and the amount in each. */
function PackFields({
  values,
  set,
  invalid,
  note,
}: {
  readonly values: FormValues;
  readonly set: (patch: Partial<FormValues>) => void;
  readonly invalid: InvalidFields | undefined;
  readonly note: string | undefined;
}) {
  const unitRefused = invalid?.["pack_size"] !== undefined;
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
        <TextField
          name="pack_size"
          label={t("catalog.entries.edit.packSize")}
          help={t("catalog.entries.edit.packSizeHelp")}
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
      </div>
    </fieldset>
  );
}

/** Ticks, one 48-point line each; one the published version fixes can't be changed, and is sent as
 * it stands. */
function Ticks({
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

/** The fields typed as text, by the form's name for them. */
const TEXTS = ["title", "brand", "model", "grade", "gtin", "aliases"] as const;

const unsetOr = (value: string) => (value === "" ? t("catalog.entries.edit.unset") : value);

export function EntryFields({
  kind,
  generic,
  schema,
  values,
  onChange,
  invalid,
  locks,
  locked = [],
  kept = [],
  another,
  stated = [],
  meanwhile = null,
  pending = false,
  image,
  ready = true,
}: {
  readonly kind: EntryKind;
  /** For a variant: generic (no brand, no reference) or exact. */
  readonly generic: boolean;
  readonly schema: readonly SchemaAttribute[];
  readonly values: FormValues;
  readonly onChange: (values: FormValues) => void;
  readonly invalid: InvalidFields | undefined;
  readonly locks: Locks;
  /** A variant's family values. */
  readonly locked?: readonly Attribute[];
  /** The attributes the entry states that the schema no longer lists. */
  readonly kept?: readonly Attribute[];
  /** Where another product like it is created, once the published version fixes what it is. */
  readonly another: string | null;
  /** The attributes the entry states, as it says them. */
  readonly stated?: readonly Attribute[];
  /** The version saved meanwhile, for the fields the operator and someone else both changed. */
  readonly meanwhile?: { readonly values: FormValues; readonly collided: ReadonlySet<string> } | null;
  /** A step is running: nothing can be changed until it answers. */
  readonly pending?: boolean;
  /** An existing entry's image. */
  readonly image?: ReactNode;
  /** Whether the form says the draft is ready for review (an existing entry's). */
  readonly ready?: boolean;
}) {
  const set = (patch: Partial<FormValues>) => {
    onChange({ ...values, ...patch });
  };
  const family = new Set(locked.map((a) => a.key));
  const listedKeys = new Set(schema.map((a) => a.key));
  const open = schema.filter((a) => !locks.attributes.has(a.key) && !family.has(a.key));
  const labelOf = (key: string) =>
    schema.find((a) => a.key === key)?.label ?? stated.find((a) => a.key === key)?.label ?? key;
  /** A family's requirements: the schema's, then any the entry has that the schema no longer lists. */
  const requiredOptions = [
    ...schema.map((a) => ({ value: a.key, label: a.label })),
    ...values.required.filter((key) => !listedKeys.has(key)).map((key) => ({ value: key, label: labelOf(key) })),
  ];
  const packWords = (from: FormValues): string => {
    const pack = packOf(from);
    return "pack" in pack ? capitalised(packText(pack.pack)) : from.packCount;
  };
  const noteOf = (name: string): string | undefined => {
    if (meanwhile === null || !meanwhile.collided.has(name)) return undefined;
    const then = meanwhile.values;
    const words = (list: readonly string[], label: (value: string) => string) => unsetOr(list.map(label).join(", "));
    let value: string;
    if (name === "pack") {
      value = packWords(then);
    } else if (name === "conditions") {
      value = words(
        CONDITIONS.filter((c) => then.conditions.includes(c)),
        (c) => t(`catalog.entries.condition.${c as (typeof CONDITIONS)[number]}`),
      );
    } else if (name === "required") {
      value = words(then.required, labelOf);
    } else if (name.startsWith("attribute_")) {
      const key = name.slice("attribute_".length);
      const attribute = schema.find((a) => a.key === key);
      value = attribute === undefined ? (then.attributes[key] ?? "") : displayOf(attribute, then.attributes[key] ?? "");
    } else {
      const field = TEXTS.find((text) => text === name);
      value = unsetOr(field === undefined ? "" : then[field].trim());
    }
    return t("catalog.entries.edit.meanwhile", { value });
  };
  const text = (name: "brand" | "model" | "grade" | "gtin", label: string, help?: string) => (
    <TextField
      name={name}
      label={label}
      value={values[name]}
      onChange={(value) => {
        set({ [name]: value });
      }}
      invalid={invalid}
      note={noteOf(name)}
      maxLength={name === "gtin" ? 14 : 60}
      {...(name === "gtin" ? { inputMode: "numeric" as const } : {})}
      {...(help === undefined ? {} : { help })}
    />
  );
  const identity = (name: "brand" | "model" | "grade", label: string): Kept => ({
    label,
    value: unsetOr(values[name]),
    name,
    hidden: [[name, values[name]]],
  });
  /** Every condition the contract knows is allowed already, and none can be taken away. */
  const conditionsFixed = CONDITIONS.every((c) => locks.conditions.has(c));
  /** What the published version fixes (T64). */
  const fixed: readonly Kept[] = [
    ...(!locks.identity || kind === "family"
      ? []
      : [
          ...(generic
            ? []
            : [
                identity("brand", t("catalog.entries.entry.fieldBrand")),
                identity("model", t("catalog.entries.entry.fieldModel")),
              ]),
          ...(values.grade === "" ? [] : [identity("grade", t("catalog.entries.entry.fieldGrade"))]),
        ]),
    ...schema
      .filter((a) => locks.attributes.has(a.key))
      .map((attribute): Kept => {
        const name = `attribute_${attribute.key}`;
        const value = values.attributes[attribute.key] ?? "";
        return { label: attribute.label, value: displayOf(attribute, value), name, hidden: [[name, value]] };
      }),
    ...(!locks.identity
      ? []
      : kind === "variant"
        ? [
            {
              label: t("catalog.entries.entry.fieldPack"),
              value: packWords(values),
              name: "pack_count",
              hidden: [
                ["pack_count", values.packCount],
                ["pack_container", values.packContainer],
                ["pack_size", values.packSize],
                ["pack_unit", values.packUnit],
              ],
            } as const,
            ...(conditionsFixed
              ? [
                  {
                    label: t("catalog.entries.entry.fieldConditions"),
                    value: t("catalog.entries.condition.both"),
                    name: "conditions",
                    hidden: values.conditions.map((c) => ["conditions", c] as const),
                  },
                ]
              : []),
          ]
        : requiredOptions.length === 0
          ? []
          : [
              {
                label: t("catalog.entries.entry.fieldRequired"),
                value: unsetOr(values.required.map(labelOf).join(", ")),
                name: "required",
                hidden: [
                  ...values.required.map((key) => ["required", key] as const),
                  ...schema.map((a) => ["required_listed", a.key] as const),
                ],
              } as const,
            ]),
  ];
  const noSchema = schema.length === 0 && kept.length === 0 && locked.length === 0;
  const attributes = (
    <Attributes open={open} values={values} set={set} invalid={invalid} stated={stated} noteOf={noteOf} />
  );
  return (
    <fieldset disabled={pending} className="fieldset edit-fields">
      <div className="fieldgrid">
        <TextField
          name="title"
          note={noteOf("title")}
          label={t(kind === "family" ? "catalog.entries.entry.fieldName" : "catalog.entries.entry.fieldTitle")}
          help={t(kind === "family" ? "catalog.entries.edit.nameHelp" : "catalog.entries.edit.titleHelp")}
          value={values.title}
          onChange={(title) => {
            set({ title });
          }}
          invalid={invalid}
          maxLength={MAX[kind]}
          wide
        />
        {noSchema ? <p className="fieldbox wide">{t("catalog.entries.edit.noSchema")}</p> : null}
        {kind === "family" ? (
          <>
            {open.length === 0 ? null : (
              <fieldset className="fieldbox wide fieldset">
                <legend className="field-label">{t("catalog.entries.entry.fieldFamilyValues")}</legend>
                <p className="secondary">{t("catalog.entries.edit.familyValuesHelp")}</p>
                <div className="fieldgrid">{attributes}</div>
              </fieldset>
            )}
            {locks.identity || requiredOptions.length === 0 ? null : (
              <Ticks
                name="required"
                legend={t("catalog.entries.entry.fieldRequired")}
                help={t("catalog.entries.edit.requiredHelp")}
                options={requiredOptions}
                ticked={values.required}
                fixed={(key) => !listedKeys.has(key)}
                listed={schema.map((a) => a.key)}
                note={noteOf("required")}
                onChange={(required) => {
                  set({ required });
                }}
                invalid={invalid}
              />
            )}
          </>
        ) : (
          <>
            {generic || locks.identity ? null : (
              <>
                {text("brand", t("catalog.entries.entry.fieldBrand"))}
                {text("model", t("catalog.entries.entry.fieldModel"))}
              </>
            )}
            {attributes}
            {locks.identity ? null : <PackFields values={values} set={set} invalid={invalid} note={noteOf("pack")} />}
            {conditionsFixed ? null : (
              <Ticks
                name="conditions"
                legend={t("catalog.entries.entry.fieldConditions")}
                options={CONDITIONS.map((c) => ({ value: c, label: t(`catalog.entries.condition.${c}`) }))}
                ticked={values.conditions}
                fixed={(value) => locks.conditions.has(value)}
                note={noteOf("conditions")}
                onChange={(conditions) => {
                  set({ conditions });
                }}
                invalid={invalid}
              />
            )}
            {locks.identity
              ? null
              : text("grade", t("catalog.entries.entry.fieldGrade"), t("catalog.entries.edit.gradeHelp"))}
            {text("gtin", t("catalog.entries.entry.fieldGtin"), t("catalog.entries.edit.gtinHelp"))}
          </>
        )}
        <TextField
          name="aliases"
          label={t("catalog.entries.entry.fieldAliases")}
          help={t("catalog.entries.edit.aliasesHelp")}
          value={values.aliases}
          onChange={(aliases) => {
            set({ aliases });
          }}
          invalid={invalid}
          note={noteOf("aliases")}
          maxLength={2700}
          wide
        />
      </div>
      {image}
      <ReadOnly id="fixed" title={t("catalog.entries.edit.fixedTitle")} values={fixed} invalid={invalid}>
        {another === null ? null : (
          <>
            <p>{t(kind === "family" ? "catalog.entries.edit.fixedNoteFamily" : "catalog.entries.edit.fixedNote")}</p>
            <Link className="link-button" href={another} prefetch={false}>
              {t(kind === "family" ? "catalog.entries.edit.anotherFamily" : "catalog.entries.edit.another")}
            </Link>
          </>
        )}
      </ReadOnly>
      <ReadOnly
        id="from-family"
        title={t("catalog.entries.edit.familyTitle")}
        values={locked
          .filter((a) => !locks.attributes.has(a.key))
          .map(({ label, display }) => ({ label, value: display }))}
      />
      <ReadOnly
        id="from-before"
        title={t("catalog.entries.edit.keptTitle")}
        values={kept.map(({ label, display }) => ({ label, value: display }))}
      />
      {ready ? (
        <label className="choice">
          <input
            type="checkbox"
            name="ready"
            value="true"
            checked={values.ready}
            onChange={(event) => {
              set({ ready: event.target.checked });
            }}
          />
          <span>{t("catalog.entries.edit.ready")}</span>
        </label>
      ) : null}
    </fieldset>
  );
}
