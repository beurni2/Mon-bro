// Studio's decisions on a shop's verification, or on the own check of an address added since (FQ146),
// its owner's verified name, and a document's reading, on Studio's server (spec §18, §19; ux §19, §27;
// studio §7.2, §14.1, §15; T6, T7, T13, T14, T54). The server actions (./actions.ts) run them for the
// page's forms (./flow.tsx, ./document-read.tsx).
// - A decision, or the owner's name written down once the shop is let in, which is no decision
//   (recordVerifiedOwnerName), sends the body the contract takes (src/verification.ts stepBody) with `If-Match`
//   the verification's version as the page read it, under an Idempotency-Key kept while the body and
//   that version are the same (src/command.ts keyFor): a double press or a retry after a lost answer
//   gets the first receipt, never a second decision. If an attempt had gone through and the operator
//   then edits the words, or turns to another decision, the new key meets the version that moved.
// - An attempt that got no answer stays in doubt (`unanswered`, src/command.ts unansweredAfter) until
//   its own key answers; a conflict answered to another key says the decision recorded may be the
//   operator's own.
// - A verification that changed since the page read it (VERSION_CONFLICT: the shop sent it again,
//   another decision was recorded, or its owner's name was; STATE_CONFLICT: it no longer waits for
//   Studio, or, for the name, the shop isn't let in) is read again, with what was typed kept in its own
//   form: an approval's internal note never lands in a field the shop reads. Nothing is sent again.
// - NOT_FOUND says the dossier is gone, without reading it again (the page's own missing state would
//   take the message and the focus away). FORBIDDEN shows the refused state without signing out,
//   alone on the page once the operator's roles no longer read the dossier.
// - Reading a document asks the API for a short-lived URL with the operator's reason, which the API
//   audits (the contract's createDocumentReadUrl; spec §32; T13, T14). Each read signs a new URL, so
//   it takes no key. The URL goes back only to the page that asked, which shows it in one link: it's
//   never logged, never put in a cookie or Studio's own address, and never sent back here
//   (./actions.ts readDocumentLink is called with the document's id and the reason only). Opened, it
//   is in the new tab's history like any page, and stops working at its expiry.
// Each step says when the dossier must be read again (`reread`), and when the session ended (401),
// which only the caller can act on.
import { randomUUID } from "node:crypto";

import { formatDateTime } from "@monbro/domain/format";

import { call, type DocumentReadUrlBody } from "../../../../src/api.ts";
import {
  answerOf,
  cleanReason,
  clip,
  commandOf,
  digestOf,
  keyFor,
  otherKeysOf,
  type Press,
  pressOf,
  REASON_MAX,
  unansweredAfter,
  unansweredOf,
} from "../../../../src/command.ts";
import { allows, type StudioRole } from "../../../../src/roles.ts";
import {
  ACTIVITIES,
  blankDraft,
  isHttps,
  DECISIONS_OF,
  ITEMS_OF,
  stepBody,
  STEPS,
  type Draft,
  type Judged,
  type Missing,
  type Step,
} from "../../../../src/verification.ts";
import { viewerRoles } from "../../../../src/viewer.ts";
import type { DecisionProblem } from "../../decision-ending.tsx";
import { formFor, RECORD, type VerificationForm, type VerificationState } from "./verification-form.ts";

/** A step's result: the next state, or the session's end; and whether to read the dossier again. */
export type Outcome =
  { readonly ended: true } | { readonly ended: false; readonly state: VerificationState; readonly reread: boolean };

/** A reason as kept between steps: what was typed, up to a little more than the contract takes, so
 * a reason too long is refused as such rather than cut. */
const KEPT_MAX = REASON_MAX + 100;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null;

/** What a form of the page sends, as it names itself, or null. */
export function stepOf(value: unknown, of: Judged = "shop"): Step | null {
  const steps: readonly Step[] = of === "branch" ? DECISIONS_OF.branch : STEPS;
  return steps.find((step) => step === value) ?? null;
}

