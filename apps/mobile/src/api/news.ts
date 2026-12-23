// What's new on the buyer's requests (B08 / Nouvelle offre; docs/plans/stage-2-app-request-news.md): the
// offers and the shops' messages they haven't had on their page, as `listMyIntents` says it for each
// request, and `markIntentSeen`, which names what was on a page and answers what's still new. Kept in
// memory only (T14), apart from the list the phone keeps. Shops are never told (T9): the server's rule.
import { commandHeaders } from "./commands.ts";
import { fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import { isSeenMarked, type IntentNewsBody, type SeenMarkBody, type SeenMarkedBody } from "./shapes.ts";

type Branch = { name: string; zone: string };

/** What a request's card says: how many offers are new, how many of them changed since the buyer had them,
 * how many messages are new, each with its branch when one sent them all. */
export type RequestNews = {
  offers: { count: number; revised: number; branch: Branch | null } | null;
  messages: { count: number; branch: Branch | null } | null;
};

/** The fields a card shows, and no other (T9). */
export function requestNews({ offers, messages }: IntentNewsBody = {}): RequestNews {
  const named = (branch: { name: string; zone: { name: string } } | undefined) =>
    branch ? { name: branch.name, zone: branch.zone.name } : null;
  return {
    offers: offers ? { count: offers.count, revised: offers.revised, branch: named(offers.branch) } : null,
    messages: messages ? { count: messages.count, branch: named(messages.branch) } : null,
  };
}

/** What's new by request id, with the server's time of the answer that said it. */
export type NewsKept = Readonly<Record<string, RequestNews & { at: string }>>;

/** `kept` with an answer's news. For each request the latest answer by the server's time stands (T1), so a
 * list asked before a mark and arriving after it brings nothing back. */
export function keepNews(
  kept: NewsKept = {},
  requests: readonly { id: string; news?: IntentNewsBody | undefined }[],
  at: string,
): NewsKept {
  const newer = requests.filter(({ id }) => !(Date.parse(kept[id]?.at ?? "") > Date.parse(at)));
  return { ...kept, ...Object.fromEntries(newer.map(({ id, news }) => [id, { ...requestNews(news), at }])) };
}

/** `POST /v1/intents/{id}/seen`: what was on the buyer's page. NOT_FOUND (not the caller's request, T7)
 * comes as `missing`. */
export const markSeen = (
  send: Send,
  key: string,
  intentId: string,
  body: SeenMarkBody,
): Promise<Fetched<SeenMarkedBody>> =>
  fetched(
    send,
    {
      method: "POST",
      path: "/v1/intents/{intent_id}/seen",
      params: { intent_id: intentId },
      body,
      headers: commandHeaders(key),
    },
    isSeenMarked,
  );
