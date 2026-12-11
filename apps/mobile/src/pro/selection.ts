// Mes produits' selection on the phone (M07, F05 to F08; cat §5.2; T52, T54): for each branch, the
// products the person ticked with the condition chosen, the shop types picked (a navigation aid,
// which never preselects a product, T65), and the registration in flight: its idempotency key, the
// body it sent and the phone's time of its last try. A retry of the same body reuses the key, so a
// lost answer never registers twice; a changed selection gets a new key, which is safe since the
// server answers `unchanged` for a product already active (one registration per branch, variant
// and condition).
// It's kept in AsyncStorage, not secure storage: a hundred products' cards pass secure storage's
// 2 KB, and nothing in it is personal (catalog cards, ids, conditions). It names the session that
// wrote it (its cache tag) and is read only in it; sign-out and a session ended elsewhere delete it
// with the account (src/session/storage.ts), and a branch Espace Pro no longer lists is dropped. A
// note that isn't what the app wrote is deleted, never trusted.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

import { newCommand } from "../api/commands.ts";
import type { Condition, OwnCard, Selection } from "../api/products.ts";
import { PRO_SELECTION } from "../session/storage.ts";

/** The most products one registration sends (the contract's `maxItems`). */
export const MOST_SELECTED = 100;

export type Picked = { card: OwnCard; condition: Condition };

/** A registration sent whose answer hasn't come: its key and body, and when it was last tried. */
export type InFlight = { key: string; body: string; triedAt: string };

export type BranchSelection = { items: Picked[]; types: string[]; inFlight: InFlight | null };

const EMPTY: BranchSelection = { items: [], types: [], inFlight: null };

const ID = /^[A-Za-z0-9_-]{1,64}$/;

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields => typeof value === "object" && value !== null;
const isText = (value: unknown, most: number): value is string =>
  typeof value === "string" && value !== "" && value.length <= most;

const isAttribute = (value: unknown) =>
  isObject(value) &&
  (value.type === "choice" || value.type === "number" || value.type === "boolean") &&
  typeof value.label === "string" &&
  value.label.length <= 60 &&
  typeof value.display === "string" &&
  value.display.length <= 80 &&
  typeof value.on_card === "boolean" &&
  (value.yes === undefined || typeof value.yes === "boolean");

const isImage = (value: unknown) =>
  isObject(value) &&
  (value.kind === "exact" || value.kind === "representative") &&
  typeof value.alt === "string" &&
  value.alt.length <= 300 &&
  typeof value.url === "string" &&
  value.url.startsWith("https://") &&
  value.url.length <= 500;

const isCard = (value: unknown): value is OwnCard =>
  isObject(value) &&
  isText(value.id, 64) &&
  ID.test(value.id) &&
  isText(value.title, 200) &&
  Array.isArray(value.attributes) &&
  value.attributes.length <= 40 &&
  value.attributes.every(isAttribute) &&
  (value.image === undefined || isImage(value.image));

const isPicked = (value: unknown): value is Picked =>
  isObject(value) && isCard(value.card) && (value.condition === "new" || value.condition === "used");

const isInFlight = (value: unknown): value is InFlight =>
  isObject(value) &&
  isText(value.key, 64) &&
  typeof value.body === "string" &&
  value.body.length <= 20_000 &&
  isText(value.triedAt, 40) &&
  !Number.isNaN(Date.parse(value.triedAt));

function selectionOf(value: unknown): BranchSelection | null {
  if (!isObject(value) || !Array.isArray(value.items) || !Array.isArray(value.types)) return null;
  if (value.items.length > MOST_SELECTED || !value.items.every(isPicked)) return null;
  if (value.types.length > 50 || !value.types.every((one) => isText(one, 64) && ID.test(one))) return null;
  if (value.inFlight !== null && !isInFlight(value.inFlight)) return null;
  return { items: value.items, types: value.types as string[], inFlight: value.inFlight };
}

/** This launch's copy of the note, and the session it's for. */
let noteTag: string | null = null;
let branches = new Map<string, BranchSelection>();
const listeners = new Set<() => void>();

function told() {
  for (const listener of listeners) listener();
}

async function write(): Promise<void> {
  if (noteTag === null) return;
  const kept = [...branches].filter(([, one]) => one.items.length > 0 || one.types.length > 0 || one.inFlight);
  if (kept.length === 0) {
    await AsyncStorage.removeItem(PRO_SELECTION);
    return;
  }
  await AsyncStorage.setItem(PRO_SELECTION, JSON.stringify({ tag: noteTag, branches: Object.fromEntries(kept) }));
}

