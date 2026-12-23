// B08 / Nouvelle offre: what's new on each request in « Recherches », and when it stops being new
// (docs/plans/stage-2-app-request-news.md), over Expo Router's testing library and the fake API in
// tests/fake-api.ts:
// - a card says its new offers and messages apart from « 2 offres », with the branch when one sent them
//   all; a screen reader hears them with the card; nothing said twice;
// - what was on « Offres reçues », an offer's page or a conversation is named to the server once
//   (`markIntentSeen`), at the version shown, and the row goes with its answer;
// - only a page in front marks; a mark lost or refused shows nothing and goes again at the next read;
//   none is sent offline;
// - a list asked before the mark and answered after it brings nothing back;
// - none of it is shown offline, nor kept on the phone (T14).
import { focusManager, onlineManager, QueryClientProvider } from "@tanstack/react-query";
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { useState } from "react";
import { Pressable } from "react-native";

import { emptyCache } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tb } from "../src/copy/index.ts";
import { useSeen } from "../src/requests/seen.ts";
import { THREAD_REFRESH_MS } from "../src/requests/ThreadFlow.tsx";
import {
  app,
  AWA_GOUNGHIN,
  ben,
  held,
  installFakeApi,
  json,
  published,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  theirOffer,
  thread,
  THREAD_SENTINELS,
  WEND_PISSY,
  world,
} from "./fake-api.ts";
import { persisted } from "./persisted.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

// Each command its own key, as on a phone.
let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

beforeEach(installFakeApi);
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
}

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

async function open(url: string) {
  await renderRouter(app, { initialUrl: url });
  await settle();
}

async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}

const go = async (move: () => void) => {
  await act(move);
  await settle();
};

const text = (testID: string) => String(screen.getByTestId(testID).props.children);
const seen = (intentId: string) => sent("POST", `/v1/intents/${intentId}/seen`);
const lists = () => sent("GET", "/v1/me/intents").length;

/** Later by the server's time: every answer from now says so. */
const later = (seconds: number) => {
  world.intentTime = new Date(Date.parse(world.intentTime) + seconds * 1000).toISOString();
};

/** Ben's request with Wend's offer, seen before, and Awa's, new, which also wrote to him. */
function asked() {
  signIn();
  const intent = published({ offers_received: 2 });
  const known = theirOffer(intent);
  const fresh = theirOffer(intent, { branch: AWA_GOUNGHIN });
  world.seen.offers[known.id] = known.version;
  const talk = thread(intent.id, WEND_PISSY, [
    { author: "buyer", body: "La garantie figure-t-elle sur le reçu ?" },
    { author: "branch", body: "Oui, sur votre reçu." },
  ]);
  return { intent, known, fresh, talk };
}

test("a card says a new offer and a new message apart from « 2 offres », each with its branch", async () => {
  const { intent } = asked();
  const quiet = published();
  await open("/recherches");
  expect(text(`mine-${intent.id}-offers`)).toBe(tb("mine.offers", { count: "2" }));
  expect(text(`mine-${intent.id}-news-tag`)).toBe("1 nouvelle offre");
  expect(text(`mine-${intent.id}-news-tag-branch`)).toBe("Maison Awa · Gounghin");
  expect(text(`mine-${intent.id}-news-message`)).toBe("1 nouveau message");
  expect(text(`mine-${intent.id}-news-message-branch`)).toBe("Wend Électronique · Pissy");
  // The card stays one touch, and says it all to a screen reader.
  const label = String(screen.getByTestId(`mine-${intent.id}`).props.accessibilityLabel);
  expect(label).toContain(
    "2 offres. 1 nouvelle offre, Maison Awa, Gounghin. 1 nouveau message, Wend Électronique, Pissy.",
  );
  expect(screen.queryByTestId(`mine-${quiet.id}-news-tag`)).toBeNull();
  expect(screen.queryByTestId(`mine-${quiet.id}-news-message`)).toBeNull();
  // The list marks nothing: it says how many, not which.
  expect(seen(intent.id)).toHaveLength(0);
  // A branch's planted phone is nowhere: only its name and zone are kept (T9).
  const kept = JSON.stringify(queryClient.getQueryData(keys.requestNews()));
  expect(kept).toContain("Maison Awa");
  expect(kept).not.toContain(THREAD_SENTINELS.phone);
  // Nor is any of it on the phone (T14).
  expect(persisted()).toContain(intent.product.title);
  expect(persisted()).not.toContain("Maison Awa");
  expect(persisted()).not.toContain("Wend");
});

