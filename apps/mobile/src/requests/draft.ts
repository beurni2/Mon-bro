// Trouve-moi ça's draft on the phone (B05; docs/plans/stage-2-app-requests.md, part 4a): the
// buyer's words, the catalog entry chosen (a family or a model, by its id and title, with the
// version read when the read gave one; never its photo, which part 4b reads again with the entry, so
// a photo Studio withdrew gives way to the placeholder, T71) and the phone's time it was kept, which
// B05 / Brouillon hors ligne shows. It belongs to Trouve-moi ça alone (T66): Le Prix du Jour and Les
// bons plans keep their own. A draft kept more than `KEPT_DAYS` ago is deleted when read, so a
// shared phone doesn't keep a guest's words for the next.
// It's kept in AsyncStorage under the session that wrote it (its cache tag, or "guest") and read
// only in that session: a note with another tag, or one that isn't what the app wrote, is deleted,
// never trusted. Sign-out and a session ended elsewhere delete it with the account
// (src/session/storage.ts). Part 4b adds the composer's fields (`terms`, src/requests/terms.ts):
// the answers on the product's attributes, the condition, quantity, warranty, alternatives, the
// buyer's description, the private budget (T8: on this phone, for this session, never in a shop's
// view) and the reference photo's upload by its id alone, once the server has it. Part 4c adds the
// zones added to this request only (`extraZones`, T17: Mes zones never change here), and carries a
// guest's draft into the account at sign-in: B06's "Continuer vers les zones" marks it
// (`carryUntil`, a code's life), and the first signed-in read before then takes it; a draft not
// marked, or marked too long ago, is deleted as before, so a shared phone never hands one person's
// words to the next account.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import { keys } from "../api/keys.ts";
import { FIND_DRAFT, PENDING_MAX_MS } from "../session/storage.ts";
import { GUEST_TAG } from "../session/SessionProvider.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { MOST_DESCRIPTION, MOST_NUMBER, type Answer, type Terms } from "./terms.ts";

/** The most a search's words hold: `searchCatalog`'s `q`. */
export const MOST_WORDS = 100;

/** The longest a draft is kept, by the phone's clock. */
export const KEPT_DAYS = 7;

/** The longest title kept: a catalog title is a product's name and a few attributes. */
const MOST_TITLE = 200;

/** The entry chosen, as B05 showed it, with the version it read when it had one (T64). */
export type Chosen = {
  kind: "family" | "variant";
  id: string;
  title: string;
  version?: number | undefined;
};

/** A zone added to this request only (B07), by id and name. */
export type ExtraZone = { id: string; name: string };

export type FindDraft = {
  words: string;
  chosen: Chosen | null;
  keptAt: string;
  terms?: Terms | undefined;
  /** Part 4c: the zones added to this request (T17). */
  extraZones?: readonly ExtraZone[] | undefined;
  /** A guest's draft on its way through sign-in: carried into the account until then. */
  carryUntil?: string | undefined;
};

/** The most zones a request adds (`extra_zone_ids`). */
export const MOST_EXTRA_ZONES = 50;
/** The longest a zone's name kept. */
const MOST_ZONE_NAME = 80;

const ID = /^[A-Za-z0-9_-]{1,64}$/;

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields => typeof value === "object" && value !== null;

function chosenOf(value: unknown): Chosen | null | undefined {
  if (value === null) return null;
  if (
    !isObject(value) ||
    (value.kind !== "family" && value.kind !== "variant") ||
    typeof value.id !== "string" ||
    !ID.test(value.id) ||
    typeof value.title !== "string" ||
    value.title === "" ||
    value.title.length > MOST_TITLE ||
    (value.version !== undefined &&
      (typeof value.version !== "number" || !Number.isSafeInteger(value.version) || value.version < 1))
  )
    return undefined;
  return {
    kind: value.kind,
    id: value.id,
    title: value.title,
    ...(typeof value.version === "number" ? { version: value.version } : {}),
  };
}

const KEY = /^[a-z][a-z0-9_]{0,39}$/;
const MOST_ANSWERS = 40;

