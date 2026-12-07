// The registry of named schemas (ADR-031). Each named schema becomes one entry of the document's
// `components.schemas`, and every other place that uses it refers to it there, so the clients the
// app and the web apps generate get one type per name. Adapted from Tadayo's
// packages/contracts/src/registry.ts (beurni2/tadayo at 9e4fda0, ADR-018), with TypeBox for zod.
//
// TypeBox schemas are plain JSON Schema objects, and a schema used inside another is the same
// object, so the registry finds a named schema by identity. `Type.Optional` copies its schema, so
// an optional field takes `opt()`, which names the copy too.
import Type, { type TObject, type TSchema, type TUnion } from "typebox";

export interface SchemaMeta {
  readonly id: string;
  readonly description: string;
  readonly discriminator?: { readonly propertyName: string; readonly mapping: Readonly<Record<string, string>> };
}

const metas = new WeakMap<object, SchemaMeta>();
const byId = new Map<string, TSchema>();

/** The name of a schema, if it has one. */
export function metaOf(schema: unknown): SchemaMeta | undefined {
  return typeof schema === "object" && schema !== null ? metas.get(schema) : undefined;
}

/** Every named schema, by name, in the order they were named. */
export function namedSchemas(): ReadonlyMap<string, TSchema> {
  return byId;
}

/** Names a schema: it becomes `#/components/schemas/<id>`, described by `description`. */
export function named<T extends TSchema>(id: string, description: string, schema: T): T {
  if (!/^[A-Z][A-Za-z0-9]*$/u.test(id)) throw new Error(`${id}: a schema's name is in PascalCase`);
  if (byId.has(id)) throw new Error(`two schemas are called ${id}`);
  if (metas.has(schema)) throw new Error(`${id}: this schema already has a name`);
  metas.set(schema, { id, description });
  byId.set(id, schema);
  return schema;
}

/** An optional field. A named schema stays a reference to its name. */
export function opt<T extends TSchema>(schema: T) {
  const optional = Type.Optional(schema);
  const meta = metas.get(schema);
  if (meta) metas.set(optional, meta);
  return optional;
}

/**
 * A union told apart by `key`: each member is a named object whose `key` is one string literal.
 * It becomes a `oneOf` with a discriminator.
 */
export function tagged<const T extends readonly [TObject, TObject, ...TObject[]]>(
  id: string,
  description: string,
  key: string,
  members: T,
): TUnion<[...T]> {
  const mapping: Record<string, string> = {};
  for (const member of members) {
    const meta = metas.get(member);
    if (!meta) throw new Error(`${id}: every member of a tagged union is named first`);
    const tag: unknown = (member.properties as Record<string, unknown>)[key];
    const value = typeof tag === "object" && tag !== null ? (tag as { const?: unknown }).const : undefined;
    if (typeof value !== "string") throw new Error(`${id}: ${meta.id}.${key} is one string literal`);
    if (value in mapping) throw new Error(`${id}: two members share ${key} = ${value}`);
    if (!member.required.includes(key)) throw new Error(`${id}: ${meta.id}.${key} is required`);
    mapping[value] = `#/components/schemas/${meta.id}`;
  }
  const union = Type.Union([...members]) as unknown as TUnion<[...T]>;
  named(id, description, union);
  metas.set(union, { id, description, discriminator: { propertyName: key, mapping } });
  return union;
}
