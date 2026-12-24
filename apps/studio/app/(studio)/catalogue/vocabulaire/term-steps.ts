// S02 / Vocabulaire / Nouveau terme and Modifier on Studio's server (handoff 4's F20 and F21; ai §16.2,
// §17; ADR-041; T6, T7, T54, T68): a term created or changed. The server actions (./term-actions.ts)
// run these for the form (./term-form.tsx); what was typed is checked first (src/term-form.ts
// checkedTerm), and nothing is sent while a field lacks what the contract asks.
// - A creation is createStudioVocabularyTerm, idempotent: one Idempotency-Key, made with the page and
//   kept while the body is the same (src/command.ts keyFor), so a double press or a retry after a lost
//   answer gets the first receipt, never a second term. While an attempt is in doubt, only the same
//   body is sent again.
// - A change is updateStudioVocabularyTerm: the term restated whole, a PUT with `If-Match` the version
//   the form was made against and no key (the contract's operation is versioned, not idempotent). The
//   term is read first, so one changed meanwhile sends nothing: if a change of this form's was in doubt
//   and the term now says what the form says, the change is done; otherwise the form shows the term as
//   it is now, lays it under the fields the operator didn't touch (src/term-form.ts rebasedTerm, from
//   the `base-*` fields the form sends back) and takes its version, so a second press is the
//   operator's own, made knowing what it replaces. A term retired ends the form (STATE_CONFLICT, or the
//   read). A change that got no answer is in doubt until the term is read: moved, it says whether the
//   change went through; still at the form's version, it hadn't, and the change is sent
//   again, whose own answer settles the doubt; a version conflict right after that read may be the
//   attempt in doubt landing late, so the term read again weighs it.
// - INVALID_REQUEST naming `phrase` is a phrase another active term holds: Studio looks for it
//   (listStudioVocabulary, `q` the phrase) to name it at the field, as F21 does, and says only that the
//   phrase is taken when it can't find it. Naming `value`, a value not in the category's published
//   schema; naming `category_ids`, `category_id` or `reason`, that field. NOT_FOUND naming `category_id`
//   or `category_ids` is a category that isn't active (F21's "archivé"); NOT_FOUND naming nothing, the
//   term gone (T7). FORBIDDEN shows the refused state; 401 ends the session.
import { randomUUID } from "node:crypto";

import {
  call,
  type ApiResult,
  type VocabularyPageBody,
  type VocabularyTermBody,
  type VocabularyTermDetailBody,
} from "../../../../src/api.ts";
import {
  answerOf,
  type CommandKey,
  commandOf,
  digestOf,
  keyFor,
  type Press,
  pressOf,
  settlesDoubt,
  unansweredAfter,
  unansweredOf,
  uncertainIf,
} from "../../../../src/command.ts";
import type { StudioRole } from "../../../../src/roles.ts";
import {
  checkedTerm,
  holderIn,
  rebasedTerm,
  sameAsBody,
  startOf,
  type Holder,
  type TermBase,
  type TermInput,
  type TermInvalid,
  type TermStart,
  type TermTyped,
} from "../../../../src/term-form.ts";
import {
  catalogWords,
  pickTerm,
  pickTermDetail,
  pickVocabularyPage,
  termPath,
  type PickedTerm,
} from "../../../../src/vocabulary.ts";
import { viewerRoles } from "../../../../src/viewer.ts";

const LIST_PATH = "/v1/studio/ai/vocabulary";

/** The term as read again when it changed since the form was made: what it says now, and what the
 * form starts from from then on. */
export type CurrentTerm = TermStart & { readonly catalog: string };

export type TermProblem =
  /** No answer: the creation or the change may have been made. */
  | { readonly kind: "unreachable" }
  /** The term couldn't be read before a change, and nothing is in doubt: nothing sent. */
  | { readonly kind: "unread" }
  | { readonly kind: "refused"; readonly reference: string | null }
  /** A field refused, by Studio's check or the API: said at the field. */
  | { readonly kind: "fields" }
  /** A creation is in doubt and the form changed since: nothing sent. */
  | { readonly kind: "doubtChanged" }
  /** The form says what the term says already: nothing sent. */
  | { readonly kind: "unchanged" }
  /** The term isn't there any more, or this account can't see it (T7). */
  | { readonly kind: "gone" }
  /** Changed by someone else since the form was made: nothing sent. */
  | { readonly kind: "changed"; readonly current: CurrentTerm };

/** What every form state may carry: what was typed (kept on every outcome but success, so a page drawn
 * again shows it), the fields refused, the term that holds the phrase, and how the last send ended. */
