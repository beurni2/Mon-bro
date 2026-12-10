// Espace Pro's two notes on the phone, in its secure storage like the session (src/session/storage.ts):
// - the branch the person last chose (M03), so Espace Pro opens there again. It's read only if
//   `GET /v1/me/pro` still lists it (src/pro/context.tsx), and choosing it grants nothing: every
//   command names its branch and the server checks again (T20).
// - M01's first step (the business's name, its number and its categories) until the merchant
//   exists: `POST /v1/merchants` needs the first branch too, so "Enregistrer le dossier" keeps the
//   step here, and the merchant's creation deletes it. A business's number is personal enough to
//   stay out of AsyncStorage (T13). The note also holds the idempotency key of the merchant's
//   creation once step 2 first sends it, so every later try from this note, even after the app was
//   closed or the screen left on a lost answer, is the same command: the server returns its first
//   receipt, or IDEMPOTENCY_MISMATCH if the details changed, never a second business (T54).
// Each note names the session it was written in (its cache tag), and is read only in that session:
// another account on the phone never gets one. Sign-out and a session ended elsewhere delete both
// with the account (`clearAccount`, `endSession`). A note that isn't what the app wrote is deleted,
// never trusted.
import * as SecureStore from "expo-secure-store";

import { KEEP, PRO_BRANCH, PRO_DRAFT } from "../session/storage.ts";

export type Draft = {
  business_name: string;
  business_phone: string;
  category_ids: string[];
  /** The merchant's creation's idempotency key, once step 2 has sent it. */
  key?: string | undefined;
};

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields => typeof value === "object" && value !== null;

async function read(key: string, tag: string): Promise<Fields | null> {
  const raw = await SecureStore.getItemAsync(key);
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    value = null;
  }
  if (!isObject(value) || typeof value.tag !== "string") {
    await SecureStore.deleteItemAsync(key);
    return null;
  }
  return value.tag === tag ? value : null;
}

/** The branch last chosen in this session, if one was. */
export async function readActiveBranch(tag: string): Promise<string | null> {
  const note = await read(PRO_BRANCH, tag);
  return note && typeof note.branch_id === "string" && note.branch_id !== "" ? note.branch_id : null;
}

export const saveActiveBranch = (tag: string, branchId: string) =>
  SecureStore.setItemAsync(PRO_BRANCH, JSON.stringify({ tag, branch_id: branchId }), KEEP);

const isDraft = (value: Fields) =>
  typeof value.business_name === "string" &&
  value.business_name.length <= 80 &&
  typeof value.business_phone === "string" &&
  /^[0-9]{0,8}$/.test(value.business_phone) &&
  Array.isArray(value.category_ids) &&
  value.category_ids.length <= 20 &&
  value.category_ids.every((id) => typeof id === "string" && id !== "") &&
  (value.key === undefined || (typeof value.key === "string" && /^[0-9a-f-]{8,64}$/.test(value.key)));

/** M01's first step, as this session kept it. */
export async function readDraft(tag: string): Promise<Draft | null> {
  const note = await read(PRO_DRAFT, tag);
  if (!note) return null;
  if (!isDraft(note)) {
    await SecureStore.deleteItemAsync(PRO_DRAFT);
    return null;
  }
  return {
    business_name: note.business_name as string,
    business_phone: note.business_phone as string,
    category_ids: [...(note.category_ids as string[])],
    ...(typeof note.key === "string" ? { key: note.key } : {}),
  };
}

export const saveDraft = (tag: string, draft: Draft) =>
  SecureStore.setItemAsync(
    PRO_DRAFT,
    JSON.stringify({
      tag,
      business_name: draft.business_name,
      business_phone: draft.business_phone,
      category_ids: draft.category_ids,
      ...(draft.key ? { key: draft.key } : {}),
    }),
    KEEP,
  );

export const clearDraft = () => SecureStore.deleteItemAsync(PRO_DRAFT);
