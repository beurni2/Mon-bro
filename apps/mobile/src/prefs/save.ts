// One save of the buyer's profile, as B03 and Mes préférences send it (T54): `PATCH /v1/me` for the
// first name or the interests, `PUT /v1/me/zones` for the city and Mes zones together, each with
// `If-Match` and the version of the profile as last saved (the cached one, else the one the screen
// was given). The answer replaces the cached profile, so the next save sends its version. A save
// retried after its answer was lost meets VERSION_CONFLICT if the first one went through: the
// profile is read again, and if it already holds what was asked, the save counts as done; if it
// doesn't, the profile changed elsewhere, and the screen says so with the choices kept.
import type { QueryClient } from "@tanstack/react-query";

import type { Failure } from "../api/failures.ts";
import { keys } from "../api/keys.ts";
import { holds, keepMe, meQuery, replaceMyZones, updateMe, type MeChange, type ZonesChange } from "../api/profile.ts";
import { FailureError, type Fetched } from "../api/query.ts";
import type { Send } from "../api/session.ts";
import type { MeBody } from "../api/shapes.ts";
import type { Stopped } from "../screens/Preferences.tsx";

export type Saved =
  | { ok: true }
  /** The profile changed on another phone since it was read. */
  | { ok: false; why: "conflict" }
  /** The server ended the session: the phone signs out (src/api/client.ts), and the route leaves. */
  | { ok: false; why: "signedOut" }
  /** Refused on its merits, offline, or the service down: the screen decides how to say it. */
  | { ok: false; why: "failed"; failure: Failure };

export const failureOf = (error: unknown): Failure =>
  error instanceof FailureError ? error.failure : { kind: "unavailable" };

/** Whether a failed read or save is the contract's rule `code`. */
export const isRule = (error: unknown, code: string): boolean => {
  const failure = error ? failureOf(error) : null;
  return failure?.kind === "rule" && failure.code === code;
};

/** How a failed read or save is shown: offline, or the service not answering as it should. */
export const stoppedKind = (failure: Failure): Stopped["kind"] =>
  failure.kind === "offline" ? "offline" : "unavailable";

/** The profile as last saved: the cached one, else the one the screen was given. */
export const latestMe = (client: QueryClient, given: MeBody): MeBody =>
  client.getQueryData<Fetched<MeBody>>(keys.me())?.data ?? given;

export async function saveProfile(
  send: Send,
  client: QueryClient,
  given: MeBody,
  change: MeChange | ZonesChange,
): Promise<Saved> {
  try {
    const version = latestMe(client, given).version;
    const answer =
      "locality_id" in change ? await replaceMyZones(send, version, change) : await updateMe(send, version, change);
    keepMe(client, answer);
    return { ok: true };
  } catch (error) {
    const failure = failureOf(error);
    if (failure.kind === "versionConflict") {
      const fresh = await client
        .query({ queryKey: keys.me(), queryFn: meQuery(send), staleTime: 0, retry: false })
        .catch(() => null);
      return fresh && holds(fresh.data, change) ? { ok: true } : { ok: false, why: "conflict" };
    }
    if (failure.kind === "signedOut") return { ok: false, why: "signedOut" };
    return { ok: false, why: "failed", failure };
  }
}