interface Shown {
  readonly typed?: TermTyped;
  readonly invalid?: TermInvalid;
  readonly holder?: Holder;
  readonly problem?: TermProblem;
}

export type CreateState =
  | (Shown & {
      readonly view: "form";
      readonly command: CommandKey;
      /** The key of an attempt that got no answer, "*" for several: it may have gone through. */
      readonly unanswered?: string;
    })
  | {
      readonly view: "refused";
      readonly roles: readonly StudioRole[] | null;
      readonly reference: string;
      /** An earlier send that got no answer is still in doubt. */
      readonly uncertain?: true;
    };

export type CreateFormState = Extract<CreateState, { view: "form" }>;

export type CreateOutcome =
  | { readonly ended: true }
  | { readonly ended: false; readonly created: string }
  | { readonly ended: false; readonly state: CreateState };

export type SaveState =
  | (Shown & {
      readonly view: "form";
      /** The version the next press sends as `If-Match`: the form's, or the one read since. */
      readonly version?: number;
      /** A change got no answer: it may have gone through. */
      readonly unanswered?: true;
    })
  /** The term is retired: nothing more to change; `uncertain` when an earlier change is still in doubt. */
  | { readonly view: "retired"; readonly uncertain?: true }
  | {
      readonly view: "refused";
      readonly roles: readonly StudioRole[] | null;
      readonly reference: string;
      /** An earlier send that got no answer is still in doubt. */
      readonly uncertain?: true;
    };

export type SaveFormState = Extract<SaveState, { view: "form" }>;

export type SaveOutcome =
  | { readonly ended: true }
  | { readonly ended: false; readonly saved: string }
  | { readonly ended: false; readonly state: SaveState };

type Failed = Exclude<ApiResult<unknown>, { ok: true }>;

const VERSION = /^[1-9][0-9]{0,8}$/u;

/** A version as a form or the state sent back carries it, or null for anything Studio wouldn't send. */
export function formVersionOf(value: unknown): number | null {
  if (typeof value === "number") return Number.isSafeInteger(value) && value >= 1 && value < 1e9 ? value : null;
  return typeof value === "string" && VERSION.test(value) ? Number(value) : null;
}

/** The creation's state as the browser sent it back: its key and its doubt; anything else is a new
 * form with a new key. The page makes the first, so a form pressed before the page's scripts run, or
 * sent twice, carries one key (T54). */
export function createStateOf(value: unknown): CreateFormState {
  if (typeof value === "object" && value !== null && (value as { view?: unknown }).view === "form") {
    const record = value as Record<string, unknown>;
    const command = commandOf(record["command"]);
    if (command !== null) return { view: "form", command, ...unansweredOf(record["unanswered"]) };
  }
  return { view: "form", command: { key: randomUUID(), sentFor: null } };
}

/** Whether the change's state the browser sent back says a change is in doubt; nothing else is read
 * from it. */
export function doubtOf(value: unknown): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { view?: unknown }).view === "form" &&
    (value as { unanswered?: unknown }).unanswered === true
  );
}

/** The active term that holds the phrase the API refused, if Studio can find it; null otherwise. */
async function holderOf(
  phrase: string,
  self: string | null,
  token: string,
  mock: string | undefined,
): Promise<Holder | null> {
  const query = new URLSearchParams({ status: "active", q: phrase });
  const read = await call<VocabularyPageBody>("listStudioVocabulary", {
    method: "get",
    path: `${LIST_PATH}?${query.toString()}`,
    token,
    mock,
  });
  if (!read.ok) return null;
  const page = pickVocabularyPage(read.data);
  return page === null ? null : holderIn(page, phrase, self);
}

/** A field the API refused, with the term holding the phrase when that's the field; null for a
 * refusal that names no field of the form's. */
async function refusedField(
  failed: Extract<Failed, { kind: "error" }>,
  body: TermInput,
  self: string | null,
  token: string,
  mock: string | undefined,
): Promise<{ readonly invalid: TermInvalid; readonly holder?: Holder } | null> {
  const { code, param } = failed.error;
  if (code === "NOT_FOUND") {
    if (param === "category_id") return { invalid: { category: "inactive" } };
    if (param === "category_ids") return { invalid: { categories: "inactive" } };
    return null;
  }
  if (code !== "INVALID_REQUEST") return null;
  switch (param) {
    case "phrase": {
      const holder = await holderOf(body.phrase, self, token, mock);
      return { invalid: { phrase: "taken" }, ...(holder === null ? {} : { holder }) };
    }
    case "category_id":
      return { invalid: { category: "refused" } };
    case "value":
      return { invalid: { value: "refused" } };
    case "category_ids":
      return { invalid: { categories: "refused" } };
    case "reason":
      return { invalid: { reason: "missing" } };
    default:
      return null;
  }
}

