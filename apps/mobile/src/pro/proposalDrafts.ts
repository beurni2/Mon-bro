// The product proposals kept by "Garder le brouillon" (M07 / Produit proposé, F12), each for its
// branch, beyond the launch (T52: drafts survive a restart): their words, the condition, the consent
// and the attributes chosen, never the photo, whose copy goes with the form (src/pro/attach.ts).
// They're kept in the device's secure storage beside Espace Pro's other notes (src/pro/kept.ts),
// named with the session that wrote them and read only in it; sign-out and a session ended elsewhere
// delete them with the account (src/session/storage.ts). A note that isn't what the app wrote is
// deleted, never trusted. Each draft is registered with src/pro/drafts.ts, so M03's switch asks about
// it, and deleting it there deletes it here.
// A draft Stage 1's form kept (slice 6) is read into slice 3b's fields: its "Variante" text is
// dropped, since a variant is now told by the category's attributes.
import * as SecureStore from "expo-secure-store";

import { SIZE_UNITS, type ProposalFields } from "../screens/Proposals.tsx";
import { isOver } from "../session/over.ts";
import { KEEP, PRO_PROPOSALS } from "../session/storage.ts";
import { registerDraft } from "./drafts.ts";

/** The most branches whose drafts are kept, newest last. */
const MOST = 4;
/** Secure storage's comfortable size: past it, the oldest drafts go, then a lone draft's attributes. */
const MOST_BYTES = 2000;

/** Each text's longest, as the form takes it. */
const LONGEST = { product: 80, brand: 60, container: 40, size: 9, count: 4 } as const;
const MODEL_LONGEST = 60;
/** A category schema's most attributes (the contract's), and an attribute value's longest as typed. */
const MOST_ATTRIBUTES = 40;
const VALUE_LONGEST = 40;

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const ATTRIBUTE_KEY = /^[a-z][a-z0-9_]{0,39}$/;

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields => typeof value === "object" && value !== null;

/** This launch's copy of the note, and the session it's for. */
const drafts = new Map<string, ProposalFields>();
let noteTag: string | null = null;
/** Each kept draft's way out of M03's list. */
const registered = new Map<string, () => void>();

function attributesOf(value: unknown): Record<string, string> | null {
  if (value === undefined) return {};
  if (!isObject(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > MOST_ATTRIBUTES) return null;
  const fits = entries.every(
    ([key, one]) => ATTRIBUTE_KEY.test(key) && typeof one === "string" && one !== "" && one.length <= VALUE_LONGEST,
  );
  return fits ? (Object.fromEntries(entries) as Record<string, string>) : null;
}

function fieldsOf(value: unknown): ProposalFields | null {
  if (!isObject(value)) return null;
  const texts = Object.entries(LONGEST).every(([name, most]) => {
    const text = value[name];
    return typeof text === "string" && text.length <= most;
  });
  const model = value.model === undefined || (typeof value.model === "string" && value.model.length <= MODEL_LONGEST);
  const category = value.category === null || (typeof value.category === "string" && ID.test(value.category));
  const unit = value.unit === null || SIZE_UNITS.some((one) => one === value.unit);
  const condition = value.condition === undefined || value.condition === "new" || value.condition === "used";
  const consent = value.consent === undefined || typeof value.consent === "boolean";
  const attributes = attributesOf(value.attributes);
  if (!texts || !model || !category || !unit || !condition || !consent || !attributes) return null;
  return {
    category: value.category as string | null,
    product: value.product as string,
    brand: value.brand as string,
    model: (value.model as string | undefined) ?? "",
    container: value.container as string,
    size: value.size as string,
    unit: value.unit as ProposalFields["unit"],
    count: value.count as string,
    condition: (value.condition as ProposalFields["condition"] | undefined) ?? "new",
    consent: (value.consent as boolean | undefined) ?? false,
    attributes,
  };
}

function register(branchId: string) {
  // One registration per branch: the registry holds several drafts of a branch (an offer's too).
  registered.get(branchId)?.();
  registered.set(
    branchId,
    registerDraft(branchId, {
      kind: "proposal",
      discard: () => {
        void dropProposal(branchId);
      },
    }),
  );
}

/** A text's size in UTF-8, as the store counts it. */
function bytesOf(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

const noteOf = () => JSON.stringify({ tag: noteTag, drafts: Object.fromEntries(drafts) });

/** Forgets one kept draft, here and in M03's list. */
function forget(branchId: string) {
  drafts.delete(branchId);
  registered.get(branchId)?.();
  registered.delete(branchId);
}

async function write(): Promise<void> {
  if (noteTag === null) return;
  // Too large for the store: the oldest drafts go first, then the last one's attributes.
  while (drafts.size > 1 && bytesOf(noteOf()) > MOST_BYTES) {
    const oldest = drafts.keys().next().value;
    if (oldest === undefined) break;
    forget(oldest);
  }
  if (bytesOf(noteOf()) > MOST_BYTES)
    for (const [branchId, fields] of drafts) drafts.set(branchId, { ...fields, attributes: {} });
  if (drafts.size === 0) {
    await SecureStore.deleteItemAsync(PRO_PROPOSALS);
    return;
  }
  await SecureStore.setItemAsync(PRO_PROPOSALS, noteOf(), KEEP);
}

/** Reads the session's drafts at Espace Pro's start, and registers each for its branch. */
export async function restoreProposals(tag: string): Promise<void> {
  drafts.clear();
  // Each earlier registration leaves M03's list too, so none outlives the draft it named.
  for (const remove of registered.values()) remove();
  registered.clear();
  noteTag = tag;
  const raw = await SecureStore.getItemAsync(PRO_PROPOSALS);
  if (!raw) return;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    value = null;
  }
  const entries = isObject(value) && value.tag === tag && isObject(value.drafts) ? Object.entries(value.drafts) : null;
  const read = entries?.map(([branchId, fields]) => [branchId, fieldsOf(fields)] as const);
  if (!read || read.length > MOST || read.some(([branchId, fields]) => !ID.test(branchId) || fields === null)) {
    await SecureStore.deleteItemAsync(PRO_PROPOSALS);
    return;
  }
  for (const [branchId, fields] of read) {
    if (!fields) continue;
    drafts.set(branchId, fields);
    register(branchId);
  }
}

/** The draft kept for a branch, if any. */
export const keptProposal = (branchId: string): ProposalFields | null => drafts.get(branchId) ?? null;

/** Keeps a branch's draft for this launch at once, then on the phone; the oldest of more than
 * `MOST` goes. Nothing is kept for a session that's over. */
export async function keepProposal(tag: string | null, branchId: string, fields: ProposalFields): Promise<void> {
  if (tag !== null && isOver(tag)) return;
  if (tag !== null && tag !== noteTag) {
    drafts.clear();
    noteTag = tag;
  }
  drafts.delete(branchId);
  drafts.set(branchId, { ...fields, attributes: { ...fields.attributes } });
  register(branchId);
  for (const oldest of [...drafts.keys()].slice(0, Math.max(0, drafts.size - MOST))) forget(oldest);
  await write();
}

/** Deletes a branch's draft, here and on the phone. */
export async function dropProposal(branchId: string): Promise<void> {
  registered.get(branchId)?.();
  registered.delete(branchId);
  if (!drafts.delete(branchId)) return;
  await write();
}
