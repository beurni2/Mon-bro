// The Plans d'offre a shop is writing (Stage 6, slice 7; M13; T20, T52, T54; docs/plans/stage-6-app-editor.md): one for
// each product of a branch, for its two pages to share, kept on the phone beyond the launch.
// - What's typed, and nothing a server said: its limits, its check and what buyers will read are asked again.
// - `sent`: « Publier »'s key and the hash it named, written before the first try. While it's there the terms don't
//   change, and only the same command goes again, even after the app was closed: another key would publish another plan
//   (T54). Only the answer to that key takes it off, and nothing else does: neither a later draft, nor a branch left
//   without its drafts.
// - A plan's prices are the shop's own until it's published: kept in the device's secure storage as the other drafts of
//   Espace Pro (src/pro/offerDrafts.ts), named with the session that wrote them and read only in it. Signing out and a
//   session ended elsewhere delete them with the account (src/session/storage.ts); its publication deletes one. What the
//   app didn't write is deleted, never trusted. A note the phone couldn't read is left alone, and nothing is written
//   until it is read (`usePlansUnread`): it may hold a key.
// - What the shop's own words filled (`fillPlan`; src/pro/planSaid.ts) is kept in memory alone, until the shop has gone past
//   its pages or its draft goes: the values are on the phone, not where they came from.
// - `answers`: the Plan d'achat it's written for (Stage 7, slice 6), kept with it so that the app closed meanwhile loses
//   nothing, and sent with the same key as long as its fate isn't known (T54). Until something is typed there's no draft: it's
//   in memory alone (`begun`).
// - Each is registered with src/pro/drafts.ts under its branch, so M03's switch asks about it; one that was sent isn't,
//   for it isn't a draft to give up.
import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";

import { KEEP, PRO_PLANS } from "../session/storage.ts";
import { registerDraft } from "./drafts.ts";
import { isDay, NEW_PLAN, type PlanFields, type PlanPage } from "./planForm.ts";
import { joinSaid, type PlanFill, type PlanSaid } from "./planSaid.ts";

/** The most kept, newest last, beside those sent: secure storage takes 2 KB. */
const MOST = 3;
/** The contract's most prices. */
const MOST_ROWS = 10;
/** How long the typing rests before it's written on the phone. */
const KEEP_MS = 600;

export type Sent = { key: string; hash: string };
export type PlanDraft = { fields: PlanFields; sent: Sent | null; answers: string | null };

const ID = /^[A-Za-z0-9_-]{1,64}$/u;
const COUNT = /^\d{0,5}$/u;
const AMOUNT = /^[0-9 ]{0,13}$/u;
const TIME = /^[^\n]{0,8}$/u;

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields => typeof value === "object" && value !== null;
const fits = (value: unknown, shape: RegExp): value is string => typeof value === "string" && shape.test(value);
const isDayOrNone = (value: unknown): value is string => value === "" || (typeof value === "string" && isDay(value));

let noteTag: string | null = null;
/** The session whose note the phone couldn't read. */
let unread: string | null = null;
/** By "branch registration". */
let drafts: ReadonlyMap<string, PlanDraft> = new Map();
/** By the same: what the shop's words filled, and the pages it has gone past since. */
const said = new Map<string, PlanSaid>();
/** By the same: the Plan d'achat of one that isn't written yet. */
const begun = new Map<string, string>();
const registered = new Map<string, () => void>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

const keyOf = (branchId: string, registration: string) => `${branchId} ${registration}`;

function hold(next: ReadonlyMap<string, PlanDraft>) {
  drafts = next;
  for (const listener of listeners) listener();
}

