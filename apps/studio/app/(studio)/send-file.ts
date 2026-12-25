// A file sent from the browser (T15, T54): its facts, worked out here; the `PUT` at the ticket's URL, with exactly its
// headers, no credentials and no referrer, the only call Studio makes to Supabase; and the key of a command the page
// makes itself, so that a send whose answer never came back goes again under the same one.
import { unansweredAfter, unansweredOf, type CommandKey } from "../../src/command.ts";
import type { FileFacts, Ticket } from "../../src/upload.ts";

/** The file's facts as Studio's server is told them, with its SHA-256 in lowercase hexadecimal. */
export async function factsFor(file: File): Promise<FileFacts> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return { type: file.type, size: file.size, sha256 };
}

/** Puts the file at the ticket's URL with exactly its headers: whether storage took it, or null when no
 * answer came back. */
export async function putFile(ticket: Ticket, file: File): Promise<boolean | null> {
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
export const stateToSend = <S extends Sent>(state: S, last: string | null, now: string): S | Sent =>
  last === null || last === now ? state : { ...newCommand(), ...unansweredOf(state.unanswered) };

/** The state once Studio's own server didn't answer: its command may have been made. */
export const afterNoAnswer = <S extends Sent>(state: S): S =>
  state.command === undefined
    ? state
    : { ...state, ...unansweredOf(unansweredAfter(state.unanswered, state.command.key, false)) };
