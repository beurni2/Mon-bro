// S02's steps on one catalog entry, on Studio's server (cat §2.3, §3.2, §11; T54, T64): check a draft
// before publishing it, publish it, and discard it. The server action (./actions.ts) runs them for
// the entry's forms (./flow.tsx).
// - "Vérifier avant publication" reads the contract's previewCatalogPublish: each check, the probable
//   duplicates by exact attributes and the public card as buyers and shops will read it. It changes
//   nothing, and makes the publication's Idempotency-Key (T54).
// - The preview and the discard's confirmation keep the entry and the version they were opened
//   for (`target`): a form for another entry or version sends nothing, and says the entry changed.
// - Publishing sends the draft's number as previewed, the duplicates the operator named different
//   and the optional note (src/entries.ts publishBody), with `If-Match` the version the preview was
//   opened for and the key kept while the body and that version are the same (src/command.ts
//   keyFor): a double press or a retry after a lost answer gets the first receipt, never a second
//   publication. Only probable duplicates are named (`nameable`); one the catalog already holds
//   (FQ78), or a duplicates check failed with none listed, stops the publication like any other
//   failed check (src/entries.ts duplicatesStop). Studio refuses to send while such a check failed;
//   the API checks again and answers CATALOG_CHECKS_FAILED naming each, which turns the preview into
//   the checks' view (F19) with those marked, to check again.
// - A preview the catalog moved past since it was read: the API refuses a named duplicate that isn't
//   a probable one now, or a draft number that isn't the draft's (INVALID_REQUEST naming
//   `not_duplicate_ids` or `draft_number`), or the duplicates though each listed one was named
//   (CATALOG_CHECKS_FAILED). Nothing was published; the entry and its checks are read again, so the
//   operator examines them as they are now, the duplicates still listed still ticked for the same
//   draft. Duplicates refused again with no new one listed are held by something the preview lists
//   no entry for (`duplicatesRefused`, kept by "Vérifier à nouveau" while nothing listed changes),
//   which naming can't resolve. A refusal that nothing read again explains is said as a refusal.
//   Checks that can't be read again show the entry read again, saying so.
// - "Vérifier à nouveau" reads the entry again first, so the preview is for its version now.
// - Discarding sends no body (the contract's discardCatalogDraft), with its own key, kept for the
//   version the confirmation was opened for, and `If-Match`.
// - An attempt that got no answer may have gone through: the page says so, and a retry with nothing
//   changed sends the same key, whose answer settles it. Until then it stays in doubt (`unanswered`,
//   src/command.ts unansweredAfter), and a conflict answered to another key says the change made
//   may be the operator's own.
// - A draft changed since the page read it (VERSION_CONFLICT), or no draft any more (STATE_CONFLICT),
//   shows the entry read again with a notice; nothing is sent again. NOT_FOUND reads the entry
//   again, which then answers like any missing entry (T7); FORBIDDEN shows the refused state without
//   signing out.
// Each step says when the entry must be read again (`reread`), and when the session ended (401),
// which only the caller can act on.
import { randomUUID } from "node:crypto";

import { call, type ApiResult, type CatalogEntryBody, type PublishPreviewBody } from "../../../../../src/api.ts";
import {
  answerOf,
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
} from "../../../../../src/command.ts";
import {
  CHECKS,
  entryIdOf,
  probableDuplicates,
  publishBody,
  type CheckName,
  type PublishMissing,
} from "../../../../../src/entries.ts";
import type { InvalidFields } from "../../../../../src/entry-form.ts";
import type { StudioRole } from "../../../../../src/roles.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";

/** Why a step didn't go through, when the page stays where it was. */
export type Problem =
  | { readonly kind: "unreachable" }
  /** The API refused, with its request id; null when its answer was for another entry. */
  | { readonly kind: "refused"; readonly reference: string | null }
  /** A save that got no answer: the draft may have been saved. */
  | { readonly kind: "unsaved" }
  | { readonly kind: "gone" }
  /** The API refused the publication: these checks failed (CATALOG_CHECKS_FAILED). `unread`: the
   * checks couldn't be read again after it. */
  | { readonly kind: "checks"; readonly checks: readonly CheckName[]; readonly unread?: true }
  /** The API refused the publication because the preview no longer holds: a named duplicate isn't a
   * probable one now, or the draft isn't the one previewed. */
  | { readonly kind: "stale"; readonly unread?: true };

/** What the entry, read again, says happened meanwhile: its draft changed, it has no draft any
 * more, or it was archived, so it takes no new version. */
export type Notice = "changed" | "noDraft" | "archived";