function fieldsOf(value: unknown): PlanFields | null {
  if (!isObject(value) || !Array.isArray(value.rows)) return null;
  const { warranty, places, upfront, deposit, endDay, endTime, pickupFrom, pickupUntil } = value;
  // A draft kept before the form had one of these (ADR-087, ADR-098) isn't lost.
  const { starting = "", each = "", minimum = "" } = value;
  const rows = value.rows.flatMap((row: unknown) =>
    isObject(row) && fits(row.from, COUNT) && fits(row.price, AMOUNT) ? [{ from: row.from, price: row.price }] : [],
  );
  return fits(warranty, /^\d{0,2}$/u) &&
    fits(places, COUNT) &&
    fits(each, COUNT) &&
    fits(minimum, COUNT) &&
    rows.length === value.rows.length &&
    rows.length >= NEW_PLAN.rows.length &&
    rows.length <= MOST_ROWS &&
    (upfront === "" || upfront === "deposit" || upfront === "full") &&
    fits(starting, AMOUNT) &&
    fits(deposit, AMOUNT) &&
    isDayOrNone(endDay) &&
    fits(endTime, TIME) &&
    isDayOrNone(pickupFrom) &&
    isDayOrNone(pickupUntil)
    ? { warranty, places, each, minimum, rows, starting, upfront, deposit, endDay, endTime, pickupFrom, pickupUntil }
    : null;
}

/** One that's written, or written again: it goes ahead from its first piece, and says how many a buyer may take (ADR-098).
 * One kept from before had a minimum, or a starting price apart from its first one: neither is a field now (ADR-106). */
const written = (fields: PlanFields): PlanFields => ({
  ...fields,
  each: fields.each || NEW_PLAN.each,
  minimum: "",
  starting: "",
});

/** A minimum it had and no longer has is said on its first page (`saidOn`), as one asked for in words is. */
const NO_MINIMUM: PlanSaid = { filled: [], left: [], minimum: true, seen: [] };
const hadMinimum = (minimum: unknown) => typeof minimum === "string" && Number(minimum) > 1;

function draftOf(value: unknown): PlanDraft | null {
  if (!isObject(value)) return null;
  const { sent } = value;
  const fields = fieldsOf(value.fields);
  if (!fields) return null;
  const answers = fits(value.answers, ID) ? value.answers : null;
  if (sent === null) return { fields: written(fields), sent, answers };
  return isObject(sent) && fits(sent.key, /^[0-9a-f-]{8,64}$/u) && fits(sent.hash, /^[0-9a-f]{64}$/u)
    ? { fields, sent: { key: sent.key, hash: sent.hash }, answers }
    : null;
}

function register(key: string, { sent }: PlanDraft) {
  if (sent) {
    unregister(key);
    return;
  }
  if (registered.has(key)) return;
  registered.set(
    key,
    registerDraft(key.split(" ")[0] ?? "", {
      kind: "plan",
      discard: () => {
        if (!drafts.get(key)?.sent) void dropKey(key).catch(() => undefined);
      },
    }),
  );
}

function unregister(key: string) {
  registered.get(key)?.();
  registered.delete(key);
}

async function write(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  if (noteTag === null) return;
  if (drafts.size === 0) {
    await SecureStore.deleteItemAsync(PRO_PLANS);
    return;
  }
  await SecureStore.setItemAsync(PRO_PLANS, JSON.stringify({ tag: noteTag, drafts: Object.fromEntries(drafts) }), KEEP);
}

function writeSoon() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    void write().catch(() => undefined);
  }, KEEP_MS);
}

/** Whether `one` is among the most kept: those sent always are, then the newest. */
const kept = (all: readonly [string, PlanDraft][]) => {
  const written = all.filter(([, one]) => !one.sent).slice(-MOST);
  return new Map(all.filter((one) => one[1].sent !== null || written.includes(one)));
};

/** Reads the session's plans at Espace Pro's start, and registers each for its branch. */
export async function restorePlans(tag: string): Promise<void> {
  // Pressed while the note couldn't be read: it still counts once it is.
  const pressed = unread === tag ? [...begun] : [];
  forgetPlans();
  unread = tag;
  for (const [key, wantedId] of pressed) begun.set(key, wantedId);
  const raw = await SecureStore.getItemAsync(PRO_PLANS);
  // Signed out, or read again, meanwhile.
  if (unread !== tag) return;
  unread = null;
  noteTag = tag;
  hold(new Map());
  if (!raw) return;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    value = null;
  }
  const entries = isObject(value) && value.tag === tag && isObject(value.drafts) ? Object.entries(value.drafts) : null;
  const read = kept(
    (entries ?? []).flatMap(([key, one]): [string, PlanDraft][] => {
      const [branchId = "", registration = "", more] = key.split(" ");
      const draft = draftOf(one);
      if (draft?.sent === null && isObject(one) && isObject(one.fields) && hadMinimum(one.fields.minimum))
        said.set(key, NO_MINIMUM);
      return draft && more === undefined && ID.test(branchId) && ID.test(registration) ? [[key, draft]] : [];
    }),
  );
  hold(read);
  for (const [key, one] of read) register(key, one);
  for (const [key, wantedId] of [...begun]) if (read.has(key)) answerWith(key, wantedId);
  if (read.size !== entries?.length) await write();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const EMPTY: PlanDraft = { fields: NEW_PLAN, sent: null, answers: null };

