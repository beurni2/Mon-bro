// What the app keeps on the phone. The session's tokens, the installation's id and a verification
// in progress live in the device's secure storage (docs/TECH-DESIGN.md section 4; ADR-008); the
// guest's browsing marker, which holds nothing personal, in ordinary storage. Sign-out clears the
// account's part (T13).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import * as SecureStore from "expo-secure-store";

import type { Challenge } from "./api.ts";

const INSTALLATION = "mb.installation";
const SESSION = "mb.session";
const PENDING = "mb.signin.pending";
const GUEST = "mb.guest";

export type StoredSession = {
  access_token: string;
  access_expires_at: string;
  refresh_token: string;
  refresh_expires_at: string;
  phone_suffix: string;
};

export type Pending = { phone: string; challenge: Challenge; receivedAt: number };

export async function installationId(): Promise<string> {
  const known = await SecureStore.getItemAsync(INSTALLATION);
  if (known) return known;
  const made = randomUUID();
  await SecureStore.setItemAsync(INSTALLATION, made);
  return made;
}

async function readJson<T>(key: string): Promise<T | null> {
  const raw = await SecureStore.getItemAsync(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    await SecureStore.deleteItemAsync(key);
    return null;
  }
}

export const readSession = () => readJson<StoredSession>(SESSION);
export const saveSession = (session: StoredSession) => SecureStore.setItemAsync(SESSION, JSON.stringify(session));

/** A verification left before the code was entered, kept until its code expires. */
export async function readPending(now = Date.now()): Promise<Pending | null> {
  const pending = await readJson<Pending>(PENDING);
  if (!pending) return null;
  const left = Date.parse(pending.challenge.expires_at) - Date.parse(pending.challenge.server_time);
  if (now - pending.receivedAt >= left) {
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

/** Whether this phone has browsed as a guest before (B01 / Invité de retour). */
export async function hasBrowsed(): Promise<boolean> {
  return (await AsyncStorage.getItem(GUEST)) !== null;
}
export const markBrowsed = () => AsyncStorage.setItem(GUEST, "1");
