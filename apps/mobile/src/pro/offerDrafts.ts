// The offers' drafts (M06 / Rédaction, F22; docs/plans/stage-2-app-offers.md, part 6a), each for its
// branch and lead, beyond the launch (T52: drafts survive a restart): the registration chosen, the
// unit price, the fees, the warranty and the validity, never the stock's confirmation (asked afresh
// each time) nor a photo, whose copy goes with the form (src/pro/picked.ts). A revision's draft names
// the offer and the version it revises: once the offer has moved on, it's dropped, never sent over a
// newer version (T54). The price is the shop's
// own private answer, on the shop's own phone: kept in the device's secure storage beside Espace
// Pro's other notes (src/pro/kept.ts), named with the session that wrote it and read only in it;
// sign-out and a session ended elsewhere delete it with the account (src/session/storage.ts), and its
// offer's send deletes it. A note that isn't what the app wrote is deleted, never trusted. Each draft
// is registered with src/pro/drafts.ts under its branch, so M03's switch asks about it.
import * as SecureStore from "expo-secure-store";

import type { OfferFields } from "../screens/Offers.tsx";
import { KEEP, PRO_OFFERS } from "../session/storage.ts";
import { registerDraft } from "./drafts.ts";

/** The most drafts kept, newest last. */
const MOST = 6;
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const AMOUNT = /^[0-9 ]{0,13}$/;
const MONTHS = /^(?:|[0-9]{1,2})$/;
// One of the four choices, or the exact instant the shop said and confirmed (slice 6's guidance).
const VALIDITY = /^(?:|day|twoDays|threeDays|end|\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?Z)$/;

/** The offer a revision's draft revises, at the version it was read: null for a new offer's draft. */
export type DraftBase = { offer: string; version: number } | null;
type Kept = Omit<OfferFields, "confirmed"> & { base: DraftBase };
type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields => typeof value === "object" && value !== null;

/** This launch's copy of the note, by "branch lead", and the session it's for. */
const drafts = new Map<string, Kept>();
let noteTag: string | null = null;
/** Each kept draft's way out of M03's list. */
const registered = new Map<string, () => void>();

const keyOf = (branchId: string, intentId: string) => `${branchId} ${intentId}`;

const baseOf = (value: unknown): DraftBase | undefined => {
  if (value === null) return null;
  if (!isObject(value)) return undefined;
  const { offer, version } = value;
  return typeof offer === "string" && ID.test(offer) && Number.isSafeInteger(version) && (version as number) >= 1
    ? { offer, version: version as number }
    : undefined;
};

const sameBase = (one: DraftBase, other: DraftBase) =>
  one === null || other === null ? one === other : one.offer === other.offer && one.version === other.version;

function keptOf(value: unknown): Kept | null {
  if (!isObject(value)) return null;
  const { registration, unitPrice, fees, warranty, validity } = value;
  const base = baseOf(value.base);
  const fits =
    base !== undefined &&
    (registration === null || (typeof registration === "string" && ID.test(registration))) &&
    typeof unitPrice === "string" &&
    AMOUNT.test(unitPrice) &&
    typeof fees === "string" &&
    AMOUNT.test(fees) &&
    typeof warranty === "string" &&
    MONTHS.test(warranty) &&
    typeof validity === "string" &&
    VALIDITY.test(validity);
  return fits ? { registration, unitPrice, fees, warranty, validity, base } : null;
}

function register(key: string) {
  registered.get(key)?.();
  const branchId = key.split(" ")[0] ?? "";
  registered.set(
    key,
    registerDraft(branchId, {
      kind: "answer",
      discard: () => {
        void dropKey(key);
      },
    }),
  );
}

function forget(key: string) {
  drafts.delete(key);
  registered.get(key)?.();
  registered.delete(key);
}

async function write(): Promise<void> {
  if (noteTag === null) return;
  if (drafts.size === 0) {
    await SecureStore.deleteItemAsync(PRO_OFFERS);
    return;
  }
  await SecureStore.setItemAsync(
    PRO_OFFERS,
    JSON.stringify({ tag: noteTag, drafts: Object.fromEntries(drafts) }),
    KEEP,
  );
}

/** Reads the session's drafts at Espace Pro's start, and registers each for its branch. */
export async function restoreOffers(tag: string): Promise<void> {
  drafts.clear();
  for (const remove of registered.values()) remove();
  registered.clear();
  noteTag = tag;
  const raw = await SecureStore.getItemAsync(PRO_OFFERS);
  if (!raw) return;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    value = null;
  }
  const entries = isObject(value) && value.tag === tag && isObject(value.drafts) ? Object.entries(value.drafts) : null;
  const read = entries?.map(([key, fields]) => [key, keptOf(fields)] as const);
  const keyFits = (key: string) => {
    const [branchId, intentId, more] = key.split(" ");
    return more === undefined && ID.test(branchId ?? "") && ID.test(intentId ?? "");
  };
  if (!read || read.length > MOST || read.some(([key, fields]) => !keyFits(key) || fields === null)) {
    await SecureStore.deleteItemAsync(PRO_OFFERS);
    return;
  }
  for (const [key, fields] of read) {
    if (!fields) continue;
    drafts.set(key, fields);
    register(key);
  }
}

/** The draft kept for a branch's lead, if any, when it's for `base` (the offer revised at the version
 * read, or null for a new offer); "stale" when it was for another; its stock always to confirm again. */
export function keptOffer(branchId: string, intentId: string, base: DraftBase): OfferFields | "stale" | null {
  const kept = drafts.get(keyOf(branchId, intentId));
  if (!kept) return null;
  if (!sameBase(kept.base, base)) return "stale";
  const { registration, unitPrice, fees, warranty, validity } = kept;
  return { registration, unitPrice, fees, warranty, validity, confirmed: false };
}

/** Keeps a lead's draft for this launch at once, then on the phone; the oldest of more than `MOST`
 * goes. Only for the session the drafts were read for: a session ended meanwhile keeps nothing. */
export async function keepOffer(
  tag: string | null,
  branchId: string,
  intentId: string,
  fields: OfferFields,
  base: DraftBase,
) {
  if (tag === null || tag !== noteTag) return;
  const key = keyOf(branchId, intentId);
  drafts.delete(key);
  drafts.set(key, {
    base,
    registration: fields.registration,
    unitPrice: fields.unitPrice.replace(/[^0-9 ]/gu, "").slice(0, 13),
    fees: fields.fees.replace(/[^0-9 ]/gu, "").slice(0, 13),
    warranty: MONTHS.test(fields.warranty) ? fields.warranty : "",
    validity: VALIDITY.test(fields.validity) ? fields.validity : "",
  });
  register(key);
  for (const oldest of [...drafts.keys()].slice(0, Math.max(0, drafts.size - MOST))) forget(oldest);
  await write();
}

async function dropKey(key: string): Promise<void> {
  registered.get(key)?.();
  registered.delete(key);
  if (!drafts.delete(key)) return;
  await write();
}

/** Deletes a lead's draft, here and on the phone (its offer sent, reconfirmed or withdrawn). */
export const dropOffer = (branchId: string, intentId: string) => dropKey(keyOf(branchId, intentId));

/** Forgets every draft at once, at sign-out, before the account's notes are deleted: nothing kept
 * afterwards (a form's last keep, a write in flight) writes the note again (`keepOffer`). */
export function forgetOffers(): void {
  noteTag = null;
  drafts.clear();
  for (const remove of registered.values()) remove();
  registered.clear();
}
