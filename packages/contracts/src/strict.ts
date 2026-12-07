// A check the tests run on every example and every answer the mock gives: no key the document
// doesn't name. Answers stay open so an older client can read a newer API, so JSON Schema alone
// wouldn't notice a field the contract never declared (a phone number, a URL). Every other rule is
// the schema's to check. Taken from Tadayo's packages/contracts/src/strict.ts (beurni2/tadayo at
// 9e4fda0, ADR-018), with `anyOf` handled as well as `oneOf`.
type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** The paths in `value` that `schema` doesn't name, resolving `$ref`s against `document`. */
export function unknownKeys(document: JsonObject, schema: Json, value: unknown, path = "$"): string[] {
  if (!isObject(schema)) return [];
  const target = schema.$ref;
  if (typeof target === "string") {
    const name = target.slice("#/components/schemas/".length);
    const schemas = (document.components as JsonObject).schemas as JsonObject;
    const resolved = schemas[name];
    if (resolved === undefined) return [`${path}: ${target} doesn't exist`];
    return unknownKeys(document, resolved, value, path);
  }
  const members = schema.oneOf;
  if (Array.isArray(members)) {
    const discriminator = schema.discriminator as JsonObject | undefined;
    if (!discriminator || !isObject(value)) return [`${path}: a oneOf without a discriminator or an object`];
    const tag = value[discriminator.propertyName as string];
    const mapping = discriminator.mapping as JsonObject;
    const chosen = typeof tag === "string" ? mapping[tag] : undefined;
    if (typeof chosen !== "string") return [`${path}: no member for ${JSON.stringify(tag)}`];
    return unknownKeys(document, { $ref: chosen }, value, path);
  }
  if (Array.isArray(schema.anyOf)) return [`${path}: an anyOf the check can't choose from`];
  if (Array.isArray(value)) {
    return value.flatMap((item, index) =>
      unknownKeys(document, schema.items ?? null, item, `${path}[${String(index)}]`),
    );
  }
  if (isObject(value)) {
    const properties = (schema.properties ?? {}) as JsonObject;
    const rest = schema.additionalProperties;
    return Object.entries(value).flatMap(([key, child]) => {
      if (key in properties) return unknownKeys(document, properties[key] ?? null, child, `${path}.${key}`);
      if (isObject(rest)) return unknownKeys(document, rest, child, `${path}.${key}`);
      return [`${path}.${key}`];
    });
  }
  return [];
}
