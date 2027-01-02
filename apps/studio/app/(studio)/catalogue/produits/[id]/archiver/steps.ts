// Archiving a product of the catalog, on Studio's server (studio §6.3; cat §2.3, §11.1; T1, T54, T59, T72): preview
// archiving a published entry, then archive it with the operator's reason. The page (./page.tsx)
// runs the first preview, since a preview changes nothing; the server action (./actions.ts) runs
// the rest for the page's forms (./flow.tsx).
// - A preview (the contract's previewCatalogArchive) counts what archiving touches, counts only
//   (T8): the active registrations that stop granting demand, the open requests and offers that name
//   the entry and keep their snapshot, a family's published variants, and what rests on a variant that
//   Le Prix du Jour follows. It comes with a new Idempotency-Key for its archive (T54) and the time it
//   stays valid, counted down on the API's clock (T1).
// - The archive sends the preview's id and the trimmed reason (the contract's PreviewApplication),
//   with the key kept while the body is the same (src/command.ts keyFor): a double press or a retry
//   after a lost answer gets the first receipt, never a second archive.
// - An archive that got no answer may have been made: the page says so, and a retry with nothing
//   changed sends the same key, whose answer settles it. Until then the attempt stays in doubt
//   (`unanswered`, src/command.ts unansweredAfter), and an out-of-date answer to another key (the
//   reason edited since) says the entry may have been archived (`uncertain`).
// - A preview the API no longer takes (expired, or its counts changed: PREVIEW_STALE; not this
//   operator's, or purged: NOT_FOUND) shows "Aperçu périmé" with the reason kept, to preview again.
// - An entry archived meanwhile, or never published (STATE_CONFLICT at the preview: its draft is
//   discarded instead), can't be archived from here; an entry the API doesn't show is missing (T7);
//   FORBIDDEN shows the refused state (F47) without signing out.
// Each step says when the session ended (401), which only the caller can act on. Nothing here reads
// the entry again: the page keeps the entry it read, and "Revenir à l'entrée" reads it.
import { randomUUID } from "node:crypto";

import { formatDateTime } from "@monbro/domain/format";

import {
  call,
  type ApiResult,
  type ArchiveBody,
  type ArchivePreviewBody,
  type CatalogEntryBody,
} from "../../../../../../src/api.ts";
import { idOf } from "../../../../../../src/catalog.ts";
import {
  answerOf,
  cleanReason,
  clip,
  type CommandKey,
  commandOf,
  digestOf,
  keyFor,
  type Press,
  pressOf,
  REASON_MAX,
  unansweredAfter,
  unansweredOf,
  uncertainIf,
} from "../../../../../../src/command.ts";
import { dailyUseOf } from "../../../../../../src/daily-pack.ts";
import { entryIdOf } from "../../../../../../src/entries.ts";
import type { StudioRole } from "../../../../../../src/roles.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";

/** Why a step didn't go through, when the page stays where it was. */
export type Problem =
  | { readonly kind: "unreachable" }
  | { readonly kind: "refused"; readonly reference: string }
  /** The entry isn't there any more, or this account can't see it (T7). */
  | { readonly kind: "gone" };

/** The product as the page shows it, picked from what the API answered, so nothing else of it reaches
 * the browser (T9): its published version's title, since that version is what archiving takes out of
 * new activity. */
export interface ArchiveEntry {
  readonly id: string;
  readonly kind: "family" | "variant";
  readonly title: string;
}

/** The product as the page shows it, or null for one never published (nothing to archive). */
export function archiveEntryOf(entry: CatalogEntryBody): ArchiveEntry | null {
  return entry.published === undefined ? null : { id: entry.id, kind: entry.kind, title: entry.published.title };
}

/** The archive made, as the page shows it: the entry, the reason, who made it and when, in words. */
export interface Archived {
  readonly entry: { readonly id: string; readonly title: string };
  readonly reason: string;
  /** The operator's name, when the API gives one. */
  readonly name: string | null;
  readonly at: string;
}