/** The plan being written for a product of the branch: an empty one until something is typed. */
export const usePlanDraft = (branchId: string, registration: string): PlanDraft =>
  useSyncExternalStore(subscribe, () => drafts.get(keyOf(branchId, registration)) ?? EMPTY);

/** The same, as it is now: for a press whose page was drawn before the last answer. */
export const planDraft = (branchId: string, registration: string): PlanDraft =>
  drafts.get(keyOf(branchId, registration)) ?? EMPTY;

const answersOf = (key: string): string | null => {
  const draft = drafts.get(key);
  return draft ? draft.answers : (begun.get(key) ?? null);
};
/** The Plan d'achat it's written for, by its id, or null. */
export const usePlanAnswers = (branchId: string, registration: string): string | null =>
  useSyncExternalStore(subscribe, () => answersOf(keyOf(branchId, registration)));

/** « Créer un Plan d'offre » pressed on a Plan d'achat: what's written for the product answers it from now. One already sent
 * stays as it went. */
export function beginAnswer(tag: string | null, branchId: string, registration: string, wantedId: string) {
  if (tag === null || (tag !== noteTag && tag !== unread) || !ID.test(wantedId)) return;
  answerWith(keyOf(branchId, registration), wantedId);
}

function answerWith(key: string, wantedId: string | null) {
  const draft = drafts.get(key);
  if (draft) {
    begun.delete(key);
    if (draft.sent) return;
    put(key, { ...draft, answers: wantedId });
    writeSoon();
    return;
  }
  if (wantedId === null) begun.delete(key);
  else begun.set(key, wantedId);
  hold(new Map(drafts));
}

/** « Publier sans y répondre »: what's written stays, for no Plan d'achat. */
export const answerNone = (branchId: string, registration: string) => {
  answerWith(keyOf(branchId, registration), null);
};

/** A plan begun from Produits, with nothing written yet, answers nothing. */
export function beginAlone(branchId: string, registration: string) {
  if (begun.delete(keyOf(branchId, registration))) hold(new Map(drafts));
}

/** The branch's products with a plan being written, and whether it was sent already. */
export const usePlansWritten = (branchId: string): ReadonlyMap<string, "written" | "sent"> => {
  const all = useSyncExternalStore(subscribe, () => drafts);
  return new Map(
    [...all].flatMap(([key, one]): [string, "written" | "sent"][] =>
      key.startsWith(`${branchId} `) ? [[key.slice(branchId.length + 1), one.sent ? "sent" : "written"]] : [],
    ),
  );
};

/** Whether beginning this one takes the place of the oldest. */
export const usePlansFull = (branchId: string, registration: string): boolean =>
  useSyncExternalStore(
    subscribe,
    () => !drafts.has(keyOf(branchId, registration)) && [...drafts.values()].filter((one) => !one.sent).length >= MOST,
  );

/** Whether the phone couldn't read what the session wrote: nothing is written before it is (`restorePlans`). */
export const usePlansUnread = (tag: string | null): boolean =>
  useSyncExternalStore(subscribe, () => tag !== null && unread === tag);

function put(key: string, draft: PlanDraft) {
  const next = kept([...[...drafts].filter(([other]) => other !== key), [key, draft]]);
  for (const old of drafts.keys())
    if (!next.has(old)) {
      unregister(old);
      said.delete(old);
    }
  begun.delete(key);
  register(key, draft);
  hold(next);
}

