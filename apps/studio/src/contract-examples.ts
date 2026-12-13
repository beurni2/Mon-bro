// The contract's own examples (packages/contracts openapi.json), for Studio's unit tests only: an
// operation's success examples, or one by name, so a test reads the answers the mock serves and a change in
// the contract shows in Studio's tests. Nothing in Studio's pages imports it.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { OPERATIONS } from "@monbro/contracts";

interface Doc {
  readonly paths: Readonly<
    Record<
      string,
      Readonly<
        Record<
          string,
          {
            readonly responses: Readonly<
              Record<
                string,
                {
                  readonly content?: Readonly<
                    Record<string, { readonly examples?: Readonly<Record<string, { readonly value: unknown }>> }>
                  >;
                }
              >
            >;
          }
        >
      >
    >
  >;
}

let doc: Doc | null = null;

/** Every success example of `operation`, by name, as the contract's OpenAPI document holds them (none
 * for an answer without a body). */
export function contractExamples(operation: string): Readonly<Record<string, unknown>> {
  const op = OPERATIONS.find((o) => o.id === operation);
  if (op === undefined) throw new Error(`${operation} is not in the contract`);
  doc ??= JSON.parse(
    readFileSync(createRequire(import.meta.url).resolve("@monbro/contracts/openapi.json"), "utf8"),
  ) as Doc;
  const answer = doc.paths[op.path]?.[op.method]?.responses[String(op.ok.status)];
  const examples = answer?.content?.["application/json"]?.examples ?? {};
  return Object.fromEntries(Object.entries(examples).map(([name, example]) => [name, example.value]));
}

/** The success example `name` of `operation`, as the contract's OpenAPI document holds it. */
export function contractExample(operation: string, name: string): Record<string, unknown> {
  const value = contractExamples(operation)[name];
  if (typeof value !== "object" || value === null) throw new Error(`${operation} has no example ${name}`);
  return value as Record<string, unknown>;
}