test("with every offer new, the card says it once", async () => {
  signIn();
  const intent = published({ offers_received: 2 });
  theirOffer(intent);
  theirOffer(intent, { branch: AWA_GOUNGHIN });
  await open("/recherches");
  expect(text(`mine-${intent.id}-news-tag`)).toBe("2 nouvelles offres");
  expect(screen.queryByTestId(`mine-${intent.id}-news-tag-branch`)).toBeNull();
  expect(screen.queryByTestId(`mine-${intent.id}-offers`)).toBeNull();
  expect(String(screen.getByTestId(`mine-${intent.id}`).props.accessibilityLabel)).not.toContain("2 offres.");
});

test("« Offres reçues » names what it shows once, and the offer's row goes; the message's stays", async () => {
  const { intent, known, fresh } = asked();
  await open("/recherches");
  await press(`mine-${intent.id}`);
  // The request's page says how many offers there are, not which: nothing marked.
  expect(seen(intent.id)).toHaveLength(0);
  await press("request-compare");
  expect(seen(intent.id).map((call) => call.body)).toEqual([
    {
      offers: [
        { offer_id: known.id, version: 1 },
        { offer_id: fresh.id, version: 1 },
      ],
    },
  ]);
  expect(seen(intent.id)[0]?.key).toMatch(/^[0-9a-f-]{36}$/u);
  const before = lists();
  await go(() => {
    router.dismissTo("/recherches");
  });
  expect(screen.queryByTestId(`mine-${intent.id}-news-tag`)).toBeNull();
  expect(text(`mine-${intent.id}-news-message`)).toBe("1 nouveau message");
  // From the mark's own answer: the list isn't read again for it.
  expect(lists()).toBe(before);

  // The same page again says nothing more.
  await press(`mine-${intent.id}`);
  await press("request-compare");
  expect(seen(intent.id)).toHaveLength(1);
});