/** A preview as the page shows it, with the time it was made in words ("2 décembre à 08:40"). */
export interface Previewed {
  readonly body: ArchivePreviewBody;
  readonly at: string;
}

export type ArchiveOperation = "previewCatalogArchive" | "archiveCatalogEntry";

export type ArchiveState =
  /** No preview: the first one failed, and can be asked again. */
  | { readonly view: "start"; readonly entryId: string; readonly problem?: Problem }
  | {
      readonly view: "preview";
      readonly preview: Previewed;
      readonly command: CommandKey;
      /** The reason as typed, kept across a failed attempt. */
      readonly reason: string;
      /** True when the archive was sent without a reason the contract takes. */
      readonly reasonMissing?: true;
      readonly problem?: Problem;
      /** The key of an attempt at this preview that got no answer, "*" for several: it may have
       * been applied. */
      readonly unanswered?: string;
    }
  | {
      readonly view: "stale";
      readonly entryId: string;
      /** The last preview, whose counts the page still shows; none when a new one failed. */
      readonly preview: Previewed | null;
      readonly reason: string;
      readonly problem?: Problem;
      readonly uncertain?: true;
    }
  /** The entry takes no archive from here: archived meanwhile, or never published (its draft is
   * discarded instead). */
  | { readonly view: "decided"; readonly entryId: string; readonly uncertain?: true }
  | { readonly view: "archived"; readonly archive: Archived }
  | {
      readonly view: "refused";
      readonly entryId: string;
      readonly operation: ArchiveOperation;
      readonly roles: readonly StudioRole[] | null;
      /** The refusal's request id, for an administrator to look up. */
      readonly reference: string;
      /** An earlier send that got no answer is still in doubt. */
      readonly uncertain?: true;
    };

/** A step's result: the next state, or the session's end. */
export type Outcome = { readonly ended: true } | { readonly ended: false; readonly state: ArchiveState };

/** A reason as kept between steps: what was typed, up to a little more than the contract takes, so
 * a reason too long is refused as such rather than cut. */
const KEPT_MAX = REASON_MAX + 100;

const isText = (value: unknown, max: number): value is string => typeof value === "string" && value.length <= max;
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null;
const count = (value: unknown): number | null =>
  Number.isSafeInteger(value) && (value as number) >= 0 ? (value as number) : null;
const KINDS = ["family", "variant"] as const;

/** A preview as the browser sent it back, rebuilt from its checked fields only, or null. */
function previewedOf(value: unknown): Previewed | null {
  if (!isRecord(value) || !isText(value["at"], 64) || !isRecord(value["body"])) return null;
  const body = value["body"];
  const entry = isRecord(body["entry"]) ? body["entry"] : {};
  const affected = isRecord(body["affected"]) ? body["affected"] : {};
  const previewId = idOf(body["preview_id"]);
  const entryId = entryIdOf(entry["id"]);
  const kind = KINDS.find((k) => k === entry["kind"]);
  const title = entry["title"];
  const variants = count(affected["variants"]);
  const registrations = count(affected["registrations"]);
  const requests = count(affected["open_requests"]);
  const offers = count(affected["open_offers"]);
  const reservations = count(affected["reservations"]);
  const units = count(affected["units"]);
  const plans = count(affected["campaigns"]);
  const buyingPlans = count(affected["open_buying_plans"]);
  const daily = dailyUseOf(affected["daily_pack"]);
  const { expires_at: expiresAt, server_time: serverTime } = body;
  if (previewId === null || entryId === null || kind === undefined || !isText(title, 512)) return null;
  if (variants === null || registrations === null || requests === null || offers === null) return null;
  if (!isText(expiresAt, 64) || !isText(serverTime, 64)) return null;
  return {
    body: {
      preview_id: previewId,
      entry: { id: entryId, kind, title },
      affected: {
        variants,
        registrations,
        open_requests: requests,
        open_offers: offers,
        ...(reservations === null ? {} : { reservations }),
        ...(units === null ? {} : { units }),
        ...(plans === null ? {} : { campaigns: plans }),
        ...(buyingPlans === null ? {} : { open_buying_plans: buyingPlans }),
        ...(daily === null ? {} : { daily_pack: daily }),
      },
      expires_at: expiresAt,
      server_time: serverTime,
    },
    at: value["at"],
  };
}

