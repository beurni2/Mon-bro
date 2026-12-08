// What the app keeps on the phone, all of it in the device's secure storage (docs/TECH-DESIGN.md
// section 4; ADR-008): the session's tokens, the installation's id, and a verification in progress
// until its code expires. An entry that isn't what the app wrote is deleted, never trusted.
// Sign-out clears the account's part (T13).
import { randomUUID } from "expo-crypto";
import * as SecureStore from "expo-secure-store";

import { isChallenge, type Challenge } from "./api.ts";

const INSTALLATION = "mb.installation";
const SESSION = "mb.session";
const PENDING = "mb.signin.pending";

export type StoredSession = {
  access_token: string;
  access_expires_at: string;
  refresh_token: string;
  refresh_expires_at: string;
  phone_suffix: string;
};

export type Pending = { phone: string; challenge: Challenge; receivedAt: number };

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields => typeof value === "object" && value !== null;

function isStoredSession(value: unknown): value is StoredSession {
  return (
    isObject(value) &&
    ["access_token", "access_expires_at", "refresh_token", "refresh_expires_at", "phone_suffix"].every(
      (key) => typeof value[key] === "string" && value[key] !== "",
    )
  );
}

function isPending(value: unknown): value is Pending {
  return (
    isObject(value) &&
    typeof value.phone === "string" &&
    /^[0-9]{8}$/.test(value.phone) &&
    typeof value.receivedAt === "number" &&
    isChallenge(value.challenge)
  );
}

export async function installationId(): Promise<string> {
  const known = await SecureStore.getItemAsync(INSTALLATION);
  if (known) return known;
  const made = randomUUID();
  await SecureStore.setItemAsync(INSTALLATION, made);
  return made;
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
export const saveSession = (session: StoredSession) => SecureStore.setItemAsync(SESSION, JSON.stringify(session));

/** A verification left before the code was entered, kept until its code expires (the server's two
 * times give its life), then deleted. */
export async function readPending(now = Date.now()): Promise<Pending | null> {
  const pending = await read(PENDING, isPending);
  if (!pending) return null;
  const life = Date.parse(pending.challenge.expires_at) - Date.parse(pending.challenge.server_time);
  if (now - pending.receivedAt >= life || now < pending.receivedAt) {
    await SecureStore.deleteItemAsync(PENDING);
    return null;
  }
  return pending;
}
export const savePending = (pending: Pending) => SecureStore.setItemAsync(PENDING, JSON.stringify(pending));
export const clearPending = () => SecureStore.deleteItemAsync(PENDING);

export async function clearAccount() {
  await Promise.all([SecureStore.deleteItemAsync(SESSION), SecureStore.deleteItemAsync(PENDING)]);
}
