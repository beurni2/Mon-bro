// S02's steps on one catalog entry, on Studio's server (cat §2.3, §3.2, §11; T54, T64): check a draft
// before publishing it, publish it, and discard it. The server action (./actions.ts) runs them for
// the entry's forms (./flow.tsx).
// - "Vérifier avant publication" reads the contract's previewCatalogPublish: each check, the probable
//   duplicates by exact attributes and the public card as buyers and shops will read it. It changes
//   nothing, and makes the publication's Idempotency-Key (T54).
// - Publishing sends the draft's number as previewed, the duplicates the operator named different
//   and the optional note (src/entries.ts publishBody), with `If-Match` the entry's version as the
//   page read it and the key kept while the body is the same (src/command.ts keyFor): a double press
//   or a retry after a lost answer gets the first receipt, never a second publication. Studio
//   refuses to send while a check other than the duplicates failed; the API checks again and
//   answers CATALOG_CHECKS_FAILED naming each, which the preview shows.
// - Discarding sends no body (the contract's discardCatalogDraft), with its own key and `If-Match`.
// - An attempt that got no answer may have gone through: the page says so, and a retry with nothing
//   changed sends the same key, whose answer settles it. Until then it stays in doubt (`unanswered`,
//   src/command.ts unansweredAfter), and a conflict answered to another key says the change made
//   may be the operator's own.
// - A draft changed since the page read it (VERSION_CONFLICT), or no draft any more (STATE_CONFLICT),
//   shows the entry read again with a notice; nothing is sent again. NOT_FOUND says the entry is no
//   longer accessible (T7); FORBIDDEN shows the refused state without signing out.
// Each step says when the entry must be read again (`reread`), and when the session ended (401),
// which only the caller can act on.
import { randomUUID } from "node:crypto";

import { call, type ApiResult, type CatalogEntryBody, type PublishPreviewBody } from "../../../../../src/api.ts";
import {
  clip,
  commandOf,
  digestOf,
  keyFor,
  REASON_MAX,
  unansweredAfter,
  unansweredOf,
  type CommandKey,
} from "../../../../../src/command.ts";
import { CHECKS, entryIdOf, publishBody, type CheckName, type PublishMissing } from "../../../../../src/entries.ts";
import type { StudioRole } from "../../../../../src/roles.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";

/** Why a step didn't go through, when the page stays where it was. */
export type Problem =
  | { readonly kind: "unreachable" }
  | { readonly kind: "refused"; readonly reference: string }
  | { readonly kind: "gone" }
  /** The API refused the publication: these checks failed (CATALOG_CHECKS_FAILED). */
  | { readonly kind: "checks"; readonly checks: readonly CheckName[] };

/** What the entry, read again, says happened meanwhile. */
export type Notice = "changed" | "noDraft";

export type PreviewState = {
  readonly view: "preview";
  readonly preview: PublishPreviewBody;
  readonly command: CommandKey;
  /** The duplicates named different, and the note, as the operator left them. */
  readonly ticked: readonly string[];
  readonly note: string;
  readonly missing?: PublishMissing;
  readonly problem?: Problem;
  /** The key of an attempt that got no answer, "*" for several: it may have gone through. */
  readonly unanswered?: string;
};

export type DiscardState = {
  readonly view: "discard";
  readonly command: CommandKey;
  readonly problem?: Problem;
  readonly unanswered?: string;
};

export type EntryState =
  | {
      readonly view: "entry";
      readonly notice?: Notice;
      /** True when an earlier attempt got no answer: the change made may be the operator's own. */
      readonly uncertain?: true;
      readonly problem?: Problem;
    }
  | PreviewState
  /** The entry as the API published it, and the note sent with it, shown once to the operator who
   * sent it. The page keeps the entry it read before, which says what the publication changed. */
  | { readonly view: "published"; readonly record: CatalogEntryBody; readonly note: string | null }
  | DiscardState
  | { readonly view: "discarded"; readonly record: CatalogEntryBody }
  | {
      readonly view: "refused";
      readonly operation: "previewCatalogPublish" | "publishCatalogEntry" | "discardCatalogDraft";
      readonly roles: readonly StudioRole[] | null;
      readonly reference: string;
    };

/** A step's result: the next state, or the session's end; and whether to read the entry again. */
export type StepOutcome =
  { readonly ended: true } | { readonly ended: false; readonly state: EntryState; readonly reread: boolean };

export const ENTRY: EntryState = { view: "entry" };

/** What the entry's forms name: its id and the version the page read. */
export interface Target {
  readonly id: string;
  readonly version: number;
}

