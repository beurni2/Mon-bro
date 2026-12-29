// The form of a product's editor once the entry was read again (cat §2.2; T54, T64): whether two forms say the same,
// and the operator's own changes laid over what someone else saved meanwhile. src/entry-form.test.ts tests these.
import { canonical, fieldNames, type Fixed, type FormValues } from "./entry-form.ts";

/** True when two forms say the same thing. */
export function sameValues(a: FormValues, b: FormValues): boolean {
  const left = canonical(a);
  const right = canonical(b);
  return fieldNames(left, right).every((name) => (left[name] ?? "") === (right[name] ?? ""));
}

/** The form once the entry was read again (`rebase`), with the controls whose change wasn't kept
 * (`dropped`: the published version now fixes them) and those someone else changed too
 * (`collided`: the form keeps the operator's value, and says the one saved meanwhile). The pack is
 * one control ("pack"); an attribute is "attribute_<key>". */
export interface Rebased {
  readonly values: FormValues;
  readonly dropped: readonly string[];
  readonly collided: readonly string[];
}

const PACK = ["packCount", "packSize", "packUnit", "packContainer"] as const;
const NOTHING_FIXED: Fixed = { identity: false, attributes: new Set(), conditions: new Set() };
type Single = "title" | "brand" | "model" | "grade" | "gtin" | "generic" | "required" | "aliases";

/**
 * The form once the entry was read again (a conflict, a save): the version now (`next`), with only
 * the controls the operator changed from the version the form started from (`base`) laid over it,
 * the pack as one. A control the operator didn't touch shows what the entry says now, so a save
 * never writes back a value someone else changed meanwhile; one the published version now fixes
 * (`fixed`) shows what it fixes, and an allowed condition stays ticked.
 */
export function rebase(base: FormValues, edited: FormValues, next: FormValues, fixed: Fixed = NOTHING_FIXED): Rebased {
  const was = canonical(base);
  const now = canonical(edited);
  const then = canonical(next);
  const differs = (
    a: Readonly<Record<string, string>>,
    b: Readonly<Record<string, string>>,
    names: readonly string[],
  ) => names.some((name) => (a[name] ?? "") !== (b[name] ?? ""));
  const dropped: string[] = [];
  const collided: string[] = [];
  /** Whether the operator's value is kept: changed by them, and not fixed now. */
  const keep = (control: string, names: readonly string[], locked: boolean): boolean => {
    if (!differs(was, now, names)) return false;
    if (locked) {
      dropped.push(control);
      return false;
    }
    if (differs(was, then, names) && differs(now, then, names)) collided.push(control);
    return true;
  };
  const one = <K extends Single>(key: K, locked = false): FormValues[K] =>
    keep(key, [key], locked) ? edited[key] : next[key];
  const pack = keep("pack", PACK, fixed.identity) ? edited : next;
  let conditions = next.conditions;
  if (keep("conditions", ["conditions"], false)) {
    const missing = [...fixed.conditions].filter((c) => !edited.conditions.includes(c));
    if (missing.length > 0) dropped.push("conditions");
    conditions = [...edited.conditions, ...missing];
  }
  const attributes: Record<string, string> = { ...next.attributes };
  for (const key of new Set([...Object.keys(base.attributes), ...Object.keys(edited.attributes)])) {
    const name = `attribute_${key}`;
    if (keep(name, [name], fixed.attributes.has(key))) attributes[key] = edited.attributes[key] ?? "";
  }
  return {
    values: {
      title: one("title"),
      brand: one("brand", fixed.identity),
      model: one("model", fixed.identity),
      grade: one("grade", fixed.identity),
      gtin: one("gtin"),
      generic: one("generic", fixed.identity),
      packCount: pack.packCount,
      packSize: pack.packSize,
      packUnit: pack.packUnit,
      packContainer: pack.packContainer,
      attributes,
      conditions,
      required: one("required", fixed.identity),
      aliases: one("aliases"),
    },
    dropped,
    collided,
  };
}