test("an offer's page names its version; changed by its shop since, the card says so and the page names it anew", async () => {
  signIn();
  const intent = published({ offers_received: 1 });
  const offer = theirOffer(intent);
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  expect(seen(intent.id).map((call) => call.body)).toEqual([{ offers: [{ offer_id: offer.id, version: 1 }] }]);

  Object.assign(offer, {
    version: 2,
    revised_at: "2026-12-09T08:01:00.000Z",
    total_xof: 120_000,
    unit_price_xof: 120_000,
  });
  later(120);
  await settle(31_000);
  await go(() => {
    router.dismissTo("/recherches");
  });
  expect(text(`mine-${intent.id}-news-tag`)).toBe("1 offre modifiée");
  expect(text(`mine-${intent.id}-news-tag-branch`)).toBe("Wend Électronique · Pissy");
  await go(() => {
    router.push(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  });
  expect(seen(intent.id).at(-1)?.body).toEqual({ offers: [{ offer_id: offer.id, version: 2 }] });
  expect(seen(intent.id)).toHaveLength(2);
});

test("an offer's page read again at a new version while it's open names that one", async () => {
  signIn();
  const intent = published({ offers_received: 1 });
  const offer = theirOffer(intent);
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  Object.assign(offer, {
    version: 2,
    revised_at: "2026-12-09T08:01:00.000Z",
    total_xof: 120_000,
    unit_price_xof: 120_000,
  });
  later(60);
  await act(async () => {
    await queryClient.refetchQueries({ queryKey: keys.theirOffer(offer.id) });
  });
  await settle();
  expect(seen(intent.id).map((call) => call.body)).toEqual([
    { offers: [{ offer_id: offer.id, version: 1 }] },
    { offers: [{ offer_id: offer.id, version: 2 }] },
  ]);
});

// Each page draws what it holds once the request is read too: until then, or if it can't be, the buyer
// has had none of it.
test.each([
  ["« Offres reçues »", (intentId: string) => `/recherches/${intentId}/offres`],
  ["an offer's page", (intentId: string, offerId: string) => `/recherches/${intentId}/offre?offre=${offerId}`],
  [
    "a conversation",
    (intentId: string, _offerId: string, threadId: string) => `/recherches/${intentId}/conversation?fil=${threadId}`,
  ],
])("%s names nothing it doesn't draw: the request being read, then not read", async (_page, url) => {
  const { intent, fresh, talk } = asked();
  const read = `GET /v1/intents/${intent.id}`;
  const out = held();
  const lost = () => new TypeError("Network request failed");
  reply(read, out.reply);
  await open(url(intent.id, fresh.id, talk.id));
  await settle(2_000);
  expect(seen(intent.id)).toHaveLength(0);
  await screen.unmount();
  await out.release();
  queryClient.clear();
  reply(read, lost(), lost(), lost());
  await open(url(intent.id, fresh.id, talk.id));
  await settle(10_000);
  expect(sent("GET", `/v1/intents/${intent.id}`).length).toBeGreaterThan(3);
  expect(seen(intent.id)).toHaveLength(0);
  // Read at last, and drawn: named.
  await act(async () => {
    await queryClient.refetchQueries({ queryKey: keys.intent(intent.id) });
  });
  await settle();
  expect(seen(intent.id)).toHaveLength(1);
});

test("an offer that isn't there, or another request's, is never named (T7, T8)", async () => {
  signIn();
  const intent = published({ offers_received: 1, max_total_xof: 150_000 });
  const above = theirOffer(intent, { total_xof: 160_000, unit_price_xof: 160_000 });
  await open(`/recherches/${intent.id}/offre?offre=${above.id}`);
  expect(seen(intent.id)).toHaveLength(0);
  const other = published({ offers_received: 1 });
  const theirs = theirOffer(other);
  await go(() => {
    router.push(`/recherches/${intent.id}/offre?offre=${theirs.id}`);
  });
  expect(seen(intent.id)).toHaveLength(0);
  expect(seen(other.id)).toHaveLength(0);
});

test("a conversation names the shop's newest message shown, not the buyer's own nor one Studio hid, then its next reply", async () => {
  const { intent, talk } = asked();
  const answered = talk.messages[1];
  talk.messages.push(
    { id: "msg_hidden", author: "branch", body: "", hidden: true, sent_at: "2026-12-08T11:00:00.000Z" },
    { id: "msg_mine", author: "buyer", body: "Merci.", hidden: false, sent_at: "2026-12-08T11:05:00.000Z" },
  );
  await open("/recherches");
  await press(`mine-${intent.id}`);
  await go(() => {
    router.push(`/recherches/${intent.id}/conversation?fil=${talk.id}`);
  });
  expect(seen(intent.id).map((call) => call.body)).toEqual([{ message_id: answered?.id }]);

  // A reply that comes while it's open.
  talk.messages.push({
    id: "msg_reply",
    author: "branch",
    body: "Avec plaisir.",
    hidden: false,
    sent_at: "2026-12-09T08:00:10.000Z",
  });
  later(30);
  await settle(THREAD_REFRESH_MS + 400);
  expect(seen(intent.id).map((call) => call.body)).toEqual([{ message_id: answered?.id }, { message_id: "msg_reply" }]);
  await settle(THREAD_REFRESH_MS + 400);
  expect(seen(intent.id)).toHaveLength(2);
  await go(() => {
    router.dismissTo("/recherches");
  });
  expect(screen.queryByTestId(`mine-${intent.id}-news-message`)).toBeNull();
  expect(text(`mine-${intent.id}-news-tag`)).toBe("1 nouvelle offre");
});

test("a mark lost or refused shows nothing, and goes again at the next read under a key of its own", async () => {
  const { intent } = asked();
  const path = `POST /v1/intents/${intent.id}/seen`;
  reply(path, new TypeError("Network request failed"), refusal(429, "RATE_LIMITED", { retry_after_seconds: 60 }));
  await open(`/recherches/${intent.id}/offres`);
  expect(seen(intent.id)).toHaveLength(1);
  expect(screen.queryByText(tb("manage.lostTitle"))).toBeNull();
  expect(screen.queryByTestId("compare-stale")).toBeNull();
  // Not again by itself.
  await settle(60_000);
  expect(seen(intent.id)).toHaveLength(1);
  const again = async () => {
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: keys.matchesOf(intent.id) });
    });
    await settle();
  };
  await again();
  expect(seen(intent.id)).toHaveLength(2);
  await again();
  expect(seen(intent.id)).toHaveLength(3);
  const bodies = seen(intent.id).map((call) => JSON.stringify(call.body));
  expect(new Set(bodies).size).toBe(1);
  expect(new Set(seen(intent.id).map((call) => call.key)).size).toBe(3);
  // Kept now: nothing more to say.
  await again();
  expect(seen(intent.id)).toHaveLength(3);
});