/** Creates the term the form describes, or says what it lacks. */
export async function createTerm(
  from: CreateFormState,
  typed: TermTyped,
  token: string,
  mock: string | undefined,
  press: Press = pressOf(null),
): Promise<CreateOutcome> {
  const stay = (state: CreateState): CreateOutcome => ({ ended: false, state });
  const kept = { view: "form" as const, command: from.command, typed, ...unansweredOf(from.unanswered) };
  const verdict = checkedTerm(typed);
  if ("invalid" in verdict) return stay({ ...kept, invalid: verdict.invalid, problem: { kind: "fields" } });
  const { body } = verdict;
  const digest = await digestOf(body);
  // While an attempt is in doubt, only its own body goes again: another would need another key, and
  // the first may have made a term.
  if (from.unanswered !== undefined && from.command.sentFor !== digest) {
    return stay({ ...kept, problem: { kind: "doubtChanged" } });
  }
  const command = await keyFor(from.command, digest, press);
  const result = await call<VocabularyTermBody>("createStudioVocabularyTerm", {
    method: "post",
    path: LIST_PATH,
    body,
    token,
    idempotencyKey: command.key,
    mock,
  });
  if (result.ok) {
    // The receipt of this key, so of this body: its phrase may come back as the API keeps it.
    const created = pickTerm(result.data);
    if (created !== null && created.kind === body.kind) return { ended: false, created: created.id };
    // Created, but answered with what Studio won't read as this term: kept in doubt, so a retry gets
    // the same receipt.
    const still = unansweredAfter(from.unanswered, command.key, false, press);
    return stay({ view: "form", command, typed, ...unansweredOf(still), problem: { kind: "unreachable" } });
  }
  // A throttle comes before the key is looked up (src/command.ts answerOf): this attempt wasn't made,
  // and one in doubt before it stays so.
  const unanswered = unansweredAfter(from.unanswered, command.key, answerOf(result), press);
  const form = (shown: Shown, next: CommandKey = command): CreateOutcome =>
    stay({ view: "form", command: next, typed, ...unansweredOf(unanswered), ...shown });
  if (result.kind === "unreachable") return form({ problem: { kind: "unreachable" } });
  const reference = result.error.request_id;
  switch (result.error.code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return stay({
        view: "refused",
        roles: await viewerRoles(),
        reference,
        ...uncertainIf(unanswered !== undefined),
      });
    case "IDEMPOTENCY_MISMATCH":
      // Not expected (keyFor changes the key with the body), but a new key is the way out: for this
      // body only, as the key in doubt stays so.
      return form({ problem: { kind: "refused", reference } }, { key: randomUUID(), sentFor: digest });
    default: {
      const field = await refusedField(result, body, null, token, mock);
      if (field !== null) return form({ ...field, problem: { kind: "fields" } });
      return form({ problem: { kind: "refused", reference } });
    }
  }
}

/** The term the form names, read now: picked, gone, or a failure. */
async function readTerm(
  termId: string,
  token: string,
  mock: string | undefined,
): Promise<{ readonly term: PickedTerm } | { readonly failed: Failed } | { readonly broken: true }> {
  const read = await call<VocabularyTermDetailBody>("getStudioVocabularyTerm", {
    method: "get",
    path: termPath(termId),
    token,
    mock,
  });
  if (!read.ok) return { failed: read };
  const detail = pickTermDetail(read.data);
  if (detail === null || detail.term.id !== termId) return { broken: true };
  return { term: detail.term };
}

/** What the change's target is: the term, and the version the form was made against. */
export interface SaveTarget {
  readonly termId: string;
  readonly version: number;
}

/** Saves the form's restatement of the term, or says why not. `base`: what the form started from;
 * `doubt`: an earlier change of this form's got no answer. */
