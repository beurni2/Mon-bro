// What the app keeps on the phone, all of it in the device's secure storage (docs/TECH-DESIGN.md
// section 4; ADR-008): the session's tokens with the API that issued them, the installation's id,
// a verification in progress until its code expires, and the tokens of a session signed out while
// the server couldn't be reached, until it ends it. An entry that isn't what the app wrote is
// deleted, never trusted. On iOS every entry stays on this phone: never in a backup, never on a new
// phone, so the installation a session is bound to can't move with it. Sign-out clears the
// account's part (T13).
import { randomUUID } from "expo-crypto";
import * as SecureStore from "expo-secure-store";

import { API_URL, isChallenge, type Challenge, type Tokens } from "./api.ts";

const INSTALLATION = "mb.installation";
const SESSION = "mb.session";
const PENDING = "mb.signin.pending";
const REVOKE = "mb.signout.pending";

/** Kept on this phone only, readable after its first unlock (expo-secure-store's iOS option). */
export const KEEP: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

/** The longest a verification in progress is kept, whatever the server's times say. */
export const PENDING_MAX_MS = 15 * 60 * 1000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type StoredSession = {
  access_token: string;
  access_expires_at: string;
  refresh_token: string;
  refresh_expires_at: string;
  phone_suffix: string;
  /** The API that issued it: a build pointed elsewhere never sends it there. */
  api: string;
};

export type Pending = { phone: string; challenge: Challenge; receivedAt: number };

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields => typeof value === "object" && value !== null;

const hasTexts = (value: unknown, keys: readonly string[]): value is Fields =>
  isObject(value) && keys.every((key) => typeof value[key] === "string" && value[key] !== "");

function isStoredSession(value: unknown): value is StoredSession {
  return (
    hasTexts(value, [
      "access_token",
      "access_expires_at",
      "refresh_token",
      "refresh_expires_at",
      "phone_suffix",
      "api",
    ]) && value.api === API_URL
  );
}

const isTokens = (value: unknown): value is Tokens & { api: string } =>
  hasTexts(value, ["access_token", "refresh_token", "api"]) && value.api === API_URL;

function isPending(value: unknown): value is Pending {
  return (
    isObject(value) &&
    typeof value.phone === "string" &&
    /^[0-9]{8}$/.test(value.phone) &&
    typeof value.receivedAt === "number" &&
    isChallenge(value.challenge)
  );
}

let rewritten = false;

/** This installation's id, made once. A stored one that isn't a UUID is replaced; a good one is
 * written again once per launch, so an id stored before `KEEP` takes it on. */
export async function installationId(): Promise<string> {
  const known = await SecureStore.getItemAsync(INSTALLATION);
  if (known && UUID.test(known) && rewritten) return known;
  const id = known && UUID.test(known) ? known : randomUUID();
  await SecureStore.setItemAsync(INSTALLATION, id, KEEP);
  rewritten = true;
  return id;
}

async function read<T>(key: string, shape: (value: unknown) => value is T): Promise<T | null> {
  const raw = await SecureStore.getItemAsync(key);
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    value = null;
  }
  if (shape(value)) return value;
  await SecureStore.deleteItemAsync(key);
  return null;
}

export const readSession = () => read(SESSION, isStoredSession);
export const saveSession = (session: StoredSession) => SecureStore.setItemAsync(SESSION, JSON.stringify(session), KEEP);

/** A verification left before the code was entered, kept until its code expires (the server's two
 * times give its life, never more than PENDING_MAX_MS), then deleted. */
export async function readPending(now = Date.now()): Promise<Pending | null> {
  const pending = await read(PENDING, isPending);
  if (!pending) return null;
  const life = Math.min(
    PENDING_MAX_MS,
    Date.parse(pending.challenge.expires_at) - Date.parse(pending.challenge.server_time),
  );
  if (now - pending.receivedAt >= life || now < pending.receivedAt) {
    await SecureStore.deleteItemAsync(PENDING);
    return null;
  }
  return pending;
}
export const savePending = (pending: Pending) => SecureStore.setItemAsync(PENDING, JSON.stringify(pending), KEEP);
export const clearPending = () => SecureStore.deleteItemAsync(PENDING);

/** A signed-out session's tokens, kept until the server has ended it (`revoke`). */
export const readRevocation = () => read(REVOKE, isTokens);
export const saveRevocation = (tokens: Tokens) =>
  SecureStore.setItemAsync(
    REVOKE,
    JSON.stringify({ access_token: tokens.access_token, refresh_token: tokens.refresh_token, api: API_URL }),
    KEEP,
  );
export const clearRevocation = () => SecureStore.deleteItemAsync(REVOKE);

export async function clearAccount() {
  await Promise.all([SecureStore.deleteItemAsync(SESSION), SecureStore.deleteItemAsync(PENDING)]);
}
