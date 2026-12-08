// S03's steps on Studio's server (spec §19; ux §19, §27; T13, T14, T54): open a decision's form, send
// the decision, and read a document through a short-lived link. The server actions (./actions.ts)
// run them for the dossier's forms (./flow.tsx, ./document.tsx).
// - Opening a form ("Demander une correction", "Préparer la décision", "Refuser le dossier") makes
//   the decision's Idempotency-Key (T54). A decision sends the body the contract takes
//   (src/verification.ts decisionBody), with the key kept while the body and the version read are
//   the same (src/command.ts keyFor), and `If-Match` with the version the page read: a double press
//   or a retry after a lost answer gets the first receipt, never a second decision. If an attempt
//   had gone through and the operator then edits the reason, the new key meets the version that
//   moved: VERSION_CONFLICT, still never a second decision.
// - A decision that got no answer may have been recorded: the page says so, and a retry with
//   nothing changed sends the same key (./flow.tsx ProblemPanel).
// - A dossier changed since it was read (VERSION_CONFLICT) or already decided (STATE_CONFLICT)
//   shows "Le dossier a changé" (handoff 2's F44) with the reason typed kept, and the dossier read
//   again behind it. FORBIDDEN shows the refused state (F47) without signing out.
// - Reading a document asks the API for a short-lived URL with the operator's reason, which the API
//   audits (the contract's createDocumentReadUrl; spec §32; T13, T14). Each read signs a new URL, so
//   it takes no key. The URL goes back only to the page that asked, which shows it in one link: it's
//   never logged, never put in a cookie, a URL or the history, and never sent back here (./actions.ts
//   readDocumentLink is called with the document's id and the reason only).
// Each step says when the dossier must be read again (`reread`), and when the session ended (401),
// which only the caller can act on.
import { randomUUID } from "node:crypto";

import { formatDateTime } from "@monbro/domain/format";

import { call, type ApiResult, type DocumentReadUrlBody, type VerificationBody } from "../../../../src/api.ts";
import { cleanReason, digestOf, keyFor, REASON_MAX, type CommandKey } from "../../../../src/command.ts";
import type { StudioRole } from "../../../../src/roles.ts";
import {
  ACTIVITIES,
  decisionBody,
  ITEMS,
  lastEvent,
  type Activity,
  type Decision,
  type Draft,
  type Missing,
  type VerificationItem,
} from "../../../../src/verification.ts";
import { viewerRoles } from "../../../../src/viewer.ts";

/** Why a step didn't go through, when the page stays where it was. */
export type Problem =
  | { readonly kind: "unreachable" }
  | { readonly kind: "refused"; readonly reference: string }
  | { readonly kind: "gone" };

/** The decision forms: asking for information (F53), approving or restricting (F54), rejecting (F42). */
export type FormView = "correction" | "decision" | "reject";

export type FormState = {
  readonly view: FormView;
  readonly command: CommandKey;
  readonly draft: Draft;
  /** What the decision still lacks, after a send without it. */
  readonly missing?: readonly Missing[];
  readonly problem?: Problem;
};

export type DossierState = {
  readonly view: "dossier";
  /** A reason typed before a conflict, kept for the next decision (F44). */
  readonly reason: string;
};

export type VerificationState =
  | DossierState
  | FormState
  | {
      readonly view: "recorded";
      /** The verification as the decision left it: the contract's answer. */
      readonly record: VerificationBody;
      /** When it was recorded, in words ("2 décembre à 09:05"). */
      readonly at: string;
    }
  | {
      readonly view: "conflict";
      readonly code: "VERSION_CONFLICT" | "STATE_CONFLICT";
      readonly reason: string;
    }
  | {
      readonly view: "refused";
      readonly roles: readonly StudioRole[] | null;
      /** The refusal's request id, for an administrator to look up. */
      readonly reference: string;
    };

/** A step's result: the next state, or the session's end; and whether to read the dossier again. */
export type Outcome =
  { readonly ended: true } | { readonly ended: false; readonly state: VerificationState; readonly reread: boolean };