/** The target as the form sent it, checked: an id the contract writes and a version ≥ 1. */
export function targetOf(id: string, version: string): Target | null {
  const checkedId = entryIdOf(id);
  const number = /^[1-9][0-9]{0,8}$/u.test(version) ? Number(version) : null;
  return checkedId === null || number === null ? null : { id: checkedId, version: number };
}

const stay = (state: EntryState): StepOutcome => ({ ended: false, state, reread: false });
const reread = (state: EntryState): StepOutcome => ({ ended: false, state, reread: true });

async function refused(
  operation: "previewCatalogPublish" | "publishCatalogEntry" | "discardCatalogDraft",
  reference: string,
): Promise<StepOutcome> {
  return stay({ view: "refused", operation, roles: await viewerRoles(), reference });
}

/** Reads the draft's checks, duplicates and card, and opens the publication with a new key. */
export async function openPreview(target: Target, token: string, mock: string | undefined): Promise<StepOutcome> {
  const result: ApiResult<PublishPreviewBody> = await call<PublishPreviewBody>("previewCatalogPublish", {
    method: "get",
    path: `/v1/studio/catalog-entries/${encodeURIComponent(target.id)}/publish-preview`,
    token,
    mock,
  });
  if (result.ok) {
    return stay({
      view: "preview",
      preview: result.data,
      command: { key: randomUUID(), sentFor: null },
      ticked: [],
      note: "",
    });
  }
  if (result.kind === "unreachable") return stay({ view: "entry", problem: { kind: "unreachable" } });
  switch (result.error.code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return refused("previewCatalogPublish", result.error.request_id);
    case "NOT_FOUND":
      return stay({ view: "entry", problem: { kind: "gone" } });
    case "STATE_CONFLICT":
      return reread({ view: "entry", notice: "noDraft" });
    default:
      return stay({ view: "entry", problem: { kind: "refused", reference: result.error.request_id } });
  }
}

/** The note as kept between steps: what was typed, up to a little more than the contract takes, so
 * a note too long is refused as such rather than cut. */
export function noteOf(typed: string): string {
  return clip(typed, REASON_MAX + 1);
}

/** Publishes the previewed draft, or says what it still lacks. */
export async function publish(
  from: PreviewState,
  target: Target,
  ticked: readonly string[],
  note: string,
  token: string,
  mock: string | undefined,
): Promise<StepOutcome> {
  // `from` comes from stateOf, which keeps no earlier problem or missing field.
  const base = { view: "preview", preview: from.preview, ticked, note: noteOf(note) } as const;
  const built = publishBody(from.preview, ticked, note);
  if ("missing" in built) {
    return stay({ ...base, command: from.command, ...unansweredOf(from.unanswered), missing: built.missing });
  }
  const command = keyFor(from.command, await digestOf(built.body), randomUUID);
  const result = await call<CatalogEntryBody>("publishCatalogEntry", {
    method: "post",
    path: `/v1/studio/catalog-entries/${encodeURIComponent(target.id)}/publications`,
    body: built.body,
    token,
    idempotencyKey: command.key,
    ifMatch: target.version,
    mock,
  });
  const unanswered = unansweredAfter(from.unanswered, command.key, result.ok || result.kind === "error");
  const doubt = unanswered === undefined ? {} : { unanswered };
  // Not read again: the page keeps the entry as it was, the "before" of F21's "Changement publié";
  // "Ouvrir l'entrée publiée" reads it again.
  if (result.ok) return stay({ view: "published", record: result.data, note: built.body.reason ?? null });
  if (result.kind === "unreachable") {
    return stay({ ...base, command, ...doubt, problem: { kind: "unreachable" } });
  }
  const uncertain = unanswered === undefined ? {} : { uncertain: true as const };
  switch (result.error.code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return refused("publishCatalogEntry", result.error.request_id);
    case "NOT_FOUND":
      return stay({ ...base, command, ...doubt, problem: { kind: "gone" } });
    case "CATALOG_CHECKS_FAILED":
      return stay({
        ...base,
        command,
        ...doubt,
        problem: { kind: "checks", checks: (result.error.failed_checks ?? []).filter((c) => CHECKS.includes(c)) },
      });
    case "VERSION_CONFLICT":
      return reread({ view: "entry", notice: "changed", ...uncertain });
    case "STATE_CONFLICT":
      return reread({ view: "entry", notice: "noDraft", ...uncertain });
    case "IDEMPOTENCY_MISMATCH":
      // The key met another body: the next send gets a new one.
      return stay({
        ...base,
        command: { key: randomUUID(), sentFor: null },
        ...doubt,
        problem: { kind: "refused", reference: result.error.request_id },
      });
    default:
      return stay({ ...base, command, ...doubt, problem: { kind: "refused", reference: result.error.request_id } });
  }
}

