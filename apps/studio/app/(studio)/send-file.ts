// A file sent from the browser (T15, T54): its facts, worked out here; the `PUT` at the ticket's URL, with exactly its
// headers, no credentials and no referrer, the only call Studio makes to Supabase; the key of a command the page
// makes itself, so that a send whose answer never came back goes again under the same one; and the wait for the
// worker's check. A proof (assistance/dossiers/[id]/preuve/attach.tsx) and a product's photo
// (catalogue/produits/[id]/photo/flow.tsx) are both sent this way.
import { unstable_isUnrecognizedActionError } from "next/navigation";

import { unansweredAfter, unansweredOf, type CommandKey } from "../../src/command.ts";
import type { StudioRole } from "../../src/roles.ts";
import type { FileFacts, Ticket } from "../../src/upload.ts";
import type { TicketOutcome, UploadState } from "./upload-steps.ts";

/** The file's facts as Studio's server is told them, with its SHA-256 in lowercase hexadecimal. */
async function factsFor(file: File): Promise<FileFacts> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return { type: file.type, size: file.size, sha256 };
}

/** Puts the file at the ticket's URL with exactly its headers: whether storage took it, or null when no
 * answer came back. */
async function putFile(ticket: Ticket, file: File): Promise<boolean | null> {
  try {
    const response = await fetch(ticket.url, {
      method: "PUT",
      headers: Object.fromEntries(ticket.headers.map((header) => [header.name, header.value])),
      body: file,
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
    });
    return response.ok;
  } catch {
    return null;
  }
}

interface Sent {
  readonly command?: CommandKey;
  readonly unanswered?: string;
}

/** A command before its first send, its key made by the page. */
export const newCommand = () => ({ command: { key: crypto.randomUUID(), sentFor: null } }) as const;

/** The state to send `now` from: a new key once it isn't what was `last` sent, since a send whose answer never came
 * back leaves its key unmarked (Studio's server marks it only in its answer, keyFor). What's in doubt stays so. */
const stateToSend = <S extends Sent>(state: S, last: string | null, now: string): S | Sent =>
  last === null || last === now ? state : { ...newCommand(), ...unansweredOf(state.unanswered) };

/** The state once Studio's own server didn't answer: its command may have been made. */
export const afterNoAnswer = <S extends Sent>(state: S): S =>
  state.command === undefined
    ? state
    : { ...state, ...unansweredOf(unansweredAfter(state.unanswered, state.command.key, false)) };

/** A step's answer from Studio's server: `lost` with none, `updated` when it no longer knows the page's steps, since
 * Studio was deployed again: nothing was asked then. */
export async function asked<T>(step: () => Promise<T>): Promise<T | "lost" | "updated"> {
  try {
    return await step();
  } catch (error) {
    return unstable_isUnrecognizedActionError(error) ? "updated" : "lost";
  }
}

/** The file the last press sent: its facts, its upload's command, and its id once it arrived. */
export interface SentFile {
  readonly state: UploadState;
  readonly facts: string | null;
  readonly arrived: string | null;
}

/** Before a file is sent, or to send one anew: another upload. */
export const unsentFile = (): SentFile => ({ state: newCommand(), facts: null, arrived: null });

/** Where the session's end leads. */
interface SignIn {
  readonly kind: "ended";
  readonly to: string;
}

/** How sending a file ended. */
export type SendEnd =
  | { readonly kind: "arrived"; readonly id: string }
  /** What's wrong with the file itself. */
  | { readonly kind: "file"; readonly problem: "unreadable" | "type" | "size" | "empty" }
  /** It hasn't arrived; `lost`, the API no longer has it, and the next press sends it anew. */
  | {
      readonly kind: "stop";
      readonly why: "updated" | "noAnswer" | "notSent" | "lost" | "unconfigured" | "mismatch";
    }
  | { readonly kind: "refused"; readonly reference: string }
  | { readonly kind: "forbidden"; readonly roles: readonly StudioRole[] | null; readonly reference: string }
  | SignIn
  /** The page was left meanwhile: nothing more is asked or said. */
  | { readonly kind: "left" };

/** Sends the file, unless it has arrived already: where to put it, asked of Studio's server (`ticketStep`), then the
 * `PUT`. `sent` keeps its command, so a press after a stop takes up where it stopped. */
export async function sendFile(
  sent: { current: SentFile },
  chosen: File,
  ticketStep: (state: UploadState, facts: FileFacts) => Promise<Exclude<TicketOutcome, { kind: "ended" }> | SignIn>,
  left: () => boolean,
): Promise<SendEnd> {
  // Read at each press: a file moved or changed on the computer since it was chosen can't be.
  const facts = await factsFor(chosen).catch(() => null);
  if (facts === null) return { kind: "file", problem: "unreadable" };
  const now = JSON.stringify(facts);
  if (sent.current.facts === now && sent.current.arrived !== null) return { kind: "arrived", id: sent.current.arrived };
  sent.current = { state: stateToSend(sent.current.state, sent.current.facts, now), facts: now, arrived: null };
  const outcome = await asked(() => ticketStep(sent.current.state, facts));
  if (outcome === "updated") return { kind: "stop", why: "updated" };
  if (left()) return { kind: "left" };
  if (outcome === "lost") {
    sent.current = { ...sent.current, state: afterNoAnswer(sent.current.state) };
    return { kind: "stop", why: "noAnswer" };
  }
  if (outcome.kind === "ended") return outcome;
  sent.current = { ...sent.current, state: outcome.state };
  const arrived = (id: string): SendEnd => {
    sent.current = { ...sent.current, arrived: id };
    return { kind: "arrived", id };
  };
  switch (outcome.kind) {
    case "ticket": {
      const took = await putFile(outcome.ticket, chosen);
      return took === true ? arrived(outcome.ticket.id) : { kind: "stop", why: took === null ? "noAnswer" : "notSent" };
    }
    case "arrived":
      if (outcome.made !== null) return arrived(outcome.made);
      sent.current = unsentFile();
      return { kind: "stop", why: "lost" };
    case "file":
      return { kind: "file", problem: outcome.problem };
    case "unknown":
      return { kind: "stop", why: "noAnswer" };
    case "unconfigured":
    case "mismatch":
      return { kind: "stop", why: outcome.kind };
    case "refused":
      return { kind: "refused", reference: outcome.reference };
    case "forbidden":
      return { kind: "forbidden", roles: outcome.roles, reference: outcome.reference };
  }
}

const EVERY_MS = 2_000;
const FOR_MS = 30_000;

/** Asks a step again every two seconds, for half a minute, while its answer says to (`again`): its last answer, or
 * null once the page is left. */
export async function askedUntil<T>(
  step: () => Promise<T>,
  again: (outcome: T | "lost" | "updated") => boolean,
  left: () => boolean,
): Promise<T | "lost" | "updated" | null> {
  const start = performance.now();
  for (;;) {
    const outcome = await asked(step);
    if (left()) return null;
    if (!again(outcome) || performance.now() - start >= FOR_MS) return outcome;
    await new Promise((resolve) => setTimeout(resolve, EVERY_MS));
    if (left()) return null;
  }
}
