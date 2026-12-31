// What shops already list, then the request that may follow (B05; ADR-094, ADR-097; docs/plans/stage-6-app-listed-first.md;
// src/screens/Listed.tsx draws it).
// - The draft's words and price are read against what the shops of its zones list now, as a public read that asks no shop
//   anything (T65); what the buyer would pay goes in its body alone (T8). A price leaves at its last instant by the
//   server's clock, and the page then reads again (T1, T2).
// - Found at that price or below: those products, and no request to send.
// - Listed above it, or not at all: the buyer may send their request, to the shops that have the product, or to a
//   category's when none has it. Who would receive it is counted for a signed-in buyer, naming none (`previewIntent`; T73);
//   a guest signs in first and comes back here, the draft with them (spec §4, "Guest to account"). It goes on their press,
//   under one key across its retries (src/requests/usePublish.ts; T54).
// - A listing's page reads that product in its shop's zone again, and « Réserver » opens the review of that price
//   (src/daily/ReservePriceFlow.tsx; T27).
// - Le Prix du Jour's pages, its zones and its searches are left alone (T66).
import { formatAmount, spokenAmount } from "@monbro/domain/format";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { dayPricesQuery } from "../api/daily.ts";
import { intentBody, termsBody } from "../api/intents.ts";
import { keys } from "../api/keys.ts";
import { listedQuery, type Listed } from "../api/listed.ts";
import { useOnline } from "../api/online.ts";
import { categoriesQuery } from "../api/profile.ts";
import type { Fetched } from "../api/query.ts";
import type { ListedSearchBody } from "../api/shapes.ts";
import { hearDetails } from "../api/shopDetails.ts";
import { tb } from "../copy/index.ts";
import { confirmedWhen, counts } from "../daily/dayWords.ts";
import { cut, unread, useReadAgain } from "../daily/read.ts";
import { sawPrice } from "../daily/seen.ts";
import { listedPage, listedReview } from "../nav/destination.ts";
import { usePreferencesGate } from "../prefs/gate.tsx";
import { failureOf } from "../prefs/save.ts";
import { tooManyTitle } from "../screens/failures.ts";
import { ListedOne, ListedPage, SentPage, type ListedPageProps, type ListedStopped } from "../screens/Listed.tsx";
import { ContactWarning, CountStop, mayHavePublished, PublishStop, retried, type Count } from "../screens/Publish.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { useAsked } from "./asked.ts";
import { useServerNow } from "./CompareFlow.tsx";
import { seemsToHoldContact } from "./contact.ts";
import { useDetailsReport } from "./detailsReport.ts";
import { bodyMark, carryUntil, priceOf, searchWords, useFindDraft, type Chosen, type FindDraft } from "./draft.ts";
import {
  askedOf,
  listedViewOf,
  missingOf,
  movedOf,
  piecesIn,
  priceIn,
  requestViewOf,
  totalFor,
  triedViewOf,
  type Reached,
} from "./listedWords.ts";
import { toShop } from "./open.ts";
import { useSearchZones } from "./searchZones.ts";
import { shopSays } from "./shopSays.ts";
import { useSound } from "./sound.ts";
import {
  neededOf,
  openOf,
  problemsOf,
  requirementsOf,
  termsFor,
  WANTED,
  type ComposeProduct,
  type Terms,
} from "./terms.ts";
import { usePublish, useReach } from "./usePublish.ts";

const HOME = "/accueil";
const SEARCH = "/trouve-moi-ca";
const RESULTS = "/trouve-moi-ca/resultats";
const COMPOSER = "/trouve-moi-ca/composer";
const ZONES = "/trouve-moi-ca/zones";

const NOTHING: ListedSearchBody = { what: { type: "words", words: "" }, quantity: 1, zone_ids: [] };

const chosenOf = (product: ComposeProduct): Chosen => ({
  kind: product.kind,
  id: product.id,
  title: product.title,
  version: product.version,
});

const listedKey = (body: ListedSearchBody | null) => keys.listed(body ? bodyMark(JSON.stringify(body)) : "");

/** How many the buyer asks for: one until they say, and while what they typed can't be asked for, which the request then
 * says (« Compléter ma demande »). */
const piecesOf = (terms: Terms | undefined) => piecesIn(terms?.quantity ?? "1");

/** The draft changed by the buyer on these pages, over the draft as last kept. A guest going on without signing in takes
 * its mark back. */