/** Changes what's typed: here at once, on the phone when the typing rests. Nothing changes while a publication's fate
 * isn't known, nor for a session that has ended. */
export function changePlan(tag: string | null, branchId: string, registration: string, patch: Partial<PlanFields>) {
  if (tag === null || tag !== noteTag) return;
  const key = keyOf(branchId, registration);
  const { fields, sent } = drafts.get(key) ?? EMPTY;
  if (sent) return;
  const next = fieldsOf({ ...fields, ...patch });
  if (!next) return;
  put(key, { fields: next, sent, answers: answersOf(key) });
  writeSoon();
}

/** What the shop's words filled of a plan, or null. */
export const usePlanSaid = (branchId: string, registration: string): PlanSaid | null =>
  useSyncExternalStore(subscribe, () => said.get(keyOf(branchId, registration)) ?? null);

/** Writes what the shop's words said, as `changePlan` does what it types, and keeps which fields came from them. */
export function fillPlan(tag: string | null, branchId: string, registration: string, fill: PlanFill) {
  if (tag === null || tag !== noteTag || planDraft(branchId, registration).sent) return;
  const key = keyOf(branchId, registration);
  said.set(key, joinSaid(said.get(key) ?? null, fill));
  if (Object.keys(fill.patch).length > 0) changePlan(tag, branchId, registration, fill.patch);
  else hold(new Map(drafts));
}

/** The shop has gone past a page: what it says of the words isn't repeated there. */
export function pastSaid(branchId: string, registration: string, page: PlanPage) {
  const key = keyOf(branchId, registration);
  const words = said.get(key);
  if (!words || words.seen.includes(page)) return;
  said.set(key, { ...words, seen: [...words.seen, page] });
  hold(new Map(drafts));
}

/** Writes « Publier »'s key on the phone, with the terms as they go: before the command leaves (T54). Fails when it
 * can't be written, and then nothing may be sent. */
export async function holdSent(
  tag: string | null,
  branchId: string,
  registration: string,
  fields: PlanFields,
  sent: Sent,
  answers: string | null = null,
): Promise<void> {
  if (tag === null || tag !== noteTag) throw new Error("no session to publish for");
  const key = keyOf(branchId, registration);
  const before = drafts.get(key) ?? EMPTY;
  if (before.sent) throw new Error("another publication of this plan waits for its answer");
  put(key, { fields, sent, answers });
  try {
    await write();
  } catch (error) {
    if (drafts.get(key)?.sent?.key === sent.key) put(key, before);
    throw error;
  }
}

/** The publication of that key was refused: the draft is there to correct, as it was typed. `alone`: what it answered takes
 * no answer any more. */
export async function releaseSent(
  branchId: string,
  registration: string,
  sentKey: string,
  typed: Partial<PlanFields> = {},
  alone = false,
): Promise<void> {
  const key = keyOf(branchId, registration);
  const draft = drafts.get(key);
  if (draft?.sent?.key !== sentKey) return;
  if (hadMinimum(draft.fields.minimum)) said.set(key, NO_MINIMUM);
  put(key, { fields: written({ ...draft.fields, ...typed }), sent: null, answers: alone ? null : draft.answers });
  await write();
}

async function dropKey(key: string): Promise<void> {
  unregister(key);
  said.delete(key);
  begun.delete(key);
  if (!drafts.has(key)) return;
  const next = new Map(drafts);
  next.delete(key);
  hold(next);
  await write();
}

/** Deletes a plan's draft, here and on the phone: the publication of that key is done. */
export async function dropPlan(branchId: string, registration: string, sentKey: string): Promise<void> {
  const key = keyOf(branchId, registration);
  if (drafts.get(key)?.sent?.key === sentKey) await dropKey(key);
}

/** Forgets them all at once, at sign-out, before the account's notes are deleted: nothing typed afterwards, and no write
 * that waits, writes the note again. */
export function forgetPlans(): void {
  noteTag = null;
  unread = null;
  if (timer) clearTimeout(timer);
  timer = null;
  for (const key of [...registered.keys()]) unregister(key);
  said.clear();
  begun.clear();
  hold(new Map());
}
