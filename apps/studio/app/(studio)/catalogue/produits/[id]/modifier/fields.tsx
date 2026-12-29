"use client";
// The form of a product's editor (./flow.tsx; studio §6.3, §12 FS-04; cat §2.1, §2.2, §8.2; FQ53; T64), from the
// fields it shares with "Ajouter un produit" (../../entry-fields.tsx):
// - a family: its generic name, the values every variant of it states, what a request must say, its
//   aliases;
// - a variant: its title, its brand and manufacturer's reference (an exact one only), each attribute
//   its category's published schema lists, its pack, the conditions it may be sold in, its grade and
//   verified barcode, its aliases.
// Only what can change is a field. What the published version fixes (src/entry-form.ts fixedOf), what
// a variant's family states and what an older schema left are read under them, each with why, and
// where another product is created instead; a fixed value is still sent with the form. The fields can't
// be changed while a step runs, so what was sent is what the form shows.
import Link from "next/link";
import type { ReactNode } from "react";

import { capitalised, packText } from "../../../../../../src/catalog.ts";
import type { Attribute, EntryKind } from "../../../../../../src/entries.ts";
import {
  CONDITIONS,
  displayOf,
  packOf,
  type FormValues,
  type InvalidFields,
  type SchemaAttribute,
} from "../../../../../../src/entry-form.ts";
import { t } from "../../../../../../src/strings.ts";
import { Facts, type Fact } from "../../../../facts.tsx";
import { AttributeField, FieldError, PackFields, TextField, Ticks } from "../../entry-fields.tsx";

const MAX = { family: 80, variant: 120 } as const;

/** What can't be typed in: the published version's identity, attributes and conditions. */
export interface Locks {
  readonly identity: boolean;
  readonly attributes: ReadonlySet<string>;
  readonly conditions: ReadonlySet<string>;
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
}: {
  readonly kind: EntryKind;
  /** For a variant: generic (no brand, no reference) or exact (a brand, and its reference when it has one). */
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
          ...(generic ? [] : [identity("brand", t("catalog.entries.entry.fieldBrand"))]),
          ...(values.model === "" ? [] : [identity("model", t("catalog.entries.entry.fieldModel"))]),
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
                {text("model", t("catalog.entries.entry.fieldModel"), t("catalog.entries.edit.modelHelp"))}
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
    </fieldset>
  );
}
