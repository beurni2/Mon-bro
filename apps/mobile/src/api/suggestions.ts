// A buyer's suggestion of a product the catalog lacks (B06, B08; cat §6.3; FQ55;
// docs/plans/stage-2-app-requests.md, part 4d): sent to Mon Bro's catalog team under one key across
// its retries (`suggestCatalogProduct`, T54), the buyer's list (`listMyCatalogSuggestions`), one
// suggestion (`getMyCatalogSuggestion`) and the answer to Studio's question
// (`answerCatalogSuggestion`, under its key and `If-Match` with the version read). No shop ever reads
// a suggestion, and nothing is published for the buyer: once resolved, the buyer checks the catalog's
// entry and publishes their own request (T64). The list is kept on the phone for reading offline
// (T52), by the fields its cards show alone (`ownSuggestion`); one suggestion, with Studio's messages
// and the buyer's details, stays in memory.
import { commandHeaders } from "./commands.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import {
  isCatalogSuggestion,
  isCatalogSuggestionPage,
  type SuggestionAnswerBody,
  type SuggestionBody,
  type SuggestionCreateBody,
} from "./shapes.ts";

/** The contract's lengths (`CatalogSuggestionCreate`, `CatalogSuggestionAnswer`). */
export const MOST_NAME = 80;
export const MOST_BRAND = 60;
export const MOST_DETAILS = 500;
export const MOST_MESSAGE = 500;

export type SuggestionStatus = SuggestionBody["status"];

/** `POST /v1/catalog/suggestions` under the suggestion's key: the same key for every retry. */
export const suggestProduct = (send: Send, key: string, body: SuggestionCreateBody): Promise<Fetched<SuggestionBody>> =>
  fetched(
    send,
    { method: "POST", path: "/v1/catalog/suggestions", body, headers: commandHeaders(key) },
    isCatalogSuggestion,
  );

/** `POST /v1/catalog/suggestions/{id}/answers`, with the version read: a suggestion another phone
 * answered meanwhile answers VERSION_CONFLICT, never a second answer. */
export const answerSuggestion = (
  send: Send,
  key: string,
  suggestionId: string,
  version: number,
  body: SuggestionAnswerBody,
): Promise<Fetched<SuggestionBody>> =>
  fetched(
    send,
    {
      method: "POST",
      path: "/v1/catalog/suggestions/{suggestion_id}/answers",
      params: { suggestion_id: suggestionId },
      body,
      headers: commandHeaders(key, version),
    },
    isCatalogSuggestion,
  );

/** `GET /v1/catalog/suggestions/{id}`: the buyer's own suggestion, or null for one that isn't there
 * or isn't theirs (T7: the server can't tell them apart either). Memory only. */
export const suggestionQuery =
  (send: Send, suggestionId: string) => async (): Promise<Fetched<SuggestionBody | null>> => {
    try {
      const answer = await fetched(
        send,
        { method: "GET", path: "/v1/catalog/suggestions/{suggestion_id}", params: { suggestion_id: suggestionId } },
        isCatalogSuggestion,
      );
      if (answer.data.id !== suggestionId) throw new FailureError({ kind: "unavailable" });
      return answer;
    } catch (error) {
      if (error instanceof FailureError && error.failure.kind === "missing") return { data: null, at: null };
      throw error;
    }
  };

/** A suggestion in the buyer's list as the phone keeps it: what its card shows, nothing else. */
export type OwnSuggestion = {
  id: string;
  status: SuggestionStatus;
  name: string;
  brand?: string | undefined;
  createdAt: string;
  decidedAt?: string | undefined;
  /** Suggested from Le Prix du Jour, not from Trouve-moi ça (T66). */
  prices?: true | undefined;
  /** Suggested while starting a Plan d'achat (B32; T66). */
  plans?: true | undefined;
};

/** The feature it was suggested from, when it isn't Trouve-moi ça: each speaks of its own (T66). */
export type SuggestedFrom = "prices" | "plans";
export const suggestedFrom = ({ feature }: Pick<SuggestionBody, "feature">): SuggestedFrom | undefined =>
  feature === "daily_prices" ? "prices" : feature === "buying_plans" ? "plans" : undefined;

/** The product as it reads now: the latest correction, else as sent. */
export const describedOf = (suggestion: SuggestionBody) => suggestion.current ?? suggestion.suggested;

/** The fields kept, by name: an answer's other fields, today's or a later contract's, never reach
 * the phone's storage (T9's whitelist, on this side). */
export const ownSuggestion = (suggestion: SuggestionBody): OwnSuggestion => {
  const described = describedOf(suggestion);
  const from = suggestedFrom(suggestion);
  return {
    id: suggestion.id,
    status: suggestion.status,
    name: described.product_name,
    ...(described.brand ? { brand: described.brand } : {}),
    createdAt: suggestion.created_at,
    ...(suggestion.decided_at ? { decidedAt: suggestion.decided_at } : {}),
    ...(from === "prices" ? { prices: true } : from === "plans" ? { plans: true } : {}),
  };
};

/** The most suggestions the list reads at once: the contract's largest page. */
export const SUGGESTIONS_AT_MOST = 100;

/** `GET /v1/me/catalog-suggestions`: the buyer's suggestions, newest first. */
export const mySuggestionsQuery = (send: Send) => async (): Promise<Fetched<OwnSuggestion[]>> => {
  const answer = await fetched(
    send,
    { method: "GET", path: "/v1/me/catalog-suggestions", query: { limit: SUGGESTIONS_AT_MOST } },
    isCatalogSuggestionPage,
  );
  return { data: answer.data.items.map(ownSuggestion), at: answer.at };
};