test("after a mark that failed, only what it named goes again", async () => {
  const { intent } = asked();
  await open(`/recherches/${intent.id}/offres`);
  expect(seen(intent.id)).toHaveLength(1);
  const last = theirOffer(intent, { branch: AWA_GOUNGHIN });
  reply(`POST /v1/intents/${intent.id}/seen`, new TypeError("Network request failed"));
  for (const count of [2, 3]) {
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: keys.matchesOf(intent.id) });
    });
    await settle();
    expect(seen(intent.id)).toHaveLength(count);
    expect(seen(intent.id).at(-1)?.body).toEqual({ offers: [{ offer_id: last.id, version: 1 }] });
  }
});

test("past 100 offers, the contract's most in one command, the rest go at the page's next read", async () => {
  signIn();
  const intent = published({ offers_received: 101 });
  const offers = Array.from({ length: 101 }, (_, n) => ({ id: `off_${String(n)}`, version: 1 }));
  function Page() {
    const [readAt, setReadAt] = useState(1);
    useSeen(intent.id, { offers }, readAt);
    return (
      <Pressable
        testID="read-again"
        onPress={() => {
          setReadAt(2);
        }}
      />
    );
  }
  await renderRouter({
    index: () => (
      <QueryClientProvider client={queryClient}>
        <Page />
      </QueryClientProvider>
    ),
  });
  await settle();
  await press("read-again");
  expect(seen(intent.id).map((call) => (call.body as { offers: unknown[] }).offers.length)).toEqual([100, 1]);
});

test("an offer that came since the list, said by a mark's answer: never beside « Aucune offre »", async () => {
  signIn();
  const intent = published({ offers_received: 0 });
  const talk = thread(intent.id, WEND_PISSY, [{ author: "branch", body: "Bonjour, nous avons ce modèle." }]);
  await open("/recherches");
  expect(text(`mine-${intent.id}-offers`)).toBe(tb("mine.offersNone"));
  theirOffer(intent);
  intent.offers_received = 1;
  later(10);
  await go(() => {
    router.push(`/recherches/${intent.id}/conversation?fil=${talk.id}`);
  });
  await go(() => {
    router.dismissTo("/recherches");
  });
  expect(text(`mine-${intent.id}-news-tag`)).toBe("1 nouvelle offre");
  expect(screen.queryByTestId(`mine-${intent.id}-offers`)).toBeNull();
});

test("a page read again while the app is in the background is named once it's in front", async () => {
  const { intent } = asked();
  await open(`/recherches/${intent.id}/offres`);
  expect(seen(intent.id)).toHaveLength(1);
  await act(() => {
    focusManager.setFocused(false);
  });
  const last = theirOffer(intent, { branch: AWA_GOUNGHIN });
  await act(async () => {
    await queryClient.refetchQueries({ queryKey: keys.matchesOf(intent.id) });
  });
  await settle();
  expect(seen(intent.id)).toHaveLength(1);
  await act(() => {
    focusManager.setFocused(undefined);
  });
  await settle();
  expect(seen(intent.id).at(-1)?.body).toEqual({ offers: [{ offer_id: last.id, version: 1 }] });
});

