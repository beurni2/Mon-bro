// What an `ops` script may print (T13, T57). The scripts never print a secret on purpose; this is
// the second lock, for one printed by accident: a driver's error, a child process's output, an
// answer's body. Every line goes through a redactor, which holds back the value of each secret
// variable (a connection string's password also on its own, as written and decoded), each value a
// script generates (`hold`), and the shapes of the secrets the environment might not hold: tokens,
// keys, a SCRAM verifier, a connection string's user and password, and a +226 number but its last
// two digits. Adapted from Tadayo's tools/ops/src/output.ts (beurni2/tadayo at 9e4fda0, ADR-018).

import { describeDatabaseError, errorKind } from "@monbro/api";
import { OpsError } from "./ops-error.ts";

export const REDACTED = "[redacted]";

/** The variables whose values are secrets, as the scripts read them (docs/plans/stage-0-ops.md section 4). */
export const SECRET_VARIABLES = [
  "DATABASE_ADMIN_URL",
  "DATABASE_APP_PASSWORD",
  "SUPABASE_ACCESS_TOKEN",
  "SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SECRET_KEY",
  "DEV_TEST_CODES",
  "CLOUDFLARE_ACCOUNT_ID",
  "CLOUDFLARE_AI_TOKEN",
  "FLY_API_TOKEN_ORG",
  "FLY_API_TOKEN_API",
  "FLY_API_TOKEN_SITE",
  "FLY_API_TOKEN_STUDIO",
] as const;

// A value shorter than this is no secret anyone would set, and a hole where it appears would blank
// ordinary words. A test code pair (`+226XXXXXXXX:NNNNNN`) is longer.
const SHORTEST = 8;

const PATTERNS: readonly [RegExp, string][] = [
  [/\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/gu, REDACTED], // a JWT: a legacy key, a user's token
  [/\bsb_(?:secret|publishable)_[\w-]+/gu, REDACTED], // a Supabase API key
  [/\bsbp_[0-9a-f]{20,}/gu, REDACTED], // a Supabase access token
  [/FlyV1 [\w+/=,-]+/gu, REDACTED], // a Fly token
  [/\bfm[12][ar]?_[\w+/=-]{16,}/gu, REDACTED],
  [/\bcf(?:k|[ua]t)_[A-Za-z0-9_-]{16,}/gu, REDACTED], // a Cloudflare key or API token
  [/SCRAM-SHA-256\$[\w+/=:$-]+/gu, REDACTED], // a role's password as Postgres stores it
  [/(\b[a-z][a-z0-9+.-]*:\/\/)[^/\s'"@]*@/giu, `$1${REDACTED}@`], // a connection string's user and password
  [/(?<![\w-])[A-Za-z0-9_-]{43}(?![\w-])/gu, REDACTED], // a 32-byte key in base64url
  [/\+226[0-9]{6}([0-9]{2})(?![0-9])/gu, "[a number ending $1]"], // a phone number (T13)
];

/** A connection string's password as it is written in the string and as it is decoded. */
function passwordForms(value: string): string[] {
  let password: string;
  try {
    password = new URL(value).password;
  } catch {
    return [];
  }
  const forms = [password];
  try {
    forms.push(decodeURIComponent(password));
  } catch {
    // not percent-encoded
  }
  return forms;
}

export interface Redactor {
  /** `line` with every secret held back. */
  readonly line: (line: string) => string;
  /** Holds back `value` from now on: a key a script generated, a URL it built. */
  readonly hold: (value: string) => void;
}

/** A redactor that knows the secret variables of `env`. */
export function redactor(env: Readonly<Record<string, string | undefined>>): Redactor {
  const values = new Set<string>();
  const hold = (value: string) => {
    if (value.length >= SHORTEST) values.add(value);
    // A connection string's password on its own, as written and decoded: a driver's message quotes
    // either. Its user stays: it names no secret.
    for (const form of passwordForms(value)) if (form.length >= SHORTEST) values.add(form);
  };
  for (const name of SECRET_VARIABLES) {
    const value = env[name];
    if (value === undefined) continue;
    hold(value);
    // The test codes' pairs one by one, as an error about one would quote it.
    if (name === "DEV_TEST_CODES") for (const pair of value.split(",")) hold(pair.trim());
  }
  return {
    hold,
    line: (line) => {
      // The longest first, so a value inside another is held back whole.
      let out = line;
      for (const value of [...values].sort((a, b) => b.length - a.length)) out = out.split(value).join(REDACTED);
      for (const [pattern, replacement] of PATTERNS) out = out.replace(pattern, replacement);
      return out;
    },
  };
}

/** A database's error carries a SQLSTATE; its message is the server's, which can quote a row. */
function fromDatabase(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && /^[0-9A-Z]{5}$/u.test(code);
}

/**
 * The API's own message (its migrations', connection's, clocks' and keys'), which names no value;
 * undefined for any other error. A database's error is never one, whatever its message begins
 * with, since a function's RAISE can begin its message as the API does and go on with a row.
 */
export function apiMessage(error: unknown): string | undefined {
  if (!(error instanceof Error) || fromDatabase(error)) return undefined;
  return /^(?:migrate|connection|time|tls|auth): /u.test(error.message) ? error.message : undefined;
}

/**
 * What a failure prints, before the redactor, and never its stack: an OpsError's message, and the
 * API's own (`apiMessage`); any other error only by its class and codes, since a driver's message
 * can quote a row's values (T13).
 */
export function failureText(error: unknown): string {
  if (error instanceof OpsError) return error.message;
  const own = apiMessage(error);
  if (own !== undefined) return own;
  return `ops: the script failed (${fromDatabase(error) ? describeDatabaseError(error) : errorKind(error)})`;
}
