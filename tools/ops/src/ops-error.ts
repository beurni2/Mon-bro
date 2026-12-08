// A refusal or a failure of an `ops` script, meant for the person who started it. Its message names
// variables, files, apps and checks, never a value read from the environment (T57); main.ts prints
// it through the redactor all the same (output.ts). Adapted from Tadayo's tools/ops/src/ops-error.ts
// (beurni2/tadayo at 9e4fda0, ADR-018).

export class OpsError extends Error {
  override readonly name = "OpsError";
}
