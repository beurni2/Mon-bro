// Telling the server what was on the buyer's page (`markIntentSeen`; docs/plans/stage-2-app-request-news.md
// §2), so it stops being new in « Recherches »: the offers « Offres reçues » or an offer's page shows, at
// their versions, and the shop's newest message a conversation shows. Only a page in front, and once for
// each: what was told is kept in memory by request (`keys.seen`). The buyer didn't ask for it, so it is
// sent quietly: nothing shows, and one that fails is told again when the page is next read or shown, under
// a key of its own (a mark only moves forward, so a second one changes nothing, T54). Never offline.
import { useQueryClient } from "@tanstack/react-query";
import { useIsFocused } from "expo-router";
import { useEffect, useEffectEvent } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { newCommand } from "../api/commands.ts";
import { useInFront } from "../api/focus.ts";
import { keys } from "../api/keys.ts";
import { keepNews, markSeen, type NewsKept } from "../api/news.ts";
import { useOnline } from "../api/online.ts";

/** What a page of one request shows: offers at their versions, or a thread's newest message of the shop's. */
export type Shown = {
  offers?: readonly { id: string; version: number }[];
  message?: { threadId: string; id: string };
};

/** What the server was told: each offer's version, each thread's message. */
type Told = { offers: Readonly<Record<string, number>>; messages: Readonly<Record<string, string>> };
const NOTHING: Told = { offers: {}, messages: {} };

/** The most offers one command names (the contract's); any further ones go with the page's next read. */
const AT_MOST = 100;

/** `shown`: null while the page draws none of it; `readAt`: when what it shows was last read. */
export function useSeen(intentId: string, shown: Shown | null, readAt: number) {
  const send = useApi();
  const client = useQueryClient();
  const focused = useIsFocused();
  const inFront = useInFront();
  const online = useOnline();
  const tell = useEffectEvent(() => {
    const key = keys.seen(intentId);
    const told = client.getQueryData<Told>(key) ?? NOTHING;
    const offers = (shown?.offers ?? []).filter((one) => (told.offers[one.id] ?? 0) < one.version).slice(0, AT_MOST);
    const message = shown?.message && told.messages[shown.message.threadId] !== shown.message.id ? shown.message : null;
    if (offers.length === 0 && !message) return;
    client.setQueryData<Told>(key, {
      offers: { ...told.offers, ...Object.fromEntries(offers.map((one) => [one.id, one.version])) },
      messages: message ? { ...told.messages, [message.threadId]: message.id } : told.messages,
    });
    markSeen(send, newCommand().key, intentId, {
      ...(offers.length > 0 ? { offers: offers.map((one) => ({ offer_id: one.id, version: one.version })) } : {}),
      ...(message ? { message_id: message.id } : {}),
    }).then(
      ({ data }) => {
        // Signed out meanwhile, the cache was emptied: nothing of that account's is put back.
        if (!client.getQueryData(key)) return;
        client.setQueryData<NewsKept>(keys.requestNews(), (kept) =>
          keepNews(kept, [{ id: intentId, news: data.news }], data.server_time),
        );
      },
      () => {
        // Not told after all: these alone go again.
        client.setQueryData<Told>(
          key,
          (now) =>
            now && {
              offers: Object.fromEntries(
                Object.entries(now.offers).filter(
                  ([id, version]) => !offers.some((one) => one.id === id && one.version === version),
                ),
              ),
              messages: Object.fromEntries(Object.entries(now.messages).filter(([, id]) => id !== message?.id)),
            },
        );
      },
    );
  });
  const drawn = shown !== null;
  useEffect(() => {
    if (focused && inFront && online && drawn) tell();
  }, [intentId, readAt, focused, inFront, online, drawn]);
}