/** Opens the discard's confirmation, with its key. */
export function openDiscard(): EntryState {
  return { view: "discard", command: { key: randomUUID(), sentFor: null } };
}

/** The digest the discard's key is kept for: it sends no body, so one key serves every retry. */
const DISCARD = "discard";

/** Discards the draft as the page read it. */
export async function discard(
  from: DiscardState,
  target: Target,
  token: string,
  mock: string | undefined,
): Promise<StepOutcome> {
  const command = keyFor(from.command, DISCARD, randomUUID);
  const result = await call<CatalogEntryBody>("discardCatalogDraft", {
    method: "post",
    path: `/v1/studio/catalog-entries/${encodeURIComponent(target.id)}/draft-discards`,
    token,
    idempotencyKey: command.key,
    ifMatch: target.version,
    mock,
  });
  const unanswered = unansweredAfter(from.unanswered, command.key, result.ok || result.kind === "error");
  const doubt = unanswered === undefined ? {} : { unanswered };
  if (result.ok) return reread({ view: "discarded", record: result.data });
  if (result.kind === "unreachable")
    return stay({ view: "discard", command, ...doubt, problem: { kind: "unreachable" } });
  const uncertain = unanswered === undefined ? {} : { uncertain: true as const };
  switch (result.error.code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return refused("discardCatalogDraft", result.error.request_id);
    case "NOT_FOUND":
      return stay({ view: "discard", command, ...doubt, problem: { kind: "gone" } });
    case "VERSION_CONFLICT":
      return reread({ view: "entry", notice: "changed", ...uncertain });
    case "STATE_CONFLICT":
      return reread({ view: "entry", notice: "noDraft", ...uncertain });
    case "IDEMPOTENCY_MISMATCH":
      return stay({
        view: "discard",
        command: { key: randomUUID(), sentFor: null },
        ...doubt,
        problem: { kind: "refused", reference: result.error.request_id },
      });
    default:
      return stay({
        view: "discard",
        command,
        ...doubt,
        problem: { kind: "refused", reference: result.error.request_id },
      });
  }
}

// The state as the browser sends it back (`useActionState` keeps it in the page): checked, never
// trusted. Only what a next step uses is read; anything else is the entry's view.

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/** A preview as the browser sent it back, or null: its draft's number, its checks and duplicates
 * by id. Its card is shown again to the operator who read it, and sent nowhere. */
function previewOf(value: unknown): PublishPreviewBody | null {
  if (!isRecord(value)) return null;
  const { entry_id, draft_number, checks, duplicates } = value;
  if (entryIdOf(entry_id) === null) return null;
  if (typeof draft_number !== "number" || !Number.isInteger(draft_number) || draft_number < 1) return null;
  if (!Array.isArray(checks) || !Array.isArray(duplicates) || !isRecord(value["card"])) return null;
  const checked = checks.every(
    (c) => isRecord(c) && CHECKS.includes(c["check"] as CheckName) && typeof c["passed"] === "boolean",
  );
  const named = duplicates.every((d) => isRecord(d) && entryIdOf(d["id"]) !== null && typeof d["title"] === "string");
  return checked && named ? (value as unknown as PublishPreviewBody) : null;
}

/** The step a form came from, as the browser sent it back; anything malformed is the entry. */
export function stateOf(value: unknown): EntryState {
  if (!isRecord(value)) return ENTRY;
  if (value["view"] === "preview") {
    const preview = previewOf(value["preview"]);
    const command = commandOf(value["command"]);
    if (preview === null || command === null) return ENTRY;
    return { view: "preview", preview, command, ticked: [], note: "", ...unansweredOf(value["unanswered"]) };
  }
  if (value["view"] === "discard") {
    const command = commandOf(value["command"]);
    return command === null ? ENTRY : { view: "discard", command, ...unansweredOf(value["unanswered"]) };
  }
  return ENTRY;
}

/** The duplicates named different, as the form sent them: ids the preview lists, each once. */
export function tickedOf(preview: PublishPreviewBody, values: readonly string[]): readonly string[] {
  const listed = new Set(preview.duplicates.map((d) => d.id));
  return [...new Set(values.filter((id) => listed.has(id)))];
}
