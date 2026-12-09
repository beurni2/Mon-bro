// The buyer's profile and the lists B03 chooses from (spec §2; ux §04): `GET /v1/me`, the cities,
// a city's open zones and the catalog's categories, and the two saves, `PATCH /v1/me` (the first
// name, the interests) and `PUT /v1/me/zones` (the city and Mes zones together). Both saves change
// a versioned record and take no idempotency key (the contract): each sends `If-Match` with the
// version read, and its answer is the profile as saved, which replaces the cached one so the next
// save sends its version (T54). Screens build these from `useApi()`, never the module's client.
import type { QueryClient } from "@tanstack/react-query";

import { commandHeaders } from "./commands.ts";
import { keys } from "./keys.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import {
  isCategoryList,
  isLocalityList,
  isMe,
  isZoneList,
  type CategoryListBody,
  type LocalityListBody,
  type MeBody,
  type ZoneListBody,
} from "./shapes.ts";

export const meQuery = (send: Send) => (): Promise<Fetched<MeBody>> =>
  fetched(send, { method: "GET", path: "/v1/me" }, isMe);

export const localitiesQuery = (send: Send) => (): Promise<Fetched<LocalityListBody>> =>
  fetched(send, { method: "GET", path: "/v1/localities" }, isLocalityList);

export const zonesQuery = (send: Send, localityId: string) => async (): Promise<Fetched<ZoneListBody>> => {
  const answer = await fetched(
    send,
    { method: "GET", path: "/v1/zones", query: { locality_id: localityId } },
    isZoneList,
  );
  // Another city's list is no answer to this question: refused like any answer of the wrong shape.
  if (answer.data.locality_id !== localityId) throw new FailureError({ kind: "unavailable" });
  return answer;
};

export const categoriesQuery = (send: Send) => (): Promise<Fetched<CategoryListBody>> =>
  fetched(send, { method: "GET", path: "/v1/categories" }, isCategoryList);

export type MeChange = { display_name?: string; interest_category_ids?: string[] };
export type ZonesChange = { locality_id: string; zone_ids: string[] };

export const updateMe = (send: Send, version: number, change: MeChange) =>
  fetched(send, { method: "PATCH", path: "/v1/me", body: change, headers: commandHeaders(null, version) }, isMe);

export const replaceMyZones = (send: Send, version: number, change: ZonesChange) =>
  fetched(send, { method: "PUT", path: "/v1/me/zones", body: change, headers: commandHeaders(null, version) }, isMe);

/** Puts a saved profile in the cache, in place of the one it replaces. */
export function keepMe(client: QueryClient, answer: Fetched<MeBody>): void {
  client.setQueryData<Fetched<MeBody>>(keys.me(), answer);
}

/** Whether a profile already holds what a save asked for: after a lost answer, the retry meets a
 * version conflict, and the fresh profile shows whether the first one went through. */
export function holds(me: MeBody, change: MeChange | ZonesChange): boolean {
  const same = (a: readonly string[], b: readonly string[]) =>
    a.length === b.length && [...a].sort().join("\n") === [...b].sort().join("\n");
  if ("locality_id" in change)
    return (
      me.locality?.id === change.locality_id &&
      same(
        me.zones.map((zone) => zone.id),
        change.zone_ids,
      )
    );
  if (change.display_name !== undefined && me.display_name !== change.display_name) return false;
  if (change.interest_category_ids !== undefined && !same(me.interest_category_ids, change.interest_category_ids))
    return false;
  return true;
}
