// Trouve-moi ça's requests (B07, B08; spec §4, §28; ai §7.2, §7.3; docs/plans/stage-2-app-requests.md,
// part 4c): the terms a draft would publish, how many branches they reach now (`previewIntent`,
// naming none, T65, T73), the publish under one key across its retries (`createIntent`, T54), and
// the buyer's own requests (`listMyIntents`, `getIntent`). Part 4f adds the edit (`updateIntent` with
// what the buyer changed, `editIntent`). Part 4e adds B08's commands: extend or
// reopen (`renewIntent`), close (`closeIntent`) and zones added (`updateIntent` with
// `extra_zone_ids` alone), each under its key (T54) and `If-Match` with the version read, so a
// command made on a request another phone changed meanwhile is refused, never applied to terms the
// buyer didn't see.
// The budget goes only in the publish's body and comes back only in the buyer's own detail (T8): it
// is never in a query's key, the list, or anything kept on the phone but the draft. The preview and
// the detail are kept in memory only (the detail also holds the photos' signed URLs, T14); the
// list, which holds neither, is kept on the phone for reading offline (T52), its fields whitelisted
// here (`ownIntent`; src/api/keys.ts `PERSISTED`).
import type { QueryClient } from "@tanstack/react-query";

import type { ComposeProduct, SchemaAttribute, Terms } from "../requests/terms.ts";
import { budgetOf, descriptionOf, quantityOf, requirementsOf } from "../requests/terms.ts";
import { commandHeaders } from "./commands.ts";
import { keys } from "./keys.ts";
import { keepNews, type NewsKept } from "./news.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import {
  isIntent,
  isIntentPage,
  isIntentPreview,
  isIntentRevision,
  type IntentBody,
  type IntentChangeBody,
  type IntentCreateBody,
  type IntentPreviewBody,
  type IntentPreviewRequestBody,
  type IntentRevisionBody,
  type IntentSummaryBody,
} from "./shapes.ts";

/** A zone by id and name, as Mes zones and a city's list give it. */
export type Zone = { id: string; name: string };

/** The draft's terms as `previewIntent` reads them: the product by entry and version (T64), or in the buyer's own words
 * (ADR-094); the category whose shops may answer when none has it, when the buyer chose to ask them; the
 * requirements ("Je ne sais pas" sends nothing, ai §5.2), the condition, the quantity and the zones
 * added to this request (T17). No budget: the count doesn't depend on it, and a key holds this. */
export function termsBody(
  product: ComposeProduct,
  schema: readonly SchemaAttribute[],
  terms: Terms,
  extraZones: readonly Zone[],
  categoryId?: string,
): IntentPreviewRequestBody {
  const wanted = product.kind === "wanted";
  return {
    ...(wanted ? { wanted: product.title } : { product: { entry_id: product.id, version: product.version } }),
    ...(categoryId ? { category_id: categoryId } : {}),
    requirements: wanted ? [] : requirementsOf(product, schema, terms),
    condition: terms.condition,
    quantity: quantityOf(terms.quantity) ?? 1,
    ...(extraZones.length > 0 ? { extra_zone_ids: extraZones.map((zone) => zone.id) } : {}),
  };
}

/** The request as « Envoyer ma demande » sends it: the terms, the private budget for the quantity
 * (T8), the description as shops will read it (the product's title when the buyer wrote none, FQ106), the warranty, the alternatives and the photo's
 * upload once the server has it. Built only from a draft that passed B06's checks. */
export function intentBody(
  product: ComposeProduct,
  schema: readonly SchemaAttribute[],
  terms: Terms,
  extraZones: readonly Zone[],
  {
    categoryId,
    guidanceId,
  }: {
    categoryId?: string | undefined;
    /** Stage 2A, slice 3: the buyer's Trouve-moi ça session the draft was guided in, which publishing
     * completes (ai §4.3); the body states every term, and nothing is read from the session (T67). */
    guidanceId?: string | undefined;
  } = {},
): IntentCreateBody {
  return {
    ...termsBody(product, schema, terms, extraZones, categoryId),
    max_total_xof: budgetOf(terms.budget) ?? 0,
    description: descriptionOf(product, terms),
    accepts_alternatives: terms.alternatives,
    warranty: terms.warranty,
    ...(terms.photoId ? { photo_upload_ids: [terms.photoId] } : {}),
    ...(guidanceId ? { guidance_id: guidanceId } : {}),
  };
}

/** `POST /v1/intent-previews`: the branches the predicate admits for these terms now. A read sent
 * as a `POST`, so the terms stay out of the URL (the contract). */
export const previewQuery = (send: Send, body: IntentPreviewRequestBody) => (): Promise<Fetched<IntentPreviewBody>> =>
  fetched(send, { method: "POST", path: "/v1/intent-previews", body }, isIntentPreview);

/** `POST /v1/intents` under the command's key: the same key for every retry of the same press. */
export const publishIntent = (send: Send, key: string, body: IntentCreateBody): Promise<Fetched<IntentBody>> =>
  fetched(send, { method: "POST", path: "/v1/intents", body, headers: commandHeaders(key) }, isIntent);

/** `POST /v1/intents/{id}/renewal`: seven more days from now (an active or expired request), or a
 * fulfilled one opened again for another unit, as a new revision. */