export type PreviewState = {
  readonly view: "preview";
  /** The entry and version the preview was opened for: what a publication names (If-Match). */
  readonly target: Target;
  readonly preview: PublishPreviewBody;
  readonly command: CommandKey;
  /** The duplicates named different, and the note, as the operator left them. */
  readonly ticked: readonly string[];
  readonly note: string;
  readonly missing?: PublishMissing;
  readonly problem?: Problem;
  /** The key of an attempt that got no answer, "*" for several: it may have gone through. */
  readonly unanswered?: string;
  /** The API refused the duplicates with each probable one named, and lists no new one: something
   * the preview names no entry for holds the name, so the duplicates stop the publication. */
  readonly duplicatesRefused?: true;
};

export type DiscardState = {
  readonly view: "discard";
  /** The entry and version the confirmation was opened for. */
  readonly target: Target;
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
      /** The draft just saved, by its number, and the entry's version after it (the form starts
       * again from it). */
      readonly saved?: { readonly number: number; readonly version: number };
      /** The editor's fields Studio or the API refused, and why. */
      readonly invalid?: InvalidFields;
      /** The save changed nothing, so nothing was sent. */
      readonly unchanged?: true;
      /** A save that got no answer: it may have been made (src/command.ts's doubt, for a write that
       * carries `If-Match` and no key: its retry meets VERSION_CONFLICT if the first went through). */
      readonly saveDoubt?: true;
      /** The problem or notice is a save's (the editor's words), not a check's. */
      readonly saving?: true;
      readonly problem?: Problem;
    }
  | PreviewState
  /** The entry as the API published it, and the note sent with it, shown once to the operator who
   * sent it, over the entry read again. */
  | { readonly view: "published"; readonly record: CatalogEntryBody; readonly note: string | null }
  | DiscardState
  | { readonly view: "discarded"; readonly record: CatalogEntryBody }
  | {
      readonly view: "refused";
      readonly operation: EntryOperation;
      readonly roles: readonly StudioRole[] | null;
      readonly reference: string;
      /** An earlier send that got no answer is still in doubt. */
      readonly uncertain?: true;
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

export const stay = (state: EntryState): StepOutcome => ({ ended: false, state, reread: false });
export const reread = (state: EntryState): StepOutcome => ({ ended: false, state, reread: true });

/** The operations the entry's steps send, as a refusal names them. */
export type EntryOperation =
  "previewCatalogPublish" | "publishCatalogEntry" | "discardCatalogDraft" | "saveCatalogVersion";

export async function refused(
  operation: EntryOperation,
  reference: string,
  uncertain: { uncertain?: true } = {},
): Promise<StepOutcome> {
  return stay({ view: "refused", operation, roles: await viewerRoles(), reference, ...uncertain });
}

/** Reads the draft's checks, duplicates and card, and opens the publication for `target` with a
 * new key. An attempt still in doubt (`unanswered`) stays in doubt. */
export async function openPreview(
  target: Target,
  token: string,
  mock: string | undefined,
  unanswered?: string,
): Promise<StepOutcome> {
  const result: ApiResult<PublishPreviewBody> = await call<PublishPreviewBody>("previewCatalogPublish", {
    method: "get",
    path: `/v1/studio/catalog-entries/${encodeURIComponent(target.id)}/publish-preview`,
    token,
    mock,
  });
  const doubt = unansweredOf(unanswered);
  const uncertain = uncertainIf(doubt.unanswered !== undefined);
  if (result.ok) {
    if (result.data.entry_id !== target.id) {
      return stay({ view: "entry", problem: { kind: "refused", reference: null }, ...uncertain });
    }
    return stay({
      view: "preview",
      target,
      preview: result.data,
      command: { key: randomUUID(), sentFor: null },
      ticked: [],
      note: "",
      ...doubt,
    });
  }
  if (result.kind === "unreachable") return stay({ view: "entry", problem: { kind: "unreachable" }, ...uncertain });
  switch (result.error.code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return refused("previewCatalogPublish", result.error.request_id, uncertain);
    case "NOT_FOUND":
      return reread({ view: "entry", problem: { kind: "gone" }, ...uncertain });
    case "STATE_CONFLICT":
      return reread({ view: "entry", notice: "noDraft", ...uncertain });
    default:
      return stay({
        view: "entry",
        problem: { kind: "refused", reference: result.error.request_id },
        ...uncertain,
      });
  }
}

const readEntry = (id: string, token: string, mock: string | undefined) =>
  call<CatalogEntryBody>("getStudioCatalogEntry", {
    method: "get",
    path: `/v1/studio/catalog-entries/${encodeURIComponent(id)}`,
    token,
    mock,
  });

/** A step made. The page is read again under it once the product answers: a page that can't be read
 * shows nothing else, and what was made would go unsaid. */
async function done(state: EntryState, target: Target, token: string, mock: string | undefined): Promise<StepOutcome> {
  return (await readEntry(target.id, token, mock)).ok ? reread(state) : stay(state);
}

/** "Vérifier à nouveau": reads the entry again, then its checks, for the version it has now; the
 * page reads it again too. The note typed for the publication stays with the checks read again
 * (part 7's F30). */
export async function checkAgain(
  from: PreviewState,
  note: string,
  token: string,
  mock: string | undefined,
): Promise<StepOutcome> {
  const typed = noteOf(note);
  const read = await readEntry(from.target.id, token, mock);
  if (!read.ok) {
    if (read.kind === "unreachable") return stay({ ...kept(from), note: typed, problem: { kind: "unreachable" } });
    switch (read.error.code) {
      case "UNAUTHENTICATED":
        return { ended: true };
      case "FORBIDDEN":
        return refused("previewCatalogPublish", read.error.request_id, uncertainIf(from.unanswered !== undefined));
      case "NOT_FOUND":
        return reread({ view: "entry", problem: { kind: "gone" }, ...uncertainIf(from.unanswered !== undefined) });
      default:
        return stay({ ...kept(from), note: typed, problem: { kind: "refused", reference: read.error.request_id } });
    }
  }
  if (read.data.id !== from.target.id)
    return stay({ ...kept(from), note: typed, problem: { kind: "refused", reference: null } });
  const outcome = await openPreview({ id: read.data.id, version: read.data.version }, token, mock, from.unanswered);
  if (outcome.ended) return outcome;
  const state = outcome.state.view === "preview" ? { ...outcome.state, note: typed } : outcome.state;
  // Duplicates the API refused with each named stay refused for the same draft while the checks
  // list no probable duplicate the refused preview didn't: nothing they show has changed.
  if (from.duplicatesRefused === true && state.view === "preview" && sameDraft(state, from)) {
    const before = new Set(probableDuplicates(from.preview).map((d) => d.id));
    if (refusedWithEach(state.preview, before)) return reread({ ...state, duplicatesRefused: true });
  }
  return reread(state);
}

/** The preview as it was, without the last attempt's problem or missing field. */
function kept(from: PreviewState): PreviewState {
  return {
    view: "preview",
    target: from.target,
    preview: from.preview,
    command: from.command,
    ticked: from.ticked,
    note: from.note,
    ...unansweredOf(from.unanswered),
  };
}

/** The note as kept between steps: what was typed, up to a little more than the contract takes, so
 * a note too long is refused as such rather than cut. */
export function noteOf(typed: string): string {
  return clip(typed, REASON_MAX + 1);
}

/** Publishes the previewed draft, or says what it still lacks. */
export async function publish(
  from: PreviewState,
  ticked: readonly string[],
  note: string,
  token: string,
  mock: string | undefined,
  press: Press = pressOf(null),
): Promise<StepOutcome> {
  // `from` comes from stateOf, which keeps no earlier problem or missing field.
  const { target } = from;
  const base = { view: "preview", target, preview: from.preview, ticked, note: noteOf(note) } as const;
  const built = publishBody(from.preview, ticked, note);
  if ("missing" in built) {
    return stay({ ...base, command: from.command, ...unansweredOf(from.unanswered), missing: built.missing });
  }
  // The key is kept for this body at this version: another version is another command.
  const command = await keyFor(from.command, await digestOf({ body: built.body, version: target.version }), press);
  const result = await call<CatalogEntryBody>("publishCatalogEntry", {
    method: "post",
    path: `/v1/studio/catalog-entries/${encodeURIComponent(target.id)}/publications`,
    body: built.body,
    token,
    idempotencyKey: command.key,
    ifMatch: target.version,
    mock,
  });
  const unanswered = unansweredAfter(from.unanswered, command.key, answerOf(result), press);
  const doubt = unanswered === undefined ? {} : { unanswered };
  if (result.ok) {
    return done({ view: "published", record: result.data, note: built.body.reason ?? null }, target, token, mock);
  }
  if (result.kind === "unreachable") {
    return stay({ ...base, command, ...doubt, problem: { kind: "unreachable" } });
  }
  const uncertain = unanswered === undefined ? {} : { uncertain: true as const };
  switch (result.error.code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return refused("publishCatalogEntry", result.error.request_id, uncertain);
    case "NOT_FOUND":
      return reread({ view: "entry", problem: { kind: "gone" }, ...uncertain });
    case "CATALOG_CHECKS_FAILED": {
      // The API's checks outrank the preview's: those it names are marked failed, which shows the
      // checks' view (F19) and its "Vérifier à nouveau" rather than the same publication again.
      const failed = (result.error.failed_checks ?? []).filter((c) => CHECKS.includes(c));
      const problem: Problem = { kind: "checks", checks: failed };
      const checks = from.preview.checks.map((c) => (failed.includes(c.check) ? { ...c, passed: false } : c));
      const marked: PreviewState = {
        ...base,
        preview: { ...from.preview, checks, publishable: false },
        command,
        ...doubt,
        problem,
      };
      if (!failed.includes("duplicates")) return stay(marked);
      // Each probable duplicate was named (publishBody): a new one was published meanwhile, or
      // something the preview lists no entry for holds the name. The checks read again tell which;
      // unread, the entry shows read again, with the checks named and nothing more claimed.
      const named = new Set(built.body.not_duplicate_ids ?? []);
      const outcome = await readAgain(from, { ...base, command, ...doubt }, ticked, problem, token, mock);
      if (outcome === null) return reread({ view: "entry", problem: { ...problem, unread: true }, ...uncertain });
      if (outcome.ended || outcome.state.view !== "preview") return outcome;
      return refusedWithEach(outcome.state.preview, named)
        ? reread({ ...outcome.state, duplicatesRefused: true })
        : outcome;
    }
    case "INVALID_REQUEST": {
      const param = result.error.param;
      const refusal: Problem = { kind: "refused", reference: result.error.request_id };
      if (param !== "not_duplicate_ids" && param !== "draft_number") {
        return stay({ ...base, command, ...doubt, problem: refusal });
      }
      // The preview no longer holds: nothing was published, and no attempt in doubt was either (a
      // publication raises the version, which If-Match refuses before these), so the doubt ends.
      // The checks read again, as they are now.
      const settled: PreviewState = { ...base, command };
      const outcome = await readAgain(from, settled, ticked, { kind: "stale" }, token, mock);
      if (outcome === null) return reread({ view: "entry", problem: { kind: "stale", unread: true } });
      if (outcome.ended || outcome.state.view !== "preview") return outcome;
      // The same draft, each duplicate named still probable: nothing changed that explains the
      // refusal, so it's said as one, with its reference, rather than as checks that changed.
      const fresh = outcome.state.preview;
      const listed = new Set(probableDuplicates(fresh).map((d) => d.id));
      const unchanged =
        fresh.draft_number === from.preview.draft_number &&
        (built.body.not_duplicate_ids ?? []).every((id) => listed.has(id));
      return unchanged ? reread({ ...outcome.state, problem: refusal }) : outcome;
    }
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

/** Whether checks read again after the API refused the duplicates still list only the probable
 * duplicates that were named, the check failing: something they list no entry for holds the name. */
function refusedWithEach(fresh: PublishPreviewBody, named: ReadonlySet<string>): boolean {
  const listed = probableDuplicates(fresh);
  const failed = fresh.checks.some((c) => c.check === "duplicates" && !c.passed);
  return failed && listed.length > 0 && listed.every((d) => named.has(d.id));
}

/** Whether a preview read again is for the draft and version another was opened for. */
const sameDraft = (a: PreviewState, b: PreviewState) =>
  sameTarget(a.target, b.target) && a.preview.draft_number === b.preview.draft_number;

/**
 * After a publication the API refused because the preview no longer holds: the entry and its checks
 * read again ("Vérifier à nouveau", from `settled`, the state after the refusal), with `problem`
 * saying why nothing was published and the note kept. A tick says the operator compared this draft
 * with that entry, so the duplicates still listed as probable stay ticked only for the same draft at
 * the same version as `from`. Null when they couldn't be read (no answer, or a refusal the read's
 * own words don't fit): the caller says so in its own way.
 */
async function readAgain(
  from: PreviewState,
  settled: PreviewState,
  ticked: readonly string[],
  problem: Problem,
  token: string,
  mock: string | undefined,
): Promise<StepOutcome | null> {
  const outcome = await checkAgain(settled, settled.note, token, mock);
  if (outcome.ended) return outcome;
  const { state } = outcome;
  if (state.view === "preview") {
    if (state.problem !== undefined) return null;
    const kept = sameDraft(state, from) ? tickedOf(state.preview, ticked) : [];
    return reread({ ...state, ticked: kept, note: settled.note, problem });
  }
  // The entry gone, without a draft, another entry's answer, or the refused state: the read's own.
  return state.view === "entry" && state.problem?.kind === "unreachable" ? null : outcome;
}

/** Opens the discard's confirmation for `target`, with its key. */
export function openDiscard(target: Target): EntryState {
  return { view: "discard", target, command: { key: randomUUID(), sentFor: null } };
}

/** Discards the draft at the version the confirmation was opened for. It sends no body, so its key
 * is kept for that version: every retry sends the same. */
export async function discard(
  from: DiscardState,
  token: string,
  mock: string | undefined,
  press: Press = pressOf(null),
): Promise<StepOutcome> {
  const { target } = from;
  const command = await keyFor(from.command, await digestOf({ discard: target.version }), press);
  const result = await call<CatalogEntryBody>("discardCatalogDraft", {
    method: "post",
    path: `/v1/studio/catalog-entries/${encodeURIComponent(target.id)}/draft-discards`,
    token,
    idempotencyKey: command.key,
    ifMatch: target.version,
    mock,
  });
  const unanswered = unansweredAfter(from.unanswered, command.key, answerOf(result), press);
  const doubt = unanswered === undefined ? {} : { unanswered };
  if (result.ok) return done({ view: "discarded", record: result.data }, target, token, mock);
  if (result.kind === "unreachable")
    return stay({ view: "discard", target, command, ...doubt, problem: { kind: "unreachable" } });
  const uncertain = unanswered === undefined ? {} : { uncertain: true as const };
  switch (result.error.code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return refused("discardCatalogDraft", result.error.request_id, uncertain);
    case "NOT_FOUND":
      return reread({ view: "entry", problem: { kind: "gone" }, ...uncertain });
    case "VERSION_CONFLICT":
      return reread({ view: "entry", notice: "changed", ...uncertain });
    case "STATE_CONFLICT":
      return reread({ view: "entry", notice: "noDraft", ...uncertain });
    case "IDEMPOTENCY_MISMATCH":
      return stay({
        view: "discard",
        target,
        command: { key: randomUUID(), sentFor: null },
        ...doubt,
        problem: { kind: "refused", reference: result.error.request_id },
      });
    default:
      return stay({
        view: "discard",
        target,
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
  const named = duplicates.every(
    (d) =>
      isRecord(d) &&
      entryIdOf(d["id"]) !== null &&
      typeof d["title"] === "string" &&
      (d["nameable"] === undefined || typeof d["nameable"] === "boolean"),
  );
  return checked && named ? (value as unknown as PublishPreviewBody) : null;
}

/** A step's target as the browser sent it back: an id the contract writes and a version ≥ 1, as
 * numbers (only a form's field sends it as text), or null. */
function targetFrom(value: unknown): Target | null {
  if (!isRecord(value) || typeof value["version"] !== "number") return null;
  return targetOf(typeof value["id"] === "string" ? value["id"] : "", String(value["version"]));
}

/** The step a form came from, as the browser sent it back; anything malformed is the entry. */
export function stateOf(value: unknown): EntryState {
  if (!isRecord(value)) return ENTRY;
  if (value["view"] === "entry") return entryOf(value);
  const target = targetFrom(value["target"]);
  const command = commandOf(value["command"]);
  if (target === null || command === null) return ENTRY;
  if (value["view"] === "preview") {
    const preview = previewOf(value["preview"]);
    if (preview === null || preview.entry_id !== target.id) return ENTRY;
    return {
      view: "preview",
      target,
      preview,
      command,
      ticked: [],
      note: "",
      ...unansweredOf(value["unanswered"]),
      // Taken back as sent: it only keeps the operator's own "Publier" disabled.
      ...(value["duplicatesRefused"] === true ? { duplicatesRefused: true as const } : {}),
    };
  }
  if (value["view"] === "discard") return { view: "discard", target, command, ...unansweredOf(value["unanswered"]) };
  return ENTRY;
}

/** The entry's view as the browser sent it back: only whether a save is in doubt is kept. */
function entryOf(value: unknown): EntryState {
  return isRecord(value) && value["view"] === "entry" && value["saveDoubt"] === true
    ? { view: "entry", saveDoubt: true }
    : ENTRY;
}

/** Whether a form names the entry and version its step was opened for. */
export function sameTarget(a: Target, b: Target): boolean {
  return a.id === b.id && a.version === b.version;
}

/** The duplicates named different, as the form sent them: ids the preview lists as probable, each
 * once; never one the catalog holds, which naming doesn't resolve. */
export function tickedOf(preview: PublishPreviewBody, values: readonly string[]): readonly string[] {
  const listed = new Set(probableDuplicates(preview).map((d) => d.id));
  return [...new Set(values.filter((id) => listed.has(id)))];
}
