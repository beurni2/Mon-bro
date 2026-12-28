// What the app keeps on the phone, all of it in the device's secure storage (docs/TECH-DESIGN.md
// section 4; ADR-008): the session's tokens with the API that issued them, the installation's id,
// a verification in progress until its code expires, the tokens of a session signed out while
// the server couldn't be reached, until it ends it, and Espace Pro's notes for the account (the
// branch last chosen, M01's first step until its merchant exists: src/pro/kept.ts; the product
// proposals kept as drafts: src/pro/proposalDrafts.ts). Mes produits' selection alone is in
// AsyncStorage, since it passes secure storage's 2 KB and holds nothing personal
// (src/pro/selection.ts); it goes with the account too. An entry that isn't what the app wrote is
// deleted, never trusted. On iOS every entry stays on this phone: never in a backup, never on a new
// phone, so the installation a session is bound to can't move with it. Sign-out clears the
// account's part (T13).
//
// The session's entry changes one write at a time (`locked`), and each sign-in or sign-out starts a
// new generation: a refresh's tokens are saved only into the session they renew, still stored and
// of the same generation, so a sign-out during a refresh is never undone and another account's
// session is never written over (src/api/session.ts). The entry of a session signed out and still to be
// ended on the server changes the same way.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import * as SecureStore from "expo-secure-store";

import { API_URL, isChallenge, type Challenge, type Tokens } from "./api.ts";

const INSTALLATION = "mb.installation";
const SESSION = "mb.session";
const PENDING = "mb.signin.pending";
const REVOKE = "mb.signout.pending";
/** Espace Pro's notes for the signed-in account, deleted with it (src/pro/kept.ts). */
export const PRO_BRANCH = "mb.pro.branch.v1";
export const PRO_DRAFT = "mb.pro.draft.v1";
/** The product proposals kept as drafts, by branch (src/pro/proposalDrafts.ts). */
export const PRO_PROPOSALS = "mb.pro.proposals.v1";
/** The offers' drafts, by branch and lead (src/pro/offerDrafts.ts). */
export const PRO_OFFERS = "mb.pro.offers.v1";
/** The Plans d'offre being written, by branch and product (src/pro/planDrafts.ts). */
export const PRO_PLANS = "mb.pro.plans.v1";
/** Mes produits' selection, by branch, in AsyncStorage (src/pro/selection.ts). */
export const PRO_SELECTION = "mb.pro.selection.v1";
/** Trouve-moi ça's draft, in AsyncStorage (src/requests/draft.ts). */
export const FIND_DRAFT = "mb.find.draft.v1";
const ACCOUNT_KEYS = [SESSION, PENDING, PRO_BRANCH, PRO_DRAFT, PRO_PROPOSALS, PRO_OFFERS, PRO_PLANS];
/** Deletes the account's notes: secure storage's, and the selection's and Trouve-moi ça's draft in
 * AsyncStorage. */
// The selection note failing to go never stops a sign-out: it's read only in the session that wrote it.
const deleteAccount = () =>
  Promise.all([
    ...ACCOUNT_KEYS.map((key) => SecureStore.deleteItemAsync(key)),
    AsyncStorage.removeItem(PRO_SELECTION).catch(() => undefined),
    AsyncStorage.removeItem(FIND_DRAFT).catch(() => undefined),
  ]);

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
  /** A random id made at sign-in: the cache saved on the phone belongs to it (src/api/cache.ts). A
   * session stored before it existed gets one at launch (`tagSession`). */
  cache_tag?: string;
};

/** A stored session with the generation it was read in. */
export type HeldSession = { session: StoredSession; generation: number };

/** `receivedAt` is the phone's time of day (ms): the stopwatch of a launch means nothing to the next. */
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

let generation = 0;
let queue: Promise<unknown> = Promise.resolve();

/** Runs one change to the session's entry, or to the signed-out one's, after the ones before it, never interleaved with
 * them. */
function locked<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work, work);
  queue = run.catch(() => undefined);
  return run;
}

const writeSession = (session: StoredSession) => SecureStore.setItemAsync(SESSION, JSON.stringify(session), KEEP);

export const readSession = () => locked(() => read(SESSION, isStoredSession));

/** The stored session, with its generation. */
export const readHeld = () =>
  locked(async (): Promise<HeldSession | null> => {
    const session = await read(SESSION, isStoredSession);
    return session ? { session, generation } : null;
  });

/** Signing in: the new session is stored, in a new generation. */
export const saveSession = (session: StoredSession) =>
  locked(async () => {
    generation += 1;
    await writeSession(session);
  });

/** At launch: the stored session, given a cache tag if it was stored before tags existed. */
export const tagSession = (tag: () => string) =>
  locked(async () => {
    const session = await read(SESSION, isStoredSession);
    if (!session || session.cache_tag) return session;
    const tagged = { ...session, cache_tag: tag() };
    await writeSession(tagged);
    return tagged;
  });

type Renewal = Pick<StoredSession, "access_token" | "access_expires_at" | "refresh_token" | "refresh_expires_at">;

/** A refresh's new tokens, saved only if the session they renew is still the one stored: the same
 * generation, and the refresh token that was sent. Answers whether they were saved. */
export const renewSession = (renewed: number, sent: string, tokens: Renewal) =>
  locked(async () => {
    if (renewed !== generation) return false;
    const stored = await read(SESSION, isStoredSession);
    if (!stored || stored.refresh_token !== sent) return false;
    await writeSession({ ...stored, ...tokens });
    return true;
  });

/** The server ended this session: cleared, as a sign-out clears it, only if it's still the one
 * stored. Answers whether it was. */
export const endSession = (ended: number, sent: string, first: () => void) =>
  locked(async () => {
    if (ended !== generation) return false;
    const stored = await read(SESSION, isStoredSession);
    if (!stored || stored.refresh_token !== sent) return false;
    first();
    generation += 1;
    await deleteAccount();
    return true;
  });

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

const writeRevocation = (tokens: Tokens) =>
  SecureStore.setItemAsync(
    REVOKE,
    JSON.stringify({ access_token: tokens.access_token, refresh_token: tokens.refresh_token, api: API_URL }),
    KEEP,
  );

/** A signed-out session's tokens, kept until the server has ended it (`revoke`). */
export const readRevocation = () => locked(() => read(REVOKE, isTokens));
export const saveRevocation = (tokens: Tokens) => locked(() => writeRevocation(tokens));

/** What became of the one the server was asked to end: gone, or the tokens to ask with next time. Only if it's still the
 * one waiting: another session may have been signed out meanwhile, and that one still has to be told. */
export const settleRevocation = (asked: Tokens, left: Tokens | null) =>
  locked(async () => {
    const waiting = await read(REVOKE, isTokens);
    if (waiting?.refresh_token !== asked.refresh_token) return;
    if (left) await writeRevocation(left);
    else await SecureStore.deleteItemAsync(REVOKE);
  });

export const clearAccount = () =>
  locked(async () => {
    generation += 1;
    await deleteAccount();
  });