export const DOSSIER: DossierState = { view: "dossier", reason: "" };

/** The decisions each form can send. */
const DECISIONS: Readonly<Record<FormView, readonly Decision[]>> = {
  correction: ["request_information"],
  decision: ["approve", "restrict"],
  reject: ["reject"],
};

/** A reason as kept between steps: what was typed, up to a little more than the contract takes, so
 * a reason too long is refused as such rather than cut. */
const KEPT_MAX = REASON_MAX + 100;

const isText = (value: unknown, max: number): value is string => typeof value === "string" && value.length <= max;
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null;

/** The first `length` UTF-16 units of `text`, never ending inside a surrogate pair. */
export function clip(text: string, length: number): string {
  const cut = text.slice(0, length);
  const last = cut.charCodeAt(cut.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}

/** "correction", "decision" or "reject", as the dossier's buttons send it, or null. */
export function formOf(value: unknown): FormView | null {
  return value === "correction" || value === "decision" || value === "reject" ? value : null;
}

/** An id as the contract writes them ("ver_comptoir_issa"), or null. */
export function idOf(value: unknown): string | null {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/u.test(value) ? value : null;
}

/** The version the page read, as its form sends it, or null. */
export function versionOf(value: unknown): number | null {
  return typeof value === "string" && /^[1-9][0-9]{0,8}$/u.test(value) ? Number(value) : null;
}

/** What a form sent, as a draft its form can make: a decision the form doesn't offer is the form's
 * first; activities and items outside the contract's are dropped. */
export function draftOf(
  view: FormView,
  sent: {
    readonly decision: unknown;
    readonly activities: readonly unknown[];
    readonly items: readonly unknown[];
    readonly reason: unknown;
  },
): Draft {
  const decisions = DECISIONS[view];
  const decision = decisions.find((d) => d === sent.decision) ?? decisions[0] ?? "reject";
  return {
    decision,
    activities: ACTIVITIES.filter((activity) => sent.activities.includes(activity)),
    items: ITEMS.filter((item) => sent.items.includes(item)),
    reason: typeof sent.reason === "string" ? clip(sent.reason, KEPT_MAX) : "",
  };
}

function draftIn(view: FormView, value: unknown): Draft | null {
  if (!isRecord(value) || !isText(value["reason"], KEPT_MAX)) return null;
  const activities = value["activities"];
  const items = value["items"];
  if (!Array.isArray(activities) || !Array.isArray(items)) return null;
  if (!DECISIONS[view].some((d) => d === value["decision"])) return null;
  if (!activities.every((a) => ACTIVITIES.some((known) => known === a))) return null;
  if (!items.every((i) => ITEMS.some((known) => known === i))) return null;
  return {
    decision: value["decision"] as Decision,
    activities: activities as Activity[],
    items: items as VerificationItem[],
    reason: value["reason"],
  };
}

/**
 * The step a form was sent from, as the browser sent it back (`useActionState` keeps it in the
 * page), checked before it's used: a decision's form with its key and draft, or the dossier with
 * the reason it keeps; anything else, or anything malformed, is the dossier. The API still decides
 * what a decision may do (T6), and checks the version (T54).
 */
export function stateOf(value: unknown): DossierState | FormState {
  if (!isRecord(value)) return DOSSIER;
  const view = formOf(value["view"]);
  if (view !== null) {
    const command = value["command"];
    const draft = draftIn(view, value["draft"]);
    if (!isRecord(command) || draft === null) return DOSSIER;
    const key = command["key"];
    const sentFor = command["sentFor"];
    if (!isText(key, 64) || !(sentFor === null || isText(sentFor, 64))) return DOSSIER;
    return { view, command: { key, sentFor }, draft };
  }
  if (value["view"] === "dossier" && isText(value["reason"], KEPT_MAX))
    return { view: "dossier", reason: value["reason"] };
  return DOSSIER;
}

/** Opens a decision's form, with a new key, and the reason the dossier kept from a conflict. */
export function openForm(from: VerificationState, view: FormView): VerificationState {
  const reason = from.view === "dossier" ? from.reason : "";
  return {
    view,
    command: { key: randomUUID(), sentFor: null },
    draft: { decision: DECISIONS[view][0] ?? "reject", activities: [], items: [], reason },
  };
}

function problemOf(result: Exclude<ApiResult<unknown>, { ok: true }>): Problem {
  return result.kind === "error" ? { kind: "refused", reference: result.error.request_id } : { kind: "unreachable" };
}

const next = (state: VerificationState, reread = false): Outcome => ({ ended: false, state, reread });

/** Sends a decision from its form. */
export async function decide(
  from: FormState,
  draft: Draft,
  verificationId: string,
  version: number,
  token: string,
  mock: string | undefined,
): Promise<Outcome> {
  const checked = decisionBody(draft);
  if ("missing" in checked) return next({ view: from.view, command: from.command, draft, missing: checked.missing });
  const { body } = checked;
  const command = keyFor(from.command, await digestOf({ body, version }), randomUUID);
  const result = await call<VerificationBody>("decideVerification", {
    method: "post",
    path: `/v1/studio/verifications/${encodeURIComponent(verificationId)}/decisions`,
    body,
    token,
    idempotencyKey: command.key,
    ifMatch: version,
    mock,
  });
  if (result.ok) {
    const decidedAt = lastEvent(result.data.history)?.at ?? result.answeredAt;
    const at = decidedAt === undefined ? "" : formatDateTime(decidedAt, { now: result.answeredAt ?? decidedAt });
    return next({ view: "recorded", record: result.data, at }, true);
  }
  const kept = { view: from.view, draft } as const;
  if (result.kind === "error") {
    const code: string = result.error.code;
    if (code === "UNAUTHENTICATED") return { ended: true };
    if (code === "FORBIDDEN") {
      return next({ view: "refused", roles: await viewerRoles(), reference: result.error.request_id });
    }
    if (code === "VERSION_CONFLICT" || code === "STATE_CONFLICT") {
      return next({ view: "conflict", code, reason: draft.reason }, true);
    }
    if (code === "NOT_FOUND") return next({ ...kept, command, problem: { kind: "gone" } }, true);
    // Not expected (keyFor changes the key with the body), but a new key is the way out.
    if (code === "IDEMPOTENCY_MISMATCH") {
      return next({ ...kept, command: { key: randomUUID(), sentFor: null }, problem: problemOf(result) });
    }
  }
  return next({ ...kept, command, problem: problemOf(result) });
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
      /** When the read was recorded, in words. */
      readonly at: string;
      /** The reason recorded, as sent. */
      readonly reason: string;
    }
  | { readonly kind: "missing" }
  | { readonly kind: "refused"; readonly roles: readonly StudioRole[] | null; readonly reference: string }
  | { readonly kind: "gone" }
  | { readonly kind: "problem"; readonly problem: Problem }
  | { readonly kind: "ended" };

/** True for an https URL: the only kind a link from the API may hold (the contract's pattern). */
function isHttps(url: string): boolean {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

/** Asks for a document's short-lived link, with the reason typed (D4: the consultation's reason). */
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
    if (!isHttps(url)) return { kind: "problem", problem: { kind: "unreachable" } };
    return {
      kind: "ready",
      url,
      expiresAt,
      serverTime,
      until: formatDateTime(expiresAt, { now: serverTime }),
      at: formatDateTime(serverTime, { now: serverTime }),
      reason,
    };
  }
  if (result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") return { kind: "ended" };
    if (result.error.code === "FORBIDDEN") {
      return { kind: "refused", roles: await viewerRoles(), reference: result.error.request_id };
    }
    if (result.error.code === "NOT_FOUND") return { kind: "gone" };
  }
  return { kind: "problem", problem: problemOf(result) };
}