function answersOf(value: unknown): Record<string, Answer> | undefined {
  if (!isObject(value)) return undefined;
  const entries = Object.entries(value);
  if (entries.length > MOST_ANSWERS) return undefined;
  const answers: Record<string, Answer> = {};
  for (const [key, answer] of entries) {
    if (
      !KEY.test(key) ||
      !isObject(answer) ||
      typeof answer.value !== "string" ||
      answer.value === "" ||
      answer.value.length > MOST_NUMBER * 4 ||
      typeof answer.required !== "boolean"
    )
      return undefined;
    answers[key] = { value: answer.value, required: answer.required };
  }
  return answers;
}

const isOneOf =
  <T extends string>(...values: T[]) =>
  (value: unknown): value is T =>
    typeof value === "string" && (values as string[]).includes(value);
const isCondition = isOneOf("new", "used", "either");
const isWarranty = isOneOf("not_needed", "preferred", "required");
/** Figures as the composer keeps them: at most `most` whole, and a decimal part of two at most,
 * kept to be refused rather than joined (src/requests/terms.ts `budgetText`). */
const isFigures = (value: unknown, most: number): value is string =>
  typeof value === "string" && /^\d*(,\d{0,2})?$/.test(value) && (value.split(",")[0] ?? "").length <= most;

/** The composer's fields as the app wrote them, or undefined for a note it can't trust. */
function termsOf(value: unknown): Terms | undefined {
  if (!isObject(value)) return undefined;
  const answers = answersOf(value.answers);
  if (
    typeof value.entryId !== "string" ||
    !ID.test(value.entryId) ||
    answers === undefined ||
    !isCondition(value.condition) ||
    !isFigures(value.quantity, 4) ||
    !(value.budgetFor === undefined || isFigures(value.budgetFor, 4)) ||
    !isWarranty(value.warranty) ||
    typeof value.alternatives !== "boolean" ||
    typeof value.description !== "string" ||
    value.description.length > MOST_DESCRIPTION ||
    !isFigures(value.budget, 10) ||
    !(value.photoId === null || (typeof value.photoId === "string" && ID.test(value.photoId)))
  )
    return undefined;
  return {
    entryId: value.entryId,
    answers,
    condition: value.condition,
    quantity: value.quantity,
    warranty: value.warranty,
    alternatives: value.alternatives,
    description: value.description,
    budget: value.budget,
    budgetFor: typeof value.budgetFor === "string" ? value.budgetFor : value.quantity,
    photoId: value.photoId,
  };
}

/** The zones added as the app wrote them, or undefined for a list it can't trust. */
function extraZonesOf(value: unknown): ExtraZone[] | undefined {
  if (!Array.isArray(value) || value.length > MOST_EXTRA_ZONES) return undefined;
  const zones: ExtraZone[] = [];
  for (const zone of value as unknown[]) {
    if (
      !isObject(zone) ||
      typeof zone.id !== "string" ||
      !ID.test(zone.id) ||
      typeof zone.name !== "string" ||
      zone.name === "" ||
      zone.name.length > MOST_ZONE_NAME ||
      zones.some((one) => one.id === zone.id)
    )
      return undefined;
    zones.push({ id: zone.id, name: zone.name });
  }
  return zones;
}

/** The draft as the app wrote it, field by field, or null for none, one kept too long ago or a note
 * it can't trust. */
function draftOf(value: unknown): FindDraft | null {
  if (!isObject(value)) return null;
  const chosen = chosenOf(value.chosen);
  const terms = value.terms === undefined ? undefined : termsOf(value.terms);
  if (value.terms !== undefined && terms === undefined) return null;
  const extraZones = value.extraZones === undefined ? undefined : extraZonesOf(value.extraZones);
  if (value.extraZones !== undefined && extraZones === undefined) return null;
  if (
    value.carryUntil !== undefined &&
    (typeof value.carryUntil !== "string" || Number.isNaN(Date.parse(value.carryUntil)))
  )
    return null;
  if (
    typeof value.words !== "string" ||
    value.words.length > MOST_WORDS ||
    chosen === undefined ||
    typeof value.keptAt !== "string" ||
    Number.isNaN(Date.parse(value.keptAt)) ||
    Date.now() - Date.parse(value.keptAt) > KEPT_DAYS * 24 * 60 * 60 * 1000
  )
    return null;
  return {
    words: value.words,
    chosen,
    keptAt: value.keptAt,
    ...(terms ? { terms } : {}),
    ...(extraZones && extraZones.length > 0 ? { extraZones } : {}),
    ...(typeof value.carryUntil === "string" ? { carryUntil: value.carryUntil } : {}),
  };
}

