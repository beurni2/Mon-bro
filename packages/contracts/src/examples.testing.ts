// What the contract's own tests ask of its document and its examples: the fields an answer may carry, at
// every depth, and the objects of an example that have some fields. Used by payments.test.ts and
// shop-money.test.ts; contract.test.ts holds the rules of every operation.
import { buildDocument, type Json, type JsonObject } from "./document.ts";
import { SUCCESS_EXAMPLES } from "./fixtures/examples.ts";
import type { Operation } from "./operation.ts";
import { metaOf } from "./registry.ts";

export const document = buildDocument();
export const schemas = (document.components as JsonObject).schemas as Record<string, JsonObject>;
export const isObject = (value: unknown): value is JsonObject =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** Every field an operation's answer may carry, as "<schema>.<field>", at every depth. */
export function fieldsOf(op: Operation): string[] {
  const out = new Set<string>();
  const seen = new Set<string>();
  const walk = (node: Json | undefined, owner: string): void => {
    if (Array.isArray(node)) {
      for (const item of node) walk(item, owner);
      return;
    }
    if (!isObject(node)) return;
    if (typeof node.$ref === "string") {
      const name = node.$ref.split("/").pop() ?? "";
      if (seen.has(name)) return;
      seen.add(name);
      walk(schemas[name], name);
      return;
    }
    if (isObject(node.properties))
      for (const [key, child] of Object.entries(node.properties)) {
        out.add(`${owner}.${key}`);
        walk(child, owner);
      }
    walk(node.items, owner);
    walk(node.oneOf, owner);
  };
  if ("json" in op.ok) walk({ $ref: `#/components/schemas/${metaOf(op.ok.json)?.id ?? ""}` }, "");
  return [...out].sort();
}

/** A closed list's values. */
export const enumOf = (name: string) => schemas[name]?.enum as string[];
/** An operation's examples, each with where it is. */
export const values = (id: string) =>
  Object.entries(SUCCESS_EXAMPLES[id] ?? {}).map(([name, example]) => ({
    where: `${id}/${name}`,
    value: example.value as JsonObject,
  }));

/** Every object of these operations' examples that has these fields, wherever it's nested. */
export function objects(
  ids: readonly string[],
  ...fields: string[]
): { where: string; value: JsonObject; now: string }[] {
  const out: { where: string; value: JsonObject; now: string }[] = [];
  const walk = (node: unknown, where: string, now: string): void => {
    if (Array.isArray(node)) {
      node.forEach((item, i) => {
        walk(item, `${where}[${String(i)}]`, now);
      });
      return;
    }
    if (!isObject(node)) return;
    const at = typeof node.server_time === "string" ? node.server_time : now;
    if (fields.every((field) => field in node)) out.push({ where, value: node, now: at });
    for (const [key, child] of Object.entries(node)) walk(child, `${where}.${key}`, at);
  };
  for (const id of ids) for (const { where, value } of values(id)) walk(value, where, "");
  return out;
}