/** Reads the session's selections at Espace Pro's start. */
export async function restoreSelections(tag: string): Promise<void> {
  noteTag = tag;
  branches = new Map();
  told();
  const raw = await AsyncStorage.getItem(PRO_SELECTION);
  if (!raw) return;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    value = null;
  }
  const entries =
    isObject(value) && value.tag === tag && isObject(value.branches) ? Object.entries(value.branches) : null;
  const read = entries?.map(([branchId, one]) => [branchId, selectionOf(one)] as const);
  if (!read || read.length > 20 || read.some(([branchId, one]) => !ID.test(branchId) || one === null)) {
    await AsyncStorage.removeItem(PRO_SELECTION);
    return;
  }
  if (noteTag !== tag) return;
  for (const [branchId, one] of read) if (one) branches.set(branchId, one);
  told();
}

/** Drops the selections of branches Espace Pro no longer lists. */
export async function keepBranches(listed: readonly string[]): Promise<void> {
  const gone = [...branches.keys()].filter((branchId) => !listed.includes(branchId));
  if (gone.length === 0) return;
  for (const branchId of gone) branches.delete(branchId);
  told();
  await write();
}

/** A branch's selection, as kept. */
export const selectionAt = (branchId: string): BranchSelection => branches.get(branchId) ?? EMPTY;

/** Changes a branch's selection for this launch at once, then on the phone. */
async function update(branchId: string, change: (now: BranchSelection) => BranchSelection): Promise<void> {
  branches.set(branchId, change(selectionAt(branchId)));
  told();
  await write();
}

const sameRow = (one: Picked, variantId: string) => one.card.id === variantId;

/** Ticks a product with its condition, or changes its condition; past `MOST_SELECTED`, nothing. */
export const pick = (branchId: string, card: OwnCard, condition: Condition) =>
  update(branchId, (now) => {
    const at = now.items.findIndex((one) => sameRow(one, card.id));
    if (at === -1 && now.items.length >= MOST_SELECTED) return now;
    const items = [...now.items];
    if (at === -1) items.push({ card, condition });
    else items[at] = { card, condition };
    return { ...now, items };
  });

/** Unticks a product. */
export const unpick = (branchId: string, variantId: string) =>
  update(branchId, (now) => ({ ...now, items: now.items.filter((one) => !sameRow(one, variantId)) }));

/** The shop types chosen on F04. */
export const chooseTypes = (branchId: string, types: readonly string[]) =>
  update(branchId, (now) => ({ ...now, types: [...types] }));

/** What a registration of the selection sends. */
export const selectionsOf = (items: readonly Picked[]): Selection[] =>
  items.map((one) => ({ variant_id: one.card.id, condition: one.condition }));

/** The key for sending the selection now: the one in flight if it sent this same body, else a new
 * one, written with the body and the try's time before anything is sent. */
export async function holdRegistration(branchId: string, triedAt: string): Promise<{ key: string; body: Selection[] }> {
  const now = selectionAt(branchId);
  const body = selectionsOf(now.items);
  const text = JSON.stringify(body);
  const key = now.inFlight?.body === text ? now.inFlight.key : newCommand().key;
  await update(branchId, (one) => ({ ...one, inFlight: { key, body: text, triedAt } }));
  return { key, body };
}

/** The registration answered: the rows it settled leave the selection, and nothing is in flight. */
export const settleRegistration = (branchId: string, settled: readonly string[]) =>
  update(branchId, (now) => ({
    ...now,
    items: now.items.filter((one) => !settled.includes(one.card.id)),
    inFlight: null,
  }));

/** The registration was refused on its merits: nothing is in flight, the selection stays. */
export const dropInFlight = (branchId: string) => update(branchId, (now) => ({ ...now, inFlight: null }));

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** A branch's selection, kept up to date. */
export function useSelection(branchId: string | null): BranchSelection {
  return useSyncExternalStore(
    subscribe,
    () => (branchId ? selectionAt(branchId) : EMPTY),
    () => EMPTY,
  );
}

/** Forgets this launch's copy (sign-out): the phone's note goes with the account. */
export function forgetSelections(): void {
  noteTag = null;
  branches = new Map();
  told();
}