export const renewIntent = (send: Send, key: string, intentId: string, version: number): Promise<Fetched<IntentBody>> =>
  fetched(
    send,
    {
      method: "POST",
      path: "/v1/intents/{intent_id}/renewal",
      params: { intent_id: intentId },
      headers: commandHeaders(key, version),
    },
    isIntent,
  );

/** `POST /v1/intents/{id}/closure`: no new offer from now; nothing opens it again. */
export const closeIntent = (send: Send, key: string, intentId: string, version: number): Promise<Fetched<IntentBody>> =>
  fetched(
    send,
    {
      method: "POST",
      path: "/v1/intents/{intent_id}/closure",
      params: { intent_id: intentId },
      headers: commandHeaders(key, version),
    },
    isIntent,
  );

/** `PATCH /v1/intents/{id}` with the zones added alone (T17: Mes zones never change here): nothing
 * of the terms or the budget goes with them. The operation takes no idempotency key; `If-Match`
 * makes a second try of one that went through a VERSION_CONFLICT, never a second change. */
export const addIntentZones = (
  send: Send,
  intentId: string,
  version: number,
  zoneIds: readonly string[],
): Promise<Fetched<IntentRevisionBody>> =>
  fetched(
    send,
    {
      method: "PATCH",
      path: "/v1/intents/{intent_id}",
      params: { intent_id: intentId },
      body: { extra_zone_ids: [...zoneIds] } satisfies IntentChangeBody,
      headers: commandHeaders(null, version),
    },
    isIntentRevision,
  );

/** `PATCH /v1/intents/{id}` with what the buyer changed (part 4f, "Modifier ma recherche"): only the
 * fields changed, the budget among them only when it changed (T8). No idempotency key (the
 * operation takes none): `If-Match` with the version the edit opened on makes a second try of one
 * that went through a VERSION_CONFLICT, never a second change, and never replaces a change made on
 * another phone meanwhile (spec §4). */
export const editIntent = (
  send: Send,
  intentId: string,
  version: number,
  change: IntentChangeBody,
): Promise<Fetched<IntentRevisionBody>> =>
  fetched(
    send,
    {
      method: "PATCH",
      path: "/v1/intents/{intent_id}",
      params: { intent_id: intentId },
      body: change,
      headers: commandHeaders(null, version),
    },
    isIntentRevision,
  );

/** `GET /v1/intents/{id}`: the buyer's own request, or null for one that isn't there or isn't theirs
 * (T7: the server can't tell them apart either). Memory only. */
export const intentQuery = (send: Send, intentId: string) => async (): Promise<Fetched<IntentBody | null>> => {
  try {
    const answer = await fetched(
      send,
      { method: "GET", path: "/v1/intents/{intent_id}", params: { intent_id: intentId } },
      isIntent,
    );
    if (answer.data.id !== intentId) throw new FailureError({ kind: "unavailable" });
    return answer;
  } catch (error) {
    if (error instanceof FailureError && error.failure.kind === "missing") return { data: null, at: null };
    throw error;
  }
};

/** A request in the buyer's list as the phone keeps it: the summary's own fields, nothing else. */
export type OwnIntent = {
  id: string;
  state: IntentSummaryBody["state"];
  title: string;
  quantity: number;
  offersReceived: number;
  expiresAt: string;
  updatedAt: string;
};

/** The buyer's requests, with the server's time of the answer (T1: an expiry is read against it). */
export type MyIntents = { items: OwnIntent[]; serverTime: string };

/** The fields kept, by name: an answer's other fields, today's or a later contract's, never reach
 * the phone's storage (T9's whitelist, on this side). */
export const ownIntent = (summary: IntentSummaryBody): OwnIntent => ({
  id: summary.id,
  state: summary.state,
  title: summary.title,
  quantity: summary.quantity,
  offersReceived: summary.offers_received,
  expiresAt: summary.expires_at,
  updatedAt: summary.updated_at,
});

/** The most requests the list reads at once: the contract's largest page. */
export const MINE_AT_MOST = 100;

/** `GET /v1/me/intents`: the buyer's requests, active and reserved first. What's new on each is kept
 * beside the list, in memory only (src/api/news.ts). */
export const myIntentsQuery =
  (send: Send) =>
  async ({ client }: { client: QueryClient }): Promise<Fetched<MyIntents>> => {
    const answer = await fetched(
      send,
      { method: "GET", path: "/v1/me/intents", query: { limit: MINE_AT_MOST } },
      isIntentPage,
    );
    // Signed out meanwhile, the cache was emptied and this read is no longer its own: nothing put back.
    if (client.getQueryState(keys.myIntents())?.fetchStatus === "fetching")
      client.setQueryData<NewsKept>(keys.requestNews(), (kept) =>
        keepNews(kept, answer.data.items, answer.data.server_time),
      );
    return { data: { items: answer.data.items.map(ownIntent), serverTime: answer.data.server_time }, at: answer.at };
  };

/** A request's state as the buyer reads it now: an active one past its expiry by the server's time
 * reads as expired, whatever a job has done yet (T1, T26). */
export function stateNow(
  intent: { state: IntentSummaryBody["state"]; expiresAt: string },
  serverTime: string,
): IntentSummaryBody["state"] {
  if (intent.state === "active" && Date.parse(intent.expiresAt) <= Date.parse(serverTime)) return "expired";
  return intent.state;
}