/** Whether a guest's draft may still go into the account signing in: marked, and within its time. */
const carried = (draft: FindDraft) =>
  draft.carryUntil !== undefined &&
  Date.now() < Date.parse(draft.carryUntil) &&
  Date.parse(draft.carryUntil) - Date.now() <= PENDING_MAX_MS;

/** The draft kept for this session, or null; a note of another session's is deleted, but for a
 * guest's draft marked to carry, which the account signing in takes once (its mark goes). */
export async function readDraft(tag: string): Promise<FindDraft | null> {
  const raw = await AsyncStorage.getItem(FIND_DRAFT);
  if (raw === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    value = null;
  }
  if (isObject(value) && value.tag === GUEST_TAG && tag !== GUEST_TAG) {
    const guest = draftOf(value.draft);
    if (guest && carried(guest)) {
      const taken = { ...guest };
      delete taken.carryUntil;
      await saveDraft(tag, taken);
      return taken;
    }
  }
  const draft = isObject(value) && value.tag === tag ? draftOf(value.draft) : null;
  if (!draft) await AsyncStorage.removeItem(FIND_DRAFT);
  return draft;
}

/** Marks a guest's draft to go into the account signing in, for a code's life (B06's "Continuer
 * vers les zones" before sign-in). */
export const carryUntil = () => new Date(Date.now() + PENDING_MAX_MS).toISOString();

export async function saveDraft(tag: string, draft: FindDraft): Promise<void> {
  await AsyncStorage.setItem(FIND_DRAFT, JSON.stringify({ tag, draft }));
}

/** The session's draft, and a way to keep a new one (saved, then shown at once) or to delete it.
 * A draft kept without `terms` keeps the composer's fields already kept: B05's words and choice
 * don't undo them (a product's own answers go with `termsFor` when another product is chosen).
 * So with the zones added and a guest's mark: kept unless given. Without a session read yet,
 * nothing is read or kept. */
export function useFindDraft(): {
  draft: FindDraft | null | undefined;
  keep: (draft: FindDraft) => Promise<void>;
  drop: () => Promise<void>;
} {
  const { cacheTag } = useSession();
  const client = useQueryClient();
  const tag = cacheTag ?? "";
  const read = useQuery({
    queryKey: keys.findDraft(tag),
    queryFn: () => readDraft(tag),
    enabled: cacheTag !== null,
    networkMode: "always",
    staleTime: Infinity,
  });
  const keep = useCallback(
    async (draft: FindDraft) => {
      if (cacheTag === null) return;
      const now = client.getQueryData<FindDraft | null>(keys.findDraft(cacheTag));
      const terms = "terms" in draft ? draft.terms : now?.terms;
      const extraZones = "extraZones" in draft ? draft.extraZones : now?.extraZones;
      const carry = "carryUntil" in draft ? draft.carryUntil : now?.carryUntil;
      const next: FindDraft = {
        ...draft,
        ...(terms ? { terms } : {}),
        ...(extraZones && extraZones.length > 0 ? { extraZones } : {}),
        ...(carry ? { carryUntil: carry } : {}),
      };
      if (!terms) delete next.terms;
      if (!extraZones || extraZones.length === 0) delete next.extraZones;
      if (!carry) delete next.carryUntil;
      // Shown first, then written: a keep that follows at once (B05's leaving under the composer)
      // builds on this one, not on the draft before it. One the phone couldn't write is taken back,
      // unless another came after it.
      const key = keys.findDraft(cacheTag);
      const before = client.getQueryData<FindDraft | null>(key);
      client.setQueryData(key, next);
      try {
        await saveDraft(cacheTag, next);
      } catch (error) {
        if (client.getQueryData(key) === next) client.setQueryData(key, before ?? null);
        throw error;
      }
    },
    [cacheTag, client],
  );
  const drop = useCallback(async () => {
    if (cacheTag === null) return;
    await AsyncStorage.removeItem(FIND_DRAFT);
    client.setQueryData(keys.findDraft(cacheTag), null);
  }, [cacheTag, client]);
  return { draft: read.data, keep, drop };
}