/** An id as the contract writes them ("ver_comptoir_issa"), or null. */
export function idOf(value: unknown): string | null {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/u.test(value) ? value : null;
}

/** The version the page read, as its form sends it, or null. */
export function versionOf(value: unknown): number | null {
  return typeof value === "string" && /^[1-9][0-9]{0,8}$/u.test(value) ? Number(value) : null;
}

/** What a form sent, as the draft it makes: a field another form takes is left empty, and activities and
 * items that aren't Studio's own choices are dropped. */
export function draftOf(
  step: Step,
  sent: {
    readonly activities: readonly unknown[];
    readonly items: readonly unknown[];
    readonly owner: unknown;
    readonly reason: unknown;
  },
  of: Judged = "shop",
): Draft {
  const permits = of === "shop" && (step === "approve" || step === "restrict");
  const text = (value: unknown) => (typeof value === "string" ? clip(value, KEPT_MAX) : "");
  return {
    decision: step,
    activities: permits ? ACTIVITIES.filter((activity) => sent.activities.includes(activity)) : [],
    items: step === "request_information" ? ITEMS_OF[of].filter((item) => sent.items.includes(item)) : [],
    owner: (permits && step === "approve") || step === "owner_name" ? text(sent.owner) : "",
    reason: text(sent.reason),
  };
}

/**
 * The step a form was sent from, as the browser sent it back (`useActionState` keeps it in the page),
 * checked before it's used: the verification, the form's key and the attempt in doubt; anything
 * malformed is dropped, and a state that names no verification is the record's. What was typed comes
 * from the form, never from here, and what went wrong last time isn't kept. The API still decides what
 * a decision may do (T6), and checks the version (T54).
 */
export function stateOf(value: unknown): VerificationState {
  if (!isRecord(value)) return RECORD;
  const of = value["of"] === "branch" ? "branch" : undefined;
  const view = stepOf(value["view"], of);
  const id = idOf(value["id"]);
  if (view === null || id === null) return RECORD;
  const command = commandOf(value["command"]);
  return {
    view,
    id,
    draft: blankDraft(view),
    ...(of === undefined ? {} : { of }),
    ...(command === null ? {} : { command }),
    ...otherKeysOf(value["others"], STEPS),
    ...unansweredOf(value["unanswered"]),
  };
}

/** The texts the API may refuse, by the contract's names, and the field each is typed in. */
const FIELDS: Readonly<Record<string, Missing>> = { reason: "reason", owner_name: "owner" };

const next = (state: VerificationState, reread = false): Outcome => ({ ended: false, state, reread });

/** The API refuses the operator: the dossier is read again too, since a role taken away takes the
 * documents with it. A role that no longer reads it at all closes it instead: the page read again
 * would take the message and the focus away. */
async function refusal(reference: string, unanswered: string | undefined, of: Judged): Promise<Outcome> {
  const roles = await viewerRoles();
  const reads = allows(roles, of === "branch" ? "getStudioBranchCheck" : "getStudioVerification");
  const doubt = unanswered === undefined ? {} : { unanswered };
  return next({ view: "refused", roles, reference, ...doubt, ...(reads ? {} : { closed: true }) }, reads);
}

/** Where each form goes. */
const sentTo = (view: Step, of: Judged) =>
  of === "branch"
    ? ({ operation: "decideBranchCheck", list: "branch-checks", at: "decisions" } as const)
    : view === "owner_name"
      ? ({ operation: "recordVerifiedOwnerName", list: "verifications", at: "owner-name" } as const)
      : ({ operation: "decideVerification", list: "verifications", at: "decisions" } as const);

/** Sends a form, a decision's or the owner's name's, at the version the page showed: the verification's, or
 * the address's check's. */
