// Trouve-moi ça's draft on the phone (B05; docs/plans/stage-2-app-requests.md, part 4a): the
// buyer's words and their price (ADR-097), the catalog entry chosen (a family or a model, by its id and title, with the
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
// zones added to this request only (`extraZones`, T17: Mes zones never change here); the key of an
// « Envoyer ma demande » whose answer never came (`pending`, T54), with what it sent, so a try after
// leaving the page or restarting the app sends that again under that key, whatever was read since,
// and the server answers with the request it made, never a second one; and carries a guest's
// draft into the account at sign-in: the page that opens it marks the draft (`carryUntil`, a
// code's life), and only that sign-in takes it (`settleGuestDraft`, from B02); any
// other sign-in deletes it, as does a mark too old, so a shared phone never hands one person's
// words to the next account. Part 4d adds the suggestion of a missing product the draft waits on
// (`suggestion`: its id, the product's name and brand, as B06 / Suggestion envoyée and Recherches'
// card show them), and the key of a suggestion whose answer never came (`suggesting`, T54), with a
// mark of what it sent and the fields themselves, until the answer comes, so a try after a restart
// opens B06 on what went and sends the same key while the suggestion is the same. A draft waits on a
// suggestion only while it names no entry (`waitsOn`): a keep that names one, or changes the words,
// drops the suggestion and its pending key unless it gives them. Stage 2A's slice 3 adds the
// buyer's Trouve-moi ça session (`guidance`: its id and the version last read, never what it holds,
// which stays in memory, T68; src/requests/FindFlow.tsx), and a signed-in buyer's words up to the
// message's limit (`MOST_MESSAGE`, 500); a search sent to the catalog takes its first `MOST_WORDS`.
// "Continuer" from the guidance keeps what the buyer confirmed as the composer's fields, each answer
// with where it came from (`Answer.source`, src/requests/guided.ts `composedOf`).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import { MOST_MESSAGE } from "../api/guidance.ts";
import { keys } from "../api/keys.ts";
import { isOver } from "../session/over.ts";
import { FIND_DRAFT, PENDING_MAX_MS } from "../session/storage.ts";
import { GUEST_TAG } from "../session/SessionProvider.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { MOST_DESCRIPTION, MOST_NUMBER, WANTED, type Answer, type ComposeProduct, type Terms } from "./terms.ts";

/** The most a search's words hold: `searchCatalog`'s `q`. */
export const MOST_WORDS = 100;

/** The words a search is made of, as shops read them when they name a product the catalog doesn't know (ADR-094): on one
 * line, without what shows nothing or could disguise a text, and no longer than either takes. */
export const searchWords = (text: string) =>
  text
    .replace(/\p{Cf}/gu, "")
    .replace(/[\s\p{Cc}]+/gu, " ")
    .trim()
    .slice(0, MOST_WORDS)
    .trim();

/** The longest a draft is kept, by the phone's clock. */
export const KEPT_DAYS = 7;

/** The longest title kept: a catalog title is a product's name and a few attributes. */
const MOST_TITLE = 200;

/** What the request asks for: a catalog entry with the version read when it had one (T64), or, `wanted`, the buyer's own
 * words, with the category whose shops they chose to ask (ADR-094). */
export type Chosen = {
  kind: ComposeProduct["kind"];
  id: string;
  title: string;
  version?: number | undefined;
  category?: { id: string; name: string } | undefined;
};

/** A zone added to this request only (B07), by id and name. */
export type ExtraZone = { id: string; name: string };

