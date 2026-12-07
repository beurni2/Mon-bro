// Studio's sealed cookies (ADR-033; docs/plans/stage-0-studio-cookies.md). The sign-in steps and
// the session hold the staff member's number and the API's tokens, so each is sealed with
// AES-256-GCM under a key only Studio's server holds: a cookie read off the browser, a request copy
// or a log shows nothing, and works only through Studio's server. The cookie's name is the
// additional data, so a value sealed for one cookie never opens in another. Web Crypto only, the
// same in the proxy and in server actions.
import { ConfigError, showsFixtures } from "./config.ts";

/** Public, and accepted only where Studio shows the contract's fixtures (src/config.ts
 * `showsFixtures`: mock mode against a local API, or no API configured), where no real data flow. */
export const DEVELOPMENT_KEY = new TextEncoder().encode("monbro-studio-dev-key-not-secret");

const VERSION = "v1";
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
/** Under a browser's 4 KB a cookie: a larger session would be dropped without a word. */
export const MAX_SEALED = 3800;

function bytesOf(binary: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/gu, "-").replace(/\//gu, "_").replace(/=+$/u, "");
}

/** A cookie part: strict, unpadded base64url, in its one canonical spelling. */
function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/u.test(text) || text.length % 4 === 1) return null;
  try {
    const standard = text.replace(/-/gu, "+").replace(/_/gu, "/");
    const bytes = bytesOf(atob(standard + "=".repeat((4 - (standard.length % 4)) % 4)));
    return toBase64Url(bytes) === text ? bytes : null;
  } catch {
    return null;
  }
}

/** The configured key: base64 or base64url, padded or not. */
function keyBytes(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/u.test(text)) return null;
  try {
    const standard = text.replace(/-/gu, "+").replace(/_/gu, "/").replace(/=+$/u, "");
    return bytesOf(atob(standard + "=".repeat((4 - (standard.length % 4)) % 4)));
  } catch {
    return null;
  }
}

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, i) => byte === b[i]);

/** The 32-byte key: MONBRO_STUDIO_COOKIE_KEY (base64 or base64url). The development key only where
 * Studio shows the fixtures; anywhere else, whatever NODE_ENV says, a missing, malformed or public
 * key is refused. */
export function cookieKey(env: NodeJS.ProcessEnv = process.env): Uint8Array<ArrayBuffer> {
  const fixtures = showsFixtures(env);
  const configured = env["MONBRO_STUDIO_COOKIE_KEY"];
  if (configured !== undefined && configured !== "") {
    const key = keyBytes(configured);
    if (key?.length !== 32) throw new ConfigError("MONBRO_STUDIO_COOKIE_KEY is not 32 bytes in base64");
    if (!fixtures && same(key, DEVELOPMENT_KEY)) {
      throw new ConfigError("MONBRO_STUDIO_COOKIE_KEY is the public development key");
    }
    return key;
  }
  if (!fixtures) throw new ConfigError("MONBRO_STUDIO_COOKIE_KEY is not set");
  return DEVELOPMENT_KEY;
}

async function aesKey(env: NodeJS.ProcessEnv): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", cookieKey(env), "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** The additional data: the format's version and the cookie's name, so a value opens only in the
 * cookie, and the format, it was sealed for. */
const boundTo = (name: string) => new TextEncoder().encode(`${VERSION}|${name}`);

/** `v1.<nonce>.<ciphertext and tag>`, base64url: what goes in the cookie named `name`. */
export async function seal(name: string, plaintext: string, env: NodeJS.ProcessEnv = process.env): Promise<string> {
  const key = await aesKey(env);
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, additionalData: boundTo(name) },
    key,
    new TextEncoder().encode(plaintext),
  );
  const value = `${VERSION}.${toBase64Url(nonce)}.${toBase64Url(new Uint8Array(sealed))}`;
  if (value.length > MAX_SEALED) throw new Error(`a sealed ${name} would be ${String(value.length)} characters`);
  return value;
}

/** What `seal` put in the cookie named `name`, or null for anything it can't open: another key,
 * another cookie's value, a changed byte, a value in clear, or none. */
export async function unseal(
  name: string,
  value: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): Promise<string | null> {
  const key = await aesKey(env);
  const parts = (value ?? "").split(".");
  if (parts.length !== 3 || parts[0] !== VERSION) return null;
  const nonce = fromBase64Url(parts[1] ?? "");
  const body = fromBase64Url(parts[2] ?? "");
  if (nonce?.length !== NONCE_BYTES || body === null || body.length < TAG_BYTES) return null;
  try {
    const opened = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: nonce, additionalData: boundTo(name) },
      key,
      body,
    );
    return new TextDecoder("utf-8", { fatal: true }).decode(opened);
  } catch {
    return null;
  }
}
