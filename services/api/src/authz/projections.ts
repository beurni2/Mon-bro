// The projections (T9; docs/TECH-DESIGN.md section 6: the authorization module owns the
// serializers, one per audience, each with its field whitelist). An answer is built only through
// `project`, which copies the fields its audience's whitelist names for the schema and nothing
// else, so a field added to a row, or to a value a handler builds, reaches nobody until a whitelist
// names it. The leak scanner keeps its own copy of these lists (tests/src/privacy/scanner.ts), so a
// change here alone fails the privacy matrix: never widen a whitelist to make a test pass.

/** The audiences of T9. Each later stage adds its own as its answers arrive. */
export type Audience =
  /** Anyone, signed in or not: the health check (and, from Stage 7, the public pages). */
  "everyone";

/** Each audience's whitelist: the contract's schema name, and the fields it may carry. */
export const WHITELISTS: Readonly<Record<Audience, Readonly<Record<string, readonly string[]>>>> = {
  everyone: {
    Health: ["status", "server_time"],
  },
};

/**
 * The value as `audience` may see it as `schema`: only the fields its whitelist names, each a plain
 * value. A schema the audience has no list for throws, so a new answer can't go out unprojected, and
 * so does a field holding an object or a list.
 */
export function project(
  audience: Audience,
  schema: string,
  value: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const fields = WHITELISTS[audience][schema];
  if (fields === undefined) throw new Error(`projections: ${audience} has no whitelist for ${schema} (T9)`);
  const out: Record<string, unknown> = {};
  for (const field of fields) {
    if (!Object.hasOwn(value, field) || value[field] === undefined) continue;
    const kept = value[field];
    // An object or a list would go out whole, with every field inside it: a nested answer needs its
    // own whitelist, which comes with the first one.
    if (kept !== null && typeof kept === "object") {
      throw new Error(`projections: ${schema}.${field} holds an object, and nested whitelists don't exist yet (T9)`);
    }
    out[field] = kept;
  }
  return out;
}