export async function saveTerm(
  target: SaveTarget,
  typed: TermTyped,
  base: TermBase | null,
  doubt: boolean,
  token: string,
  mock: string | undefined,
): Promise<SaveOutcome> {
  const stay = (state: SaveState): SaveOutcome => ({ ended: false, state });
  const inDoubt = (still: boolean) => (still ? { unanswered: true as const } : {});
  const plain = { view: "form" as const, version: target.version, typed };
  const kept = { ...plain, ...inDoubt(doubt) };

  /** A read or a change that failed; `still`, whether a change is still in doubt. */
  const failure = async (failed: Failed, still: boolean): Promise<SaveOutcome> => {
    const shown = { ...plain, ...inDoubt(still) };
    // No answer to a read, with nothing in doubt, says only that nothing was sent.
    if (failed.kind === "unreachable") return stay({ ...shown, problem: { kind: still ? "unreachable" : "unread" } });
    switch (failed.error.code) {
      case "UNAUTHENTICATED":
        return { ended: true };
      case "FORBIDDEN":
        return stay({
          view: "refused",
          roles: await viewerRoles(),
          reference: failed.error.request_id,
          ...uncertainIf(still),
        });
      case "NOT_FOUND":
        return stay({ ...shown, problem: { kind: "gone" } });
      default:
        return stay({ ...shown, problem: { kind: "refused", reference: failed.error.request_id } });
    }
  };

  /** The term read now, against the form's version: done, retired, moved, or to be sent. */
  const against = (term: PickedTerm, body: TermInput, still: boolean): SaveOutcome | null => {
    if (term.status === "retired") return stay({ view: "retired", ...uncertainIf(still) });
    if (term.version === target.version) return null;
    // Moved since the form was made: this form's change in doubt, if the term now says what the form
    // says; otherwise someone else's (or this one's, changed again since), shown with the version now
    // read, which the next press sends, laid under the fields the operator didn't touch. Someone
    // else's identical change isn't this operator's: shown, and their reason is never claimed recorded.
    if (still && sameAsBody(term, body)) return { ended: false, saved: term.id };
    return stay({
      view: "form",
      version: term.version,
      typed: rebasedTerm(typed, base, term),
      ...inDoubt(still),
      problem: { kind: "changed", current: { ...startOf(term), catalog: catalogWords(term) } },
    });
  };

  const verdict = checkedTerm(typed);
  if ("invalid" in verdict) return stay({ ...kept, invalid: verdict.invalid, problem: { kind: "fields" } });
  const { body } = verdict;
  const read = await readTerm(target.termId, token, mock);
  if ("failed" in read) return failure(read.failed, doubt);
  // A term Studio can't read, or a form whose kind isn't the term's (the contract keeps it): nothing
  // sent.
  if ("broken" in read || read.term.kind !== body.kind) {
    return stay({ ...kept, problem: { kind: "refused", reference: null } });
  }
  const moved = against(read.term, body, doubt);
  if (moved !== null) return moved;
  // At the form's version: nothing in doubt went through, as it would have moved the version.
  if (sameAsBody(read.term, body))
    return stay({ view: "form", version: target.version, typed, problem: { kind: "unchanged" } });
  const result = await call<VocabularyTermBody>("updateStudioVocabularyTerm", {
    method: "put",
    path: termPath(target.termId),
    body,
    token,
    ifMatch: target.version,
    mock,
  });
  if (result.ok) {
    if (pickTerm(result.data)?.id === target.termId) return { ended: false, saved: target.termId };
    // Not the answer to this change: kept in doubt, so the next press reads the term first.
    return stay({ ...plain, problem: { kind: "unreachable" }, unanswered: true });
  }
  if (result.kind === "unreachable") return stay({ ...plain, problem: { kind: "unreachable" }, unanswered: true });
  switch (result.error.code) {
    case "VERSION_CONFLICT": {
      // The term moved between the read and the change: perhaps by an attempt in doubt, so the doubt
      // stays until the term read again settles it.
      const again = await readTerm(target.termId, token, mock);
      if ("failed" in again) return failure(again.failed, doubt);
      if ("broken" in again) return stay({ ...kept, problem: { kind: "refused", reference: null } });
      const after = against(again.term, body, doubt);
      // Still at the form's version: the answers disagree, and nothing is claimed.
      return after ?? stay({ ...kept, problem: { kind: "refused", reference: result.error.request_id } });
    }
    case "STATE_CONFLICT":
      return stay({ view: "retired", ...uncertainIf(doubt) });
    default: {
      const field = await refusedField(result, body, target.termId, token, mock);
      if (field !== null) return stay({ ...plain, ...field, problem: { kind: "fields" } });
      // A throttle or a role's refusal comes before the change is looked at: an earlier change in doubt
      // stays so (src/command.ts settlesDoubt).
      return failure(result, doubt && !settlesDoubt(result.error.code));
    }
  }
}