export type FindDraft = {
  words: string;
  /** What the buyer would pay at most, as typed (T8): once the draft has the composer's fields, their budget says it
   * (`priceOf`). */
  price?: string | undefined;
  chosen: Chosen | null;
  keptAt: string;
  terms?: Terms | undefined;
  /** Part 4c: the zones added to this request (T17). */
  extraZones?: readonly ExtraZone[] | undefined;
  /** A guest's draft on its way through sign-in: carried into the account until then. */
  carryUntil?: string | undefined;
  /** Part 4c: a publish whose answer never came: its key, and the mark of the body it sent. */
  pending?: Pending | undefined;
  /** Part 4d: the suggestion of a missing product this draft waits on. */
  suggestion?: DraftSuggestion | undefined;
  /** Part 4d: a suggestion sent without an answer: its key, the mark of the body and what it sent. */
  suggesting?: PendingSuggestion | undefined;
  /** Stage 2A, slice 3: the buyer's Trouve-moi ça session, by its id and the version last read. */
  guidance?: DraftGuidance | undefined;
};

/** A session the draft was guided in (B05): what to read again, never what it holds. */
export type DraftGuidance = { id: string; version: number };

/** The suggestion a draft waits on (B06, B08): its id, and the product as the buyer named it. */
export type DraftSuggestion = { id: string; name: string; brand?: string | undefined };

/** A publish sent without an answer: its idempotency key and `bodyMark` of what it sent. */
export type Pending = {
  key: string;
  body: string;
  /** What it sent, as it went, so « Réessayer » sends that and nothing read since (T54); its product's name, which a
   * request says by its id alone; and `requestMark` of the draft it was sent from. */
  sent?: { request: string; title: string; of: string } | undefined;
};

/** What a suggestion sent: its name, and its brand and details when given (`CatalogSuggestionCreate`). */
export type SentSuggestion = { name: string; brand?: string | undefined; details?: string | undefined };

/** A suggestion sent without an answer: its key, the mark of its body and the fields it sent. */
export type PendingSuggestion = { key: string; body: string; sent: SentSuggestion };

/** What the buyer would pay at most, as last typed, whichever page they typed it on. */
export const priceOf = (draft: FindDraft | null | undefined): string => draft?.terms?.budget ?? draft?.price ?? "";

/** The suggestion a draft waits on: one it names, while it names no catalog entry; else null. */
export const waitsOn = (draft: FindDraft | null | undefined): DraftSuggestion | null =>
  draft?.suggestion && draft.chosen === null ? draft.suggestion : null;

/** A short mark of a body (53 bits, cyrb53): the same body gives the same mark, so a try sends the
 * key kept only while what it sends is unchanged. Not a secret: the draft keeps the body's fields. */