export async function decide(
  form: VerificationForm,
  version: number,
  token: string,
  mock: string | undefined,
  press: Press = pressOf(null),
): Promise<Outcome> {
  const { view, id, draft, of = "shop" } = form;
  const checked = stepBody(draft, of);
  if ("missing" in checked) return next({ ...form, missing: checked.missing });
  const { body } = checked;
  const command = await keyFor(form.command, await digestOf({ id, body, version }), press);
  const { operation, list, at } = sentTo(view, of);
  // The answer isn't read: the page reads the record again.
  const result = await call<unknown>(operation, {
    method: "post",
    path: `/v1/studio/${list}/${encodeURIComponent(id)}/${at}`,
    body,
    token,
    idempotencyKey: command.key,
    ifMatch: version,
    mock,
  });
  if (result.ok) return next({ view: "recorded", step: view }, true);
  const unanswered = unansweredAfter(form.unanswered, command.key, answerOf(result), press);
  const doubt = unanswered === undefined ? {} : { unanswered };
  const others = form.others === undefined ? {} : { others: form.others };
  const kept: VerificationForm = { ...formFor(RECORD, view, id, draft, of), ...others, ...doubt };
  if (result.kind === "unreachable") return next({ ...kept, command, problem: { kind: "unreachable" } });
  const { code, param, request_id: reference } = result.error;
  const refused: DecisionProblem = { kind: "refused", reference };
  switch (code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      // The role is checked before anything stored under the key is answered: nothing is said of an
      // earlier send under it.
      return refusal(reference, unanswered, of);
    case "NOT_FOUND":
      return next({ view: "gone", ...doubt });
    case "VERSION_CONFLICT":
    case "STATE_CONFLICT":
      return next({ ...kept, problem: { kind: "changed" } }, true);
    case "IDEMPOTENCY_MISMATCH":
      // Not expected (keyFor changes the key with the body or the version). The API keeps a key's
      // receipt only for a command it made, so a decision was made under this key: it stays in doubt,
      // the dossier is read again, and a new key is the way out.
      return next({ ...kept, command: { key: randomUUID(), sentFor: null }, problem: refused }, true);
    default: {
      // The API's own word on a text the page let through is said at its field.
      const missing = FIELDS[param ?? ""];
      return next({ ...kept, command, ...(missing === undefined ? {} : { missing: [missing] }), problem: refused });
    }
  }
}

/** A document's link, ready, or why there's none. */
export type ReadOutcome =
  | {
      readonly kind: "ready";
      /** The short-lived URL: shown in one link, nowhere else (T14). */
      readonly url: string;
      readonly expiresAt: string;
      readonly serverTime: string;
      /** When it stops working, in words ("2 décembre à 09:10"). */
      readonly until: string;
    }
  | { readonly kind: "missing" }
  | { readonly kind: "refused"; readonly roles: readonly StudioRole[] | null; readonly reference: string }
  | { readonly kind: "gone" }
  | { readonly kind: "unreachable" }
  | { readonly kind: "failed"; readonly reference: string }
  | { readonly kind: "ended" };

/** Asks for a document's short-lived link, with the reason typed. */
export async function readDocument(
  documentId: string,
  typed: string,
  token: string,
  mock: string | undefined,
): Promise<ReadOutcome> {
  const reason = cleanReason(clip(typed, KEPT_MAX));
  if (reason === null) return { kind: "missing" };
  const result = await call<DocumentReadUrlBody>("createDocumentReadUrl", {
    method: "post",
    path: `/v1/studio/documents/${encodeURIComponent(documentId)}/read-urls`,
    body: { reason },
    token,
    mock,
  });
  if (result.ok) {
    const { url, expires_at: expiresAt, server_time: serverTime } = result.data;
    // A link Studio wouldn't open is no link: the page says the service didn't answer properly.
    if (!isHttps(url)) return { kind: "unreachable" };
    return {
      kind: "ready",
      url,
      expiresAt,
      serverTime,
      until: formatDateTime(expiresAt, { now: serverTime }),
    };
  }
  if (result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") return { kind: "ended" };
    if (result.error.code === "FORBIDDEN") {
      return { kind: "refused", roles: await viewerRoles(), reference: result.error.request_id };
    }
    return result.error.code === "NOT_FOUND"
      ? { kind: "gone" }
      : { kind: "failed", reference: result.error.request_id };
  }
  return { kind: "unreachable" };
}