test("signed out while the list is out: its answer puts nothing back", async () => {
  asked();
  const out = held();
  reply("GET /v1/me/intents", out.reply);
  await open("/recherches");
  await screen.unmount();
  await act(async () => {
    await emptyCache(queryClient);
  });
  await out.release();
  await settle();
  expect(queryClient.getQueryData(keys.requestNews())).toBeUndefined();
});

test("signed out while a mark is out: its answer puts nothing back", async () => {
  const { intent } = asked();
  const out = held();
  reply(`POST /v1/intents/${intent.id}/seen`, out.reply);
  await open(`/recherches/${intent.id}/offres`);
  expect(seen(intent.id)).toHaveLength(1);
  await screen.unmount();
  queryClient.clear();
  await out.release();
  await settle();
  expect(queryClient.getQueryData(keys.requestNews())).toBeUndefined();
  expect(queryClient.getQueryData(keys.seen(intent.id))).toBeUndefined();
});

test("offline: no row on the kept list, and no mark until the connection is back", async () => {
  const { intent } = asked();
  await open("/recherches");
  expect(screen.getByTestId(`mine-${intent.id}-news-tag`)).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(screen.getByTestId("searches-stale")).toBeTruthy();
  expect(screen.queryByTestId(`mine-${intent.id}-news-tag`)).toBeNull();
  expect(screen.queryByTestId(`mine-${intent.id}-news-message`)).toBeNull();
  // The count kept is said again: nothing else says it.
  expect(text(`mine-${intent.id}-offers`)).toBe(tb("mine.offers", { count: "2" }));
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  expect(screen.getByTestId(`mine-${intent.id}-news-tag`)).toBeTruthy();
});

test("an open comparison read before the connection went marks once it's back", async () => {
  const { intent } = asked();
  reply(`POST /v1/intents/${intent.id}/seen`, new TypeError("Network request failed"));
  await open(`/recherches/${intent.id}/offres`);
  expect(seen(intent.id)).toHaveLength(1);
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(seen(intent.id)).toHaveLength(1);
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  expect(seen(intent.id)).toHaveLength(2);
});

test("a list asked before the mark and answered after it brings nothing back", async () => {
  const { intent } = asked();
  await open("/recherches");
  // What the server said before the mark.
  const before: unknown = await (
    await fetch(`https://monbro-api-dev.fly.dev/v1/me/intents?limit=100`, { method: "GET" })
  ).json();
  let arrive: () => void = () => undefined;
  const slow = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  reply(
    "GET /v1/me/intents",
    slow.then(() => json(200, before)),
  );
  await act(() => {
    void queryClient.refetchQueries({ queryKey: keys.myIntents() });
  });
  later(5);
  await press(`mine-${intent.id}`);
  await press("request-compare");
  expect(seen(intent.id)).toHaveLength(1);
  await act(() => {
    arrive();
  });
  await settle();
  await go(() => {
    router.dismissTo("/recherches");
  });
  expect(screen.queryByTestId(`mine-${intent.id}-news-tag`)).toBeNull();
  // A later list says what came since.
  theirOffer(intent, { branch: AWA_GOUNGHIN });
  later(60);
  await act(async () => {
    await queryClient.refetchQueries({ queryKey: keys.myIntents() });
  });
  await settle();
  expect(text(`mine-${intent.id}-news-tag`)).toBe("1 nouvelle offre");
});

test("a page under another marks nothing until it's in front again", async () => {
  const { intent, known } = asked();
  await open(`/recherches/${intent.id}/offres`);
  expect(seen(intent.id)).toHaveLength(1);
  await go(() => {
    router.push(`/recherches/${intent.id}/offre?offre=${known.id}`);
  });
  expect(seen(intent.id)).toHaveLength(1);
  const last = theirOffer(intent, { branch: AWA_GOUNGHIN });
  later(60);
  await act(async () => {
    await queryClient.refetchQueries({ queryKey: keys.matchesOf(intent.id) });
  });
  await settle();
  expect(seen(intent.id)).toHaveLength(1);
  await go(() => {
    router.back();
  });
  expect(seen(intent.id).at(-1)?.body).toEqual({ offers: [{ offer_id: last.id, version: 1 }] });
});