function useChange() {
  const { draft, keep, now } = useFindDraft();
  return (next: Partial<FindDraft>) => {
    const kept = now() ?? draft;
    if (!kept) return Promise.resolve();
    return keep({ ...kept, carryUntil: undefined, ...next, keptAt: new Date().toISOString() }).catch(() => undefined);
  };
}

/** B05 · Trouvé à ton prix, Pas encore à ton prix, Aucune boutique ne l'affiche. */
export function ListedScreen() {
  usePreferencesGate();
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const focused = useIsFocused();
  const { session } = useSession();
  const signedIn = session.status === "signedIn";
  const { draft } = useFindDraft();
  const change = useChange();
  const zones = useSearchZones();
  const [choosing, setChoosing] = useState(false);
  const [contact, setContact] = useState(false);
  // The words the buyer chose to send as they are: not warned again.
  const [accepted, setAccepted] = useState<string | null>(null);

  const words = searchWords(draft?.words ?? "");
  const typed = priceOf(draft);
  const price = priceIn(typed);
  const quantity = piecesOf(draft?.terms);
  // The request on its way, or one that may have gone: nothing is read meanwhile, and what was sent is what's finished.
  const publishing = usePublish(() => void client.invalidateQueries({ queryKey: ["compose-entry"] }));
  const held = publishing.busy || mayHavePublished(publishing.stopped);
  const { tried } = publishing;
  // Read from this page alone, never at each figure typed on one over it.
  const reads = focused && !held;
  // Once the draft names a product of the catalog, that's what is looked for, with what was said of it, and no more the
  // words: what's found, or above, is then what a request would name.
  const pick = draft?.chosen && draft.chosen.kind !== "wanted" ? draft.chosen : null;
  const guided = Boolean(draft?.guidance && pick && draft.terms);
  const named = useAsked(pick);
  const zoneIds = zones.kind === "ready" ? zones.all.map((zone) => zone.id) : null;
  const bodyFor = (what: ListedSearchBody["what"] | null): ListedSearchBody | null =>
    what && price !== null && zoneIds ? { what, quantity, max_total_xof: price, zone_ids: zoneIds } : null;
  const byWords = bodyFor(words === "" ? null : { type: "words", words });
  const picked = pick !== null && named.product !== null;
  const body = !picked
    ? byWords
    : named.product && named.schema
      ? bodyFor({
          type: "entry",
          entry_id: named.product.id,
          requirements: requirementsOf(
            named.product,
            named.schema,
            termsFor(named.product, draft?.terms, openOf(named.product, named.schema)),
          ),
        })
      : null;
  const queryKey = listedKey(body);
  const search = useQuery({ queryKey, queryFn: listedQuery(send, body ?? NOTHING), enabled: body !== null && reads });
  // What else the words find, once the buyer says the product isn't the right one.
  const others = useQuery({
    queryKey: listedKey(byWords),
    queryFn: listedQuery(send, byWords ?? NOTHING),
    enabled: picked && choosing && byWords !== null && reads,
  });
  const read = body ? search.data?.data : undefined;
  const now = useServerNow(read?.serverTime, search.dataUpdatedAt, [
    ...(read?.items ?? []).map((one) => one.price.expiresAt),
    ...(read?.until ? [read.until] : []),
  ]);
  const items = (read?.items ?? []).filter((one) => counts(one.price, now));
  /** Whether what the server counted still holds: past it, « rien à ce prix » is no longer known (T2). */
  const known = read !== undefined && (read.until === undefined || now < Date.parse(read.until));
  useReadAgain(
    client,
    queryKey,
    (read?.items.length ?? 0) - items.length + Number(read ? !known : false),
    reads && body !== null,
  );
  // While the request goes, the page stays as it was pressed.
  const missing = read !== undefined && items.length === 0 && (known || publishing.busy);

  // What a request would name: what the buyer chose, else what the words find first, else their own words.
  const found = read?.matches ?? [];
  const matches = [...(picked && choosing ? (others.data?.data.matches ?? []) : []), ...found].filter(
    (one, at, all) => all.findIndex((other) => other.id === one.id) === at,
  );
  const [first] = matches;
  const chosen: Chosen | null = !missing
    ? null
    : (draft?.chosen ?? (first ? chosenOf(first) : { kind: "wanted", id: WANTED, title: words }));
  const asked = useAsked(
    chosen,
    matches.find((one) => one.id === chosen?.id),
  );
  const { product, schema } = asked;
  // Gone from the catalog since it was chosen: what the words find answers in its place.
  const gone = product === null;
  const letGo = useRef(change);
  useEffect(() => {
    letGo.current = change;
  });
  // What the buyer said beside it stays: how many, in what state, their price and their words.
  const leaves = gone && !held;
  useEffect(() => {
    if (leaves) void letGo.current({ chosen: null, guidance: undefined });
  }, [leaves]);
  const open = product && schema ? openOf(product, schema) : [];
  const terms = product ? { ...termsFor(product, draft?.terms, schema ? open : undefined), budget: typed } : null;
  const ready = product != null && schema !== undefined && terms !== null;
  const complete = ready && problemsOf(terms, open, neededOf(product)).length === 0;
  const extra = zones.kind === "ready" ? zones.extra : [];
  const wanted = chosen?.kind === "wanted";
  const shelf = wanted ? (chosen.category ?? null) : null;
  const asks = ready && complete && (!wanted || shelf !== null);
  const reach = useReach(signedIn && asks ? termsBody(product, schema, terms, extra, shelf?.id) : null, reads);
  const eligible = reach.count.kind === "read" ? reach.count.eligible : null;
  // Nobody has the product: its category's shops, when the server says there are some (ADR-094).
  const instead = !wanted && eligible === 0 ? reach.category : null;
  const reached: Reached | null = !asks
    ? null
    : !signedIn
      ? { count: null, category: shelf?.name ?? null, picked: wanted }
      : eligible === null
        ? null
        : instead
          ? { count: instead.eligible, category: instead.name, picked: false }
          : { count: eligible, category: shelf?.name ?? null, picked: wanted };
  const categories = useQuery({
    queryKey: keys.categories(),
    queryFn: categoriesQuery(send),
    enabled: wanted,
  });
  const above = missing ? read.above : null;

  const back = () => {
    if (router.canGoBack()) router.back();
    else router.dismissTo(HOME);
  };
  const edit = () => {
    router.dismissTo(SEARCH);
  };
  const toZones = () => {
    publishing.settle();
    router.push(ZONES);
  };
  const precise = () => {
    publishing.settle();
    void change({ chosen, ...(terms ? { terms } : {}) }).then(() => {
      router.push(COMPOSER);
    });
  };

  if (draft === null || (draft && (words === "" || price === null))) return <Redirect href={SEARCH} />;

  const stopped = (): ListedStopped | null => {
    if (zones.kind === "none")
      return {
        kind: "noZones",
        onZones: () => {
          router.push("/mes-zones");
        },
      };
    if (zones.kind === "offline" || zones.kind === "failed") return { kind: zones.kind, onRetry: zones.retry };
    if (picked && named.stopped && named.stopped.kind !== "loading" && named.stopped.kind !== "gone")
      return { kind: named.stopped.kind, onRetry: named.retry };
    if (items.length > 0 || missing) return null;
    const retry = () => void search.refetch();
    if (body && cut(search, online)) return { kind: "offline", onRetry: retry };
    if (!unread(search)) return { kind: "loading" };
    const failure = failureOf(search.error);
    return failure.kind === "rateLimited"
      ? { kind: "limited", title: tooManyTitle(failure.waitSeconds), onRetry: retry }
      : { kind: "failed", onRetry: retry };
  };
  const stopping = stopped();

  const publish = () => {
    if (!ready) return;
    void publishing.publish(
      intentBody(product, schema, terms, extra, {
        categoryId: shelf?.id ?? instead?.id,
        guidanceId: guided ? draft?.guidance?.id : undefined,
      }),
      product.title,
    );
  };
  /** What the buyer wrote that shops would read, as it goes. */
  const wrote = { product: wanted ? chosen.title : "", description: terms?.description ?? "" };
  const written = [wrote.product, wrote.description].filter(Boolean).join("\n");
  const press = () => {
    if (ready && !complete) {
      precise();
      return;
    }
    if (!signedIn) {
      // A guest signs in first and lands back here with the draft, whose request waits for their press.
      void change({ chosen, ...(terms ? { terms } : {}), carryUntil: carryUntil() }).then(() => {
        router.push({ pathname: "/connexion", params: { next: RESULTS } });
      });
      return;
    }
    if (seemsToHoldContact(written) && accepted !== written) setContact(true);
    else publish();
  };
  const sendable = asks && (!signedIn || (reached?.count ?? 0) > 0);
  /** Whom it would reach, or the categories to choose from: being read, or stopped. */
  const counting: Count | null =
    wanted && !categories.data
      ? cut(categories, online)
        ? { kind: "offline" }
        : unread(categories)
          ? { kind: "failed" }
          : { kind: "loading" }
      : signedIn && asks && reach.count.kind !== "read"
        ? reach.count
        : null;
  const ask = (): ListedPageProps["ask"] => {
    if (!missing || !ready) return null;
    const waiting = publishing.stopped?.kind === "rateLimited";
    return {
      ...missingOf(above, quantity, reached?.count === 0),
      request: requestViewOf({
        product,
        schema,
        terms,
        dearer: above !== null && !wanted && terms.condition !== "used",
        above: above !== null,
        categories: (categories.data?.data.items ?? []).filter((one) => one.parent_id === undefined),
        chosenCategory: shelf?.id ?? null,
        reached,
        matches,
        choosing,
      }),
      needs: !complete,
      counting: counting?.kind === "loading",
      // Nobody left to ask is said where it says who would receive it.
      notice:
        publishing.stopped && !(publishing.stopped.kind === "none" && reached?.count === 0) ? (
          <PublishStop
            stopped={publishing.stopped}
            onRetry={sendable ? publish : null}
            onZones={toZones}
            onPhoto={precise}
          />
        ) : counting && counting.kind !== "loading" ? (
          <CountStop
            count={counting}
            onRetry={wanted && !categories.data ? () => void categories.refetch() : reach.retry}
            onZones={toZones}
          />
        ) : null,
      send: {
        label: tb(complete ? "listed.send" : "listed.complete"),
        onPress: press,
        disabled: complete && (!sendable || waiting || retried(publishing.stopped)),
        busy: publishing.busy,
      },
      onZones: reached?.count === 0 ? toZones : null,
      other: tb(above ? "listed.otherPrice" : "listed.otherSearch"),
      held,
      onPrecise: precise,
      onCategory: (id) => {
        const category = categories.data?.data.items.find((one) => one.id === id);
        if (!category) return;
        publishing.settle();
        void change({
          chosen: { kind: "wanted", id: WANTED, title: words, category: { id, name: category.name } },
        });
      },
      onProducts: () => {
        setChoosing(true);
      },
      onProduct: (id) => {
        const match = matches.find((one) => one.id === id);
        publishing.settle();
        void change({
          chosen: match ? chosenOf(match) : { kind: "wanted", id: WANTED, title: words },
          guidance: undefined,
        });
      },
    };
  };

  if (contact && ready)
    return (
      <ContactWarning
        onBack={() => {
          setContact(false);
        }}
        description={written}
        onEdit={() => {
          setContact(false);
          // To the page where that text is typed.
          if (seemsToHoldContact(wrote.product)) edit();
          else precise();
        }}
        onPublish={() => {
          setAccepted(written);
          setContact(false);
          publish();
        }}
        held={!sendable}
        busy={publishing.busy}
      />
    );
  // A try with no answer comes before any search: what was sent, and « Réessayer », which sends that again (T54).
  if (tried)
    return (
      <SentPage
        onBack={back}
        asked={askedOf(words, price ?? 0, quantity)}
        sent={triedViewOf(tried)}
        notice={
          publishing.stopped && (
            <PublishStop stopped={publishing.stopped} onRetry={null} onZones={toZones} onPhoto={precise} />
          )
        }
        waiting={publishing.stopped?.kind === "rateLimited"}
        busy={publishing.busy}
        onAgain={publishing.again}
      />
    );
  const request = stopping ? null : ask();
  return (
    <ListedPage
      onBack={back}
      asked={askedOf(words, price ?? 0, quantity)}
      onEdit={edit}
      // What to ask about is still being read: its own stop, never an empty page.
      stopped={
        stopping ??
        (missing && !request
          ? asked.stopped && asked.stopped.kind !== "gone" && asked.stopped.kind !== "loading"
            ? { kind: asked.stopped.kind, onRetry: asked.retry }
            : { kind: "loading" }
          : null)
      }
      items={items.map((one) => listedViewOf(one, quantity, now))}
      capped={read && read.count > read.items.length ? tb("listed.capped", { count: read.items.length }) : null}
      onOpen={(id) => {
        const one = items.find((item) => item.price.id === id);
        if (one) router.push(listedPage(one.entry.id, one.price.id, one.price.shop.zoneId, quantity));
      }}
      ask={request}
    />
  );
}

