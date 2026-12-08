// The TLS of every link to Supabase's session pooler (docs/plans/stage-0-ops.md section 1; T57):
// the API's (./connection.ts) and the `ops` scripts' (tools/ops). Adapted from Tadayo's
// packages/domain/src/db/ssl.ts (beurni2/tadayo at 9e4fda0, ADR-018).
//
// The TLS checks the server, not only the wire: its chain must end at Supabase's root, the one
// certificate in supabase-root-2021.crt beside this file, and its name must be the host dialled.
// Encryption alone wouldn't do: whoever answered in the pooler's place would be believed, and would
// be sent `monbro_app`'s proof of its password. The root is the file Supabase's dashboard links every
// project to ("Download certificate"). Nothing in the environment can widen or loosen it: a `ca`
// given to Node replaces its whole store (NODE_EXTRA_CA_CERTS included), and `rejectUnauthorized` is
// set, not left to NODE_TLS_REJECT_UNAUTHORIZED.

import { X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Supabase's root, as a file: psql takes it so (PGSSLROOTCERT), postgres.js as text. */
export const SUPABASE_ROOT_CA_PATH = fileURLToPath(new URL("./supabase-root-2021.crt", import.meta.url));

/**
 * The SHA-256 of the root, as Node writes it (`X509Certificate.fingerprint256`): Supabase Root 2021
 * CA, valid to 2031-04-26. Pinned by its content, not its name: Supabase has a second root with the
 * same name and another key.
 */
export const SUPABASE_ROOT_CA_SHA256 =
  "80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA";

/** One certificate in PEM and nothing else. Base64 has no `-`, so a second block, a key or a line of text doesn't match. */
const ONE_CERTIFICATE = /^-----BEGIN CERTIFICATE-----\r?\n[A-Za-z0-9+/=\r\n]+-----END CERTIFICATE-----(\r?\n)?$/u;

/**
 * Throws unless `pem` is exactly one certificate, the pinned root. So an empty file (which Node would
 * read as no `ca` at all, and trust its whole store), a second certificate beside the root, a key, or
 * another root never reaches the driver.
 */
export function checkPinnedRoot(pem: string): void {
  const refused = (why: string) => new Error(`tls: supabase-root-2021.crt isn't Supabase's root: ${why}`);
  if (!ONE_CERTIFICATE.test(pem)) throw refused("it must be one certificate in PEM, and nothing else");
  let fingerprint: string;
  try {
    fingerprint = new X509Certificate(pem).fingerprint256;
  } catch {
    throw refused("it doesn't read as a certificate");
  }
  if (fingerprint !== SUPABASE_ROOT_CA_SHA256) throw refused(`its SHA-256 is ${fingerprint}`);
}

let root: string | undefined;

/** Supabase's root as text, read once from the file beside this one, and checked. */
export function supabaseRootCa(): string {
  if (root === undefined) {
    const pem = readFileSync(SUPABASE_ROOT_CA_PATH, "utf8");
    checkPinnedRoot(pem);
    root = pem;
  }
  return root;
}

/** What postgres.js's `ssl` takes to trust only one root and refuse a server it doesn't vouch for. */
export interface PinnedTls {
  /** Frozen, though the type can't say so: postgres.js's `ssl` takes a mutable list. */
  readonly ca: string[];
  readonly rejectUnauthorized: true;
}

/**
 * The TLS options that trust `pem` alone. Nothing else is set: postgres.js spreads these over its own
 * `{ socket, servername }`, where servername is the host dialled, so a `servername` or
 * `checkServerIdentity` here would replace the name Node checks the certificate against.
 */
export function tlsPinnedTo(pem: string): PinnedTls {
  return Object.freeze({ ca: Object.freeze([pem]) as string[], rejectUnauthorized: true as const });
}

/** The TLS of every link to Supabase's pooler: its chain to Supabase's root, and its name. */
export function poolerTls(): PinnedTls {
  return tlsPinnedTo(supabaseRootCa());
}