/** The browser's `uncertain` flag: only `true` counts. */
const uncertainOf = (value: unknown): { uncertain?: true } => (value === true ? { uncertain: true } : {});

/**
 * The step a form was sent from, as the browser sent it back (`useActionState` keeps it in the
 * page), checked before it's used: the start, a preview, or the stale preview it may retry from,
 * each for `entryId`, the entry the page shows; anything else, or anything malformed, is the start
 * for that entry. The API still decides what a preview id allows (T6).
 */
export function stateOf(value: unknown, entryId: string): ArchiveState {
  const start: ArchiveState = { view: "start", entryId };
  if (!isRecord(value) || !isText(value["reason"], KEPT_MAX)) return start;
  const reason = value["reason"];
  if (value["view"] === "preview") {
    const preview = previewedOf(value["preview"]);
    const command = commandOf(value["command"]);
    if (preview === null || command === null || preview.body.entry.id !== entryId) return start;
    return { view: "preview", preview, command, reason, ...unansweredOf(value["unanswered"]) };
  }
  if (value["view"] === "stale" && value["entryId"] === entryId) {
    const preview = previewedOf(value["preview"]);
    return {
      view: "stale",
      entryId,
      preview: preview?.body.entry.id === entryId ? preview : null,
      reason,
      ...uncertainOf(value["uncertain"]),
    };
  }
  return start;
}

/** The out-of-date step a preview becomes once its time ran out in the page: a new preview is asked
 * from there, with the reason typed (./actions.ts). */
export function staleFrom(from: Extract<ArchiveState, { view: "preview" }>, typed: string): ArchiveState {
  return {
    view: "stale",
    entryId: from.preview.body.entry.id,
    preview: from.preview,
    reason: clip(typed, KEPT_MAX),
    ...uncertainIf(from.unanswered !== undefined),
  };
}

function problemOf(result: Exclude<ApiResult<unknown>, { ok: true }>): Problem {
  return result.kind === "error" ? { kind: "refused", reference: result.error.request_id } : { kind: "unreachable" };
}

const next = (state: ArchiveState): Outcome => ({ ended: false, state });

async function refused(
  entryId: string,
  operation: ArchiveOperation,
  reference: string,
  doubt: boolean,
): Promise<Outcome> {
  return next({ view: "refused", entryId, operation, roles: await viewerRoles(), reference, ...uncertainIf(doubt) });
}

/** Previews archiving `entryId`. `from` is the step it was asked from: the start, or "Aperçu
 * périmé" (whose reason is kept, and whose doubt stays). */