/** What the last searches found, by the price's id, with the server's time of that answer: a listing opens on what its
 * card said, while it's read again. */
function heldItem(client: ReturnType<typeof useQueryClient>, priceId: string) {
  for (const { state } of client.getQueryCache().findAll({ queryKey: ["listed"] })) {
    const held = (state.data as Fetched<Listed> | undefined)?.data;
    const item = held?.items.find((one) => one.price.id === priceId);
    if (held && item) return { ...item, serverTime: held.serverTime, at: state.dataUpdatedAt };
  }
  return null;
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

/** B05 · One product at one shop. */
export function ListedOneScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const focused = useIsFocused();
  const { session } = useSession();
  const change = useChange();
  const params = useLocalSearchParams<{ id?: string; prix?: string; zone?: string; nombre?: string }>();
  const variantId = text(params.id);
  const priceId = text(params.prix);
  const zoneId = text(params.zone);
  const quantity = piecesIn(text(params.nombre));
  const [item] = useState(() => heldItem(client, priceId));
  const queryKey = keys.listedPrices(variantId, zoneId);
  const queryFn = dayPricesQuery(send, variantId, zoneId);
  const prices = useQuery({
    queryKey,
    queryFn,
    enabled: focused && variantId !== "" && zoneId !== "",
    refetchOnMount: "always",
  });
  const read = prices.data?.data;
  const price = read ? read.prices.find((one) => one.id === priceId) : item?.price;
  const entry = read?.entry ?? item?.entry;
  const now = useServerNow(
    read?.serverTime ?? item?.serverTime,
    read ? prices.dataUpdatedAt : (item?.at ?? 0),
    price ? [price.expiresAt] : [],
  );
  const holds = price !== undefined && counts(price, now);
  useReadAgain(client, queryKey, read && price && !holds ? 1 : 0, focused);
  const here = listedPage(variantId, priceId, zoneId, quantity);
  const sound = useSound();
  /** What a shop said is gone, or changed: the page keeps saying so, and its next visit reads it again. */
  const detailsGone = () => void client.invalidateQueries({ queryKey, exact: true, refetchType: "none" });
  const carry = () => void change({ carryUntil: carryUntil() });
  const reportOf = useDetailsReport(price?.details ? [price.details.id] : [], {
    next: here,
    onSignIn: carry,
    onRefused: () => void client.invalidateQueries({ queryKey, exact: true }),
  });
  const toResults = () => {
    router.dismissTo(RESULTS);
  };
  const back = () => {
    if (router.canGoBack()) router.back();
    else toResults();
  };
  const retry = () => void prices.refetch();
  const stopped = (): Parameters<typeof ListedOne>[0]["stopped"] => {
    if (variantId === "" || priceId === "" || zoneId === "") return { kind: "gone", onBack: toResults };
    if (price && entry && holds) return null;
    if (read && prices.fetchStatus !== "fetching" && !unread(prices)) return { kind: "gone", onBack: toResults };
    if (cut(prices, online)) return { kind: "offline", onRetry: retry };
    return unread(prices) ? { kind: "failed", onRetry: retry } : { kind: "loading" };
  };
  const stopping = stopped();
  return (
    <ListedOne
      onBack={back}
      one={
        !stopping && price && entry
          ? {
              entry,
              amount: { text: formatAmount(price.amount), spoken: spokenAmount(price.amount) },
              total: totalFor(quantity, price.amount * quantity),
              moved: movedOf(item?.price.amount, price.amount),
              says: {
                text: tb("daily.confirmed", { when: confirmedWhen(price.confirmedAt, now).text }),
                spoken: tb("daily.confirmed", { when: confirmedWhen(price.confirmedAt, now).spoken }),
              },
              shop: { name: price.shop.name, zone: price.shop.zone },
              told: shopSays(price.details, {
                shop: tb("daily.place", { shop: price.shop.name, zone: price.shop.zone }),
                sound,
                hear: (id) => hearDetails(send, id, detailsGone),
                reportOf,
              }),
              reservable: price.reservable,
            }
          : null
      }
      stopped={stopping}
      onShop={() => {
        toShop(router, price?.shop.publicId)?.();
      }}
      onReserve={
        online && price
          ? () => {
              // What it cost where the buyer found it: another price since is accepted before it's reserved (T27).
              sawPrice(price.id, item?.price.amount ?? price.amount);
              const review = listedReview(variantId, priceId, zoneId, quantity);
              if (session.status === "signedIn") {
                router.push(review);
                return;
              }
              void change({ carryUntil: carryUntil() }).then(() => {
                router.push({ pathname: "/connexion", params: { next: review } });
              });
            }
          : null
      }
    />
  );
}