export function bodyMark(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

/** A mark of what the draft asks for: a try with no answer is the page's to finish until the buyer asks for something
 * else (T54). */
export const requestMark = (draft: FindDraft): string =>
  bodyMark(JSON.stringify([draft.words, priceOf(draft), draft.chosen, draft.terms ?? null, draft.extraZones ?? []]));

/** The most zones a request adds (`extra_zone_ids`). */
export const MOST_EXTRA_ZONES = 50;
/** The longest a zone's name kept. */
const MOST_ZONE_NAME = 80;

const ID = /^[A-Za-z0-9_-]{1,64}$/;

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields => typeof value === "object" && value !== null;

const isKind = (value: unknown): value is Chosen["kind"] =>
  value === "family" || value === "variant" || value === "wanted";
/** A zone or a category, by its id and its name. */
const isPlace = (value: unknown): value is { id: string; name: string } =>
  isObject(value) &&
  typeof value.id === "string" &&
  ID.test(value.id) &&
  typeof value.name === "string" &&
  value.name !== "" &&
  value.name.length <= MOST_ZONE_NAME;

function chosenOf(value: unknown): Chosen | null | undefined {
  if (value === null) return null;
  if (
    !isObject(value) ||
    !isKind(value.kind) ||
    typeof value.id !== "string" ||
    (value.kind === "wanted") !== (value.id === WANTED) ||
    !ID.test(value.id) ||
    typeof value.title !== "string" ||
    value.title === "" ||
    value.title.length > MOST_TITLE ||
    (value.version !== undefined &&
      (typeof value.version !== "number" || !Number.isSafeInteger(value.version) || value.version < 1))
  )
    return undefined;
  const { category } = value;
  if (category !== undefined && !isPlace(category)) return undefined;
  return {
    kind: value.kind,
    id: value.id,
    title: value.title,
    ...(typeof value.version === "number" ? { version: value.version } : {}),
    ...(category ? { category: { id: category.id, name: category.name } } : {}),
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
    if (answer.source !== undefined && answer.source !== "confirmed" && answer.source !== "default") return undefined;
    answers[key] = {
      value: answer.value,
      required: answer.required,
      ...(answer.source === undefined ? {} : { source: answer.source }),
    };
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
    if (!isPlace(zone) || zones.some((one) => one.id === zone.id)) return undefined;
    zones.push({ id: zone.id, name: zone.name });
  }
  return zones;
}

const MARK = /^[0-9a-f]{1,14}$/;

/** A command's key and the mark of its body as the app wrote them, or undefined for ones it can't trust. */
function keyedOf(value: unknown): { key: string; body: string } | undefined {
  if (!isObject(value) || typeof value.key !== "string" || !ID.test(value.key)) return undefined;
  if (typeof value.body !== "string" || !MARK.test(value.body)) return undefined;
  return { key: value.key, body: value.body };
}

/** A pending publish as the app wrote it, or undefined for one it can't trust: what it sent is what its mark says. */
function pendingOf(value: unknown): Pending | undefined {
  const keyed = keyedOf(value);
  if (!keyed || !isObject(value) || value.sent === undefined) return keyed;
  const { sent } = value;
  if (
    !isObject(sent) ||
    typeof sent.request !== "string" ||
    bodyMark(sent.request) !== keyed.body ||
    typeof sent.title !== "string" ||
    sent.title === "" ||
    sent.title.length > MOST_TITLE ||
    typeof sent.of !== "string" ||
    !MARK.test(sent.of)
  )
    return undefined;
  return { ...keyed, sent: { request: sent.request, title: sent.title, of: sent.of } };
}

/** The longest name, brand and details kept: the contract's (`CatalogSuggestionCreate`). */
const MOST_SUGGESTED_NAME = 80;
const MOST_SUGGESTED_BRAND = 60;
const MOST_SUGGESTED_DETAILS = 500;

/** A text kept only when given, within `most`: undefined when absent, null when it can't be trusted. */
function optionalText(value: unknown, most: number): string | undefined | null {
  if (value === undefined) return undefined;
  return typeof value === "string" && value !== "" && value.length <= most ? value : null;
}

/** A pending suggestion as the app wrote it, or undefined for one it can't trust. */
function pendingSuggestionOf(value: unknown): PendingSuggestion | undefined {
  const keyed = keyedOf(value);
  if (!keyed || !isObject(value) || !isObject(value.sent)) return undefined;
  const { name } = value.sent;
  const brand = optionalText(value.sent.brand, MOST_SUGGESTED_BRAND);
  const details = optionalText(value.sent.details, MOST_SUGGESTED_DETAILS);
  if (
    typeof name !== "string" ||
    name === "" ||
    name.length > MOST_SUGGESTED_NAME ||
    brand === null ||
    details === null
  )
    return undefined;
  return { ...keyed, sent: { name, ...(brand ? { brand } : {}), ...(details ? { details } : {}) } };
}

/** A suggestion as the app wrote it, or undefined for one it can't trust. */
function suggestionOf(value: unknown): DraftSuggestion | undefined {
  if (
    !isObject(value) ||
    typeof value.id !== "string" ||
    !ID.test(value.id) ||
    typeof value.name !== "string" ||
    value.name === "" ||
    value.name.length > MOST_SUGGESTED_NAME ||
    (value.brand !== undefined &&
      (typeof value.brand !== "string" || value.brand === "" || value.brand.length > MOST_SUGGESTED_BRAND))
  )
    return undefined;
  return { id: value.id, name: value.name, ...(typeof value.brand === "string" ? { brand: value.brand } : {}) };
}

/** A session as the app wrote it, or undefined for one it can't trust. */
function guidanceOf(value: unknown): DraftGuidance | undefined {
  if (
    !isObject(value) ||
    typeof value.id !== "string" ||
    !ID.test(value.id) ||
    typeof value.version !== "number" ||
    !Number.isSafeInteger(value.version) ||
    value.version < 1
  )
    return undefined;
  return { id: value.id, version: value.version };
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
  if (value.price !== undefined && !isFigures(value.price, 10)) return null;
  const pending = value.pending === undefined ? undefined : pendingOf(value.pending);
  if (value.pending !== undefined && pending === undefined) return null;
  const suggestion = value.suggestion === undefined ? undefined : suggestionOf(value.suggestion);
  if (value.suggestion !== undefined && suggestion === undefined) return null;
  const suggesting = value.suggesting === undefined ? undefined : pendingSuggestionOf(value.suggesting);
  if (value.suggesting !== undefined && suggesting === undefined) return null;
  const guidance = value.guidance === undefined ? undefined : guidanceOf(value.guidance);
  if (value.guidance !== undefined && guidance === undefined) return null;
  if (
    value.carryUntil !== undefined &&
    (typeof value.carryUntil !== "string" || Number.isNaN(Date.parse(value.carryUntil)))
  )
    return null;
  if (
    typeof value.words !== "string" ||
    value.words.length > MOST_MESSAGE ||
    chosen === undefined ||
    typeof value.keptAt !== "string" ||
    Number.isNaN(Date.parse(value.keptAt)) ||
    Date.now() - Date.parse(value.keptAt) > KEPT_DAYS * 24 * 60 * 60 * 1000
  )
    return null;
  return {
    words: value.words,
    ...(typeof value.price === "string" && value.price !== "" ? { price: value.price } : {}),
    chosen,
    keptAt: value.keptAt,
    ...(terms ? { terms } : {}),
    ...(extraZones && extraZones.length > 0 ? { extraZones } : {}),
    ...(typeof value.carryUntil === "string" ? { carryUntil: value.carryUntil } : {}),
    ...(pending ? { pending } : {}),
    ...(suggestion && chosen === null ? { suggestion } : {}),
    ...(suggesting ? { suggesting } : {}),
    ...(guidance ? { guidance } : {}),
  };
}

/** Whether a guest's draft may still go into the account signing in: marked, and within its time. */
const carried = (draft: FindDraft) =>
  draft.carryUntil !== undefined &&
  Date.now() < Date.parse(draft.carryUntil) &&
  Date.parse(draft.carryUntil) - Date.now() <= PENDING_MAX_MS;

async function readNote(): Promise<unknown> {
  const raw = await AsyncStorage.getItem(FIND_DRAFT);
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

/** A guest's draft marked to carry, and within its time, as the note holds it; else null. */
const markedGuest = (value: unknown): FindDraft | null => {
  if (!isObject(value) || value.tag !== GUEST_TAG) return null;
  const guest = draftOf(value.draft);
  return guest && carried(guest) ? guest : null;
};

/** The draft kept for this session, or null; a note of another session's is deleted, but for a
 * guest's draft marked to carry, which is left for the sign-in to settle (`settleGuestDraft`): an
 * account's read while it signs in neither takes it nor deletes it. */
export async function readDraft(tag: string): Promise<FindDraft | null> {
  const value = await readNote();
  if (value === undefined) return null;
  if (tag !== GUEST_TAG && markedGuest(value)) return null;
  const draft = isObject(value) && value.tag === tag ? draftOf(value.draft) : null;
  if (!draft) await AsyncStorage.removeItem(FIND_DRAFT);
  return draft;
}

/** Once signed in (B02), what becomes of a guest's draft: the account takes it, without its mark,
 * when the sign-in is the one B06's "Continuer" opened (`take`) and the mark is still
 * good; otherwise it's deleted. A note that isn't a guest's stays as it is. */
export async function settleGuestDraft(client: QueryClient, tag: string, take: boolean): Promise<void> {
  const value = await readNote();
  if (!isObject(value) || value.tag !== GUEST_TAG) return;
  const guest = take ? markedGuest(value) : null;
  const key = keys.findDraft(tag);
  // A read of the account's draft already under way would answer with the note before this one.
  await client.cancelQueries({ queryKey: key });
  if (guest) {
    const taken = { ...guest };
    delete taken.carryUntil;
    await saveDraft(tag, taken);
    client.setQueryData(key, taken);
    return;
  }
  await AsyncStorage.removeItem(FIND_DRAFT);
  client.setQueryData(key, null);
}

/** Marks a guest's draft to go into the account signing in, for a code's life (B06's "Continuer"
 * before sign-in). */
export const carryUntil = () => new Date(Date.now() + PENDING_MAX_MS).toISOString();

export async function saveDraft(tag: string, draft: FindDraft): Promise<void> {
  await AsyncStorage.setItem(FIND_DRAFT, JSON.stringify({ tag, draft }));
}

/** The session's draft, and a way to keep a new one (saved, then shown at once) or to delete it.
 * A draft kept without `terms` keeps the composer's fields already kept: B05's words and choice
 * don't undo them (a product's own answers go with `termsFor` when another product is chosen), nor its price.
 * So with the zones added, a pending publish (whose mark no longer matches once the request
 * changes). Part 4d's suggestion and pending suggestion are kept unless given while the words stay
 * and no entry is named: a draft that names one, or other words, no longer waits on the suggestion,
 * and B06 no longer opens on what it sent. A guest's mark to carry is kept only when given: any
 * other keep means the guest went on without signing in. The guidance's session is kept unless given
 * (`guidance: undefined` lets it go). `now()` is the draft as last kept, ahead of the
 * screen's render. Without a session read yet, or once it's over, nothing is read or kept. */
export function useFindDraft(): {
  draft: FindDraft | null | undefined;
  keep: (draft: FindDraft) => Promise<void>;
  now: () => FindDraft | null | undefined;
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
      // Not for a session that's over: the page closing with it, or a try's end, would write its words again.
      if (cacheTag === null || isOver(cacheTag)) return;
      const now = client.getQueryData<FindDraft | null>(keys.findDraft(cacheTag));
      const price = "price" in draft ? draft.price : now?.price;
      const terms = "terms" in draft ? draft.terms : now?.terms;
      const extraZones = "extraZones" in draft ? draft.extraZones : now?.extraZones;
      const pending = "pending" in draft ? draft.pending : now?.pending;
      const same = draft.words === now?.words && draft.chosen === null;
      const suggestion = "suggestion" in draft ? draft.suggestion : same ? now.suggestion : undefined;
      const suggesting = "suggesting" in draft ? draft.suggesting : same ? now.suggesting : undefined;
      const guidance = "guidance" in draft ? draft.guidance : now?.guidance;
      const next: FindDraft = {
        ...draft,
        ...(price ? { price } : {}),
        ...(terms ? { terms } : {}),
        ...(extraZones && extraZones.length > 0 ? { extraZones } : {}),
        ...(pending ? { pending } : {}),
        ...(suggestion && draft.chosen === null ? { suggestion } : {}),
        ...(suggesting ? { suggesting } : {}),
        ...(guidance ? { guidance } : {}),
      };
      if (!price) delete next.price;
      if (!terms) delete next.terms;
      if (!extraZones || extraZones.length === 0) delete next.extraZones;
      if (!next.carryUntil) delete next.carryUntil;
      if (!pending) delete next.pending;
      if (!suggestion || draft.chosen !== null) delete next.suggestion;
      if (!suggesting) delete next.suggesting;
      if (!guidance) delete next.guidance;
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
  const now = useCallback(
    () => (cacheTag === null ? undefined : client.getQueryData<FindDraft | null>(keys.findDraft(cacheTag))),
    [cacheTag, client],
  );
  return { draft: read.data, keep, now, drop };
}