export async function previewArchive(
  from: ArchiveState,
  entryId: string,
  typed: string,
  token: string,
  mock: string | undefined,
): Promise<Outcome> {
  const reason = clip(typed, KEPT_MAX);
  const result = await call<ArchivePreviewBody>("previewCatalogArchive", {
    method: "post",
    path: "/v1/studio/catalog-archive-previews",
    body: { entry_id: entryId },
    token,
    mock,
  });
  const doubt = from.view === "stale" && from.uncertain === true;
  if (result.ok) {
    // Only the fields the page shows go on (T9); a preview for another entry than the one asked
    // for, or one Studio can't read, opens nothing.
    const at = isText(result.data.server_time, 64)
      ? formatDateTime(result.data.server_time, { now: result.data.server_time })
      : "";
    const preview = previewedOf({ body: result.data, at });
    if (preview?.body.entry.id !== entryId) return next({ view: "start", entryId, problem: { kind: "unreachable" } });
    return next({ view: "preview", preview, command: { key: randomUUID(), sentFor: null }, reason });
  }
  if (result.kind === "error") {
    const code: string = result.error.code;
    if (code === "UNAUTHENTICATED") return { ended: true };
    if (code === "FORBIDDEN") return refused(entryId, "previewCatalogArchive", result.error.request_id, doubt);
    if (code === "STATE_CONFLICT") return next({ view: "decided", entryId, ...uncertainIf(doubt) });
    if (code === "NOT_FOUND") return next({ view: "start", entryId, problem: { kind: "gone" } });
  }
  // From "Aperçu périmé", it stays, with the reason; otherwise the start says what failed.
  const problem = problemOf(result);
  if (from.view === "stale") return next({ ...from, reason, problem });
  return next({ view: "start", entryId, problem });
}

/** Archives the entry the preview the page shows names, with the reason typed. */
export async function applyArchive(
  from: Extract<ArchiveState, { view: "preview" }>,
  typed: string,
  token: string,
  mock: string | undefined,
  press: Press = pressOf(null),
): Promise<Outcome> {
  const text = clip(typed, KEPT_MAX);
  const reason = cleanReason(text);
  const kept = { view: "preview", preview: from.preview, reason: text } as const;
  const doubt = from.unanswered === undefined ? {} : { unanswered: from.unanswered };
  if (reason === null) return next({ ...kept, ...doubt, command: from.command, reasonMissing: true });
  const body = { preview_id: from.preview.body.preview_id, reason };
  const command = await keyFor(from.command, await digestOf(body), press);
  const result = await call<ArchiveBody>("archiveCatalogEntry", {
    method: "post",
    path: "/v1/studio/catalog-archives",
    body,
    token,
    idempotencyKey: command.key,
    mock,
  });
  const entryId = from.preview.body.entry.id;
  if (result.ok) {
    if (result.data.entry.id !== entryId) {
      // Not this entry's archive: nothing to show as done, and the attempt stays in doubt.
      const unanswered = unansweredAfter(from.unanswered, command.key, false, press);
      return next({ ...kept, ...unansweredOf(unanswered), command, problem: { kind: "unreachable" } });
    }
    const { entry, reason: recorded, by, archived_at: archivedAt } = result.data;
    const at = formatDateTime(archivedAt, { now: result.answeredAt ?? archivedAt });
    const archive = {
      entry: { id: entry.id, title: entry.title },
      reason: recorded,
      name: by.display_name ?? null,
      at,
    };
    return next({ view: "archived", archive });
  }
  // An answer to this key settles it, but a key conflict; a throttle leaves the doubt as it was
  // (src/command.ts answerOf).
  const unanswered = unansweredAfter(from.unanswered, command.key, answerOf(result), press);
  const unsure = uncertainIf(unanswered !== undefined);
  const stillDoubt = unanswered === undefined ? {} : { unanswered };
  if (result.kind === "error") {
    const code: string = result.error.code;
    if (code === "UNAUTHENTICATED") return { ended: true };
    if (code === "FORBIDDEN")
      return refused(entryId, "archiveCatalogEntry", result.error.request_id, unanswered !== undefined);
    if (code === "PREVIEW_STALE" || code === "NOT_FOUND") {
      return next({ view: "stale", entryId, preview: from.preview, reason: text, ...unsure });
    }
    if (code === "STATE_CONFLICT") return next({ view: "decided", entryId, ...unsure });
    // Not expected (keyFor changes the key with the body), but a new key is the way out.
    if (code === "IDEMPOTENCY_MISMATCH") {
      return next({
        ...kept,
        ...stillDoubt,
        command: { key: randomUUID(), sentFor: null },
        problem: problemOf(result),
      });
    }
  }
  return next({ ...kept, ...stillDoubt, command, problem: problemOf(result) });
}
