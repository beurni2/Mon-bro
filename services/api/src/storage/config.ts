// Storage's configuration (ADR-010, ADR-038; docs/plans/stage-1-uploads.md): read once at start
// from the process's environment, and refused whole if anything is off.
// - SUPABASE_URL: the project's address, `https://<ref>.supabase.co`, a public value set in
//   infra/api/fly.toml's [env].
// - SUPABASE_SECRET_KEY: a Supabase secret key (`sb_secret_…`), staged on the API's Fly app by
//   `ops storage` (T57). It acts past Storage's row-level security, so it signs every upload and
//   read URL the API issues, and the worker reads and writes with it. Never logged or answered.
// No error here quotes a value.

export interface StorageConfig {
  /** Storage's REST API: `https://<ref>.supabase.co/storage/v1`, without a trailing slash. */
  readonly base: string;
  readonly secretKey: string;
}

const URL_SHAPE = /^https:\/\/([a-z]{20})\.supabase\.co\/?$/u;
const SECRET_KEY = /^sb_secret_[A-Za-z0-9_-]{8,200}$/u;

export function readStorageConfig(env: Readonly<Record<string, string | undefined>>): StorageConfig {
  const url = env["SUPABASE_URL"];
  const match = url === undefined ? null : URL_SHAPE.exec(url);
  if (!match?.[1]) throw new Error("storage: SUPABASE_URL must be https://<the project's 20-letter ref>.supabase.co");
  const secretKey = env["SUPABASE_SECRET_KEY"];
  if (secretKey === undefined || !SECRET_KEY.test(secretKey)) {
    throw new Error("storage: SUPABASE_SECRET_KEY must be a Supabase secret key (sb_secret_…)");
  }
  return { base: `https://${match[1]}.supabase.co/storage/v1`, secretKey };
}
