// Studio's sealed cookies (ADR-033; docs/plans/stage-0-studio-cookies.md). The sign-in steps and
// the session hold the staff member's number and the API's tokens, so each is sealed with
// AES-256-GCM under a key only Studio's server holds: a cookie read off the browser, a request copy
// or a log shows nothing, and works only through Studio's server. The cookie's name is the
// additional data, so a value sealed for one cookie never opens in another. Web Crypto only, the
// same in the proxy and in server actions.
import { ConfigError, mockMode } from "./config.ts";

/** Public, and accepted only outside production or in mock mode against a local API, where no real
 * data flows (src/config.ts `mockMode`). */
export const DEVELOPMENT_KEY = new TextEncoder().encode("monbro-studio-dev-key-not-secret");

const VERSION = "v1";
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

function fromBase64(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/u.test(text)) return null;
  const standard = text.replace(/-/gu, "+").replace(/_/gu, "/").replace(/=+$/u, "");
  try {
    const binary = atob(standard + "=".repeat((4 - (standard.length % 4)) % 4));
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/gu, "-").replace(/\//gu, "_").replace(/=+$/u, "");
}

/** The 32-byte key: MONBRO_STUDIO_COOKIE_KEY (base64 or base64url), required in production;
 * the development key elsewhere, and in mock mode against a local API. */
export function cookieKey(env: NodeJS.ProcessEnv = process.env): Uint8Array<ArrayBuffer> {
  const configured = env["MONBRO_STUDIO_COOKIE_KEY"];
  if (configured !== undefined && configured !== "") {
    const key = fromBase64(configured);
    if (key?.length !== 32) throw new ConfigError("MONBRO_STUDIO_COOKIE_KEY is not 32 bytes in base64");
    return key;
  }
  if (env["NODE_ENV"] === "production" && !mockMode(env)) {
    throw new ConfigError("MONBRO_STUDIO_COOKIE_KEY is not set");
  }
  return DEVELOPMENT_KEY;
}

async function aesKey(env: NodeJS.ProcessEnv): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", cookieKey(env), "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** `v1.<nonce>.<ciphertext and tag>`, base64url: what goes in the cookie named `name`. */
export async function seal(name: string, plaintext: string, env: NodeJS.ProcessEnv = process.env): Promise<string> {
  const key = await aesKey(env);
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, additionalData: new TextEncoder().encode(name) },
    key,
    new TextEncoder().encode(plaintext),
  );
  return `${VERSION}.${toBase64Url(nonce)}.${toBase64Url(new Uint8Array(sealed))}`;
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
  const nonce = fromBase64(parts[1] ?? "");
  const body = fromBase64(parts[2] ?? "");
  if (nonce?.length !== NONCE_BYTES || body === null || body.length < TAG_BYTES) return null;
  try {
    const opened = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: nonce, additionalData: new TextEncoder().encode(name) },
      key,
      body,
    );
    return new TextDecoder("utf-8", { fatal: true }).decode(opened);
  } catch {
    return null;
  }
}
