// B22 at a shop's price of the day, or at its private answer (Stage 3, slice 7; A01; ux §08; spec §6, §14;
// docs/plans/stage-3-app-reserve-price.md; src/screens/Reservation.tsx draws it).
// - The price is read again as the page opens, never taken from the page before (T27), and leaves at its last
//   instant by the server's clock (T1, T2). Confirmed again at the same amount, there's nothing to check;
//   another amount shows the old total beside the new, to be ticked first (F40).
// - `previewReservation` judges one unit, then the quantity wanted, from 1 to 5 (FQ115): what it answers is
//   where and until when to collect. The total is the price times the quantity, which it confirms.
// - "Réserver" sends those terms once (src/requests/useReserving.ts; T54). A shop outside Mes zones, added to
//   this comparison, is said under its address and accepted with a tick, for this reservation alone (T18).
// - A private answer is read as the buyer who asked: anyone else's reads like none (T7, T11).
import { useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { Redirect, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { formatAmount, spokenAmount } from "@monbro/domain/format";

import { useApi } from "../api/ApiContext.tsx";
import { dayPricesQuery } from "../api/daily.ts";
import { askedQuery } from "../api/inquiries.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import type { Fetched } from "../api/query.ts";
import type { BuyerEntry } from "../api/requests.ts";
import {
  MOST_AT_A_PRICE,
  previewReservation,
  type ReservationPreviewed,
  type ReserveSource,
  type ReserveTerms,
} from "../api/reservations.ts";
import { tb } from "../copy/index.ts";
import { usePreferencesGate } from "../prefs/gate.tsx";
import type { Place } from "../prefs/guest.ts";
import { useServerNow } from "../requests/CompareFlow.tsx";
import { conditionWord, place, productLine } from "../requests/matchWords.ts";
import { toShop } from "../requests/open.ts";
import {
  deadlineOf,
  endingOf,
  holdLine,
  newTotalLabel,
  payOf,
  pickupLines,
  refusalOf,
  stockWords,
  tickLabel,
  type Ending,
  type Refusal,
} from "../requests/reservationWords.ts";
import { quantityOf, quantityText } from "../requests/terms.ts";
import { useReserving } from "../requests/useReserving.ts";
import { Stopped } from "../screens/Daily.tsx";
import {
  ReservationReview,
  type ChangedView,
  type QuantityField,
  type ReviewStopped,
  type ReviewView,
  type TickView,
} from "../screens/Reservation.tsx";
import { tooManyTitle } from "../screens/failures.ts";
import { useSession } from "../session/SessionProvider.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { Screen } from "../ui/Screen.tsx";
import { counts } from "./dayWords.ts";
import { cut, unread, useReadAtEnd } from "./read.ts";
import { useSeenPrice } from "./seen.ts";
import { useCarriedZones, useDayZones } from "./zones.tsx";

/** A price that holds, as read since the page opened. */
export type Priced = {
  source: ReserveSource;
  entry: BuyerEntry;
  /** « Alimentation Wend · Pissy ». */
  shop: string;
  amount: number;
  storefrontId: string | null;
  /** Its zone, when it's none of Mes zones. */
  outside: Place | null;
};

/** The quantity typed; null for none, or one that can't be asked for. */
export const quantityIn = (typed: string): number | null => {
  const count = quantityOf(typed);
  return count !== null && count >= 1 && count <= MOST_AT_A_PRICE ? count : null;
};

/** « Quantité »: `left`, how many the shop has when that's fewer than asked. */
export const priceQuantity = (typed: string, onChange: (text: string) => void, left: number | null): QuantityField => ({
  value: typed,
  onChange,
  error:
    left !== null
      ? stockWords(left)
      : typed !== "" && quantityIn(typed) === null
        ? tb("reserve.quantityError", { most: MOST_AT_A_PRICE })
        : undefined,
  hint: tb("reserve.quantityHint", { most: MOST_AT_A_PRICE }),
});

/** F37's review at a price, for that many: no warranty and no fee, which a day's price doesn't say. */
export function priceReviewOf(
  price: Priced,
  quantity: number | null,
  preview: ReservationPreviewed,
  now: number,
): ReviewView {
  return {
    product: { title: price.entry.title, photo: price.entry, lines: [conditionWord(preview.product.condition)] },
    pay: quantity === null ? null : payOf(price.amount * quantity),
    rows:
      quantity === null || quantity === 1
        ? []
        : [{ label: tb("compare.unitPrice"), value: formatAmount(price.amount) }],
    pickup: {
      title: place(preview),
      ...pickupLines(preview.pickup),
      note: price.outside ? tb("reserve.outside", { zone: price.outside.name }) : null,
    },
    deadline: deadlineOf(preview.deadline, now),
    hold: holdLine(preview.deadline, preview.serverTime),
  };
}

/** F40 at a price: what that many cost when the buyer saw it, beside what they cost now. */
export function priceChangedOf(
  { amount }: Pick<Priced, "amount">,
  seen: number,
  quantity: number,
  ticked: boolean,
  on: Pick<ChangedView, "onTick" | "onRefuse">,
): ChangedView {
  const said = (francs: number) => ({ text: formatAmount(francs), spoken: spokenAmount(francs) });
  return {
    title: tb("reserve.changedTitle"),
    oldTotal: said(seen * quantity),
    newLabel: newTotalLabel(quantity),
    newTotal: said(amount * quantity),
    feeRows: [],
    tick: tickLabel(amount * quantity),
    termsOnly: false,
    ticked,
    ...on,
  };
}

/** The pickup outside Mes zones, accepted after its address (T18; ux §23). */
export const acceptOf = (price: Pick<Priced, "outside">, ticked: boolean, onTick: () => void): TickView | null =>
  price.outside && { label: tb("reserve.acceptZone", { zone: price.outside.name }), ticked, onTick };

/** Refused for what the buyer already holds (FQ115, FQ117): their reservations are the way on. */
const holding = (ending: Ending | null) => ending === "conflict" || ending === "limit";

/** What ends the review at a price, in its words. */
export const priceEndingWords = (ending: Ending) => {
  if (ending === "conflict") return tb("reserve.priceHeld");
  if (ending === "limit") return tb("reserve.priceLimit");
  return tb(ending === "failed" ? "reserve.priceFailed" : "reserve.priceGone");
};

/** The data of a query once it answered since the page opened: never the copy the page before left (T27),
 * and kept through a later read that fails. */
function useAnswered<T>(query: UseQueryResult<Fetched<T>>): Fetched<T> | undefined {
  const [at, setAt] = useState(0);
  if (query.isFetchedAfterMount && query.isSuccess && at !== query.dataUpdatedAt) setAt(query.dataUpdatedAt);
  return query.isFetchedAfterMount && at === query.dataUpdatedAt ? query.data : undefined;
}

/** What a preview or a try ended with, apart from what a new try may change. */
const refusedBy = (query: { error: unknown; fetchStatus: string }): Refusal | null =>
  query.error !== null && query.fetchStatus !== "fetching" ? refusalOf(query.error) : null;
const judged = (refusal: Refusal | null) =>
  refusal && refusal.kind !== "unconfirmed" && refusal.kind !== "rateLimited" ? refusal : null;

type ReviewProps = {
  /** What's reserved, for a try that went unanswered. */
  slot: string;
  /** What the buyer saw one cost on the page before; null when the address doesn't say. */
  seen: number | null;
  /** The price as read since the page opened: undefined until then, null when it doesn't hold any more. */
  price: Priced | null | undefined;
  /** Why it isn't read yet. */
  stopped: ReviewStopped;
  /** The server's time now (milliseconds). */
  now: number;
  /** Reads the price again: whether that read was answered. */
  readAgain: () => Promise<boolean>;
  onBack: () => void;
  onPrices: () => void;
};

function PriceReview({ slot, seen, price, stopped, now, readAgain, onBack, onPrices }: ReviewProps) {
  const router = useRouter();
  const send = useApi();
  const online = useOnline();
  const focused = useIsFocused();
  const [typed, setTyped] = useState("1");
  /** The last quantity that can be asked for: what a changed price is shown for while another is typed. */
  const [last, setLast] = useState(1);
  const [ticked, setTicked] = useState<number | null>(null);
  const [accepted, setAccepted] = useState<string | null>(null);
  /** What « Réserver » was refused with, until another quantity is typed: units may come back. */
  const [sent, setSent] = useState<{ asked: string; refusal: Refusal } | null>(null);
  const quantity = quantityIn(typed);
  const termsFor = (count: number): ReserveTerms | null =>
    price
      ? {
          source: price.source,
          branchId: null,
          variantId: price.entry.id,
          quantity: count,
          total: price.amount * count,
        }
      : null;
  const wanted = quantity === null ? null : termsFor(quantity);
  /** Terms as asked, whatever branch the preview named since. */
  const askedAs = (terms: ReserveTerms) => JSON.stringify({ ...terms, branchId: null });
  const lastSent = sent && wanted && sent.asked === askedAs(wanted) ? sent.refusal : null;
  const { held, unconfirmed, sending, reserve } = useReserving(slot, {
    refused: (terms, refusal) => {
      setSent({ asked: askedAs(terms), refusal });
    },
  });
  const previewOf = (terms: ReserveTerms | null) => ({
    queryKey: keys.reservationPreview(JSON.stringify(terms)),
    queryFn: () => (terms ? previewReservation(send, terms) : Promise.reject(new Error("no terms"))),
    // Judged again when the buyer comes back to the page, never from under another one.
    enabled: terms !== null && held === null && focused,
    staleTime: 0,
    gcTime: 0,
  });
  // One, for where and until when; then as many as wanted: the same read while that's one.
  const one = useQuery(previewOf(termsFor(1)));
  const chosen = useQuery(previewOf(wanted));
  const refusals = [refusedBy(one), refusedBy(chosen)];
  const refusal =
    price === null ? ({ kind: "gone" } as const) : (judged(lastSent) ?? refusals.map(judged).find(Boolean) ?? null);
  // Refused as not the price read any more: it's read again once for that version, which shows the new amount
  // or that it's gone.
  const stale = refusal?.kind === "stale";
  const version = price?.source.version ?? null;
  const asked = useRef<number | null>(null);
  const [reread, setReread] = useState<{ version: number | null; answered: boolean } | null>(null);
  useEffect(() => {
    if (!stale || asked.current === version) return;
    asked.current = version;
    void readAgain().then((answered) => {
      setReread({ version, answered });
    });
  }, [stale, version, readAgain]);
  const retryRead = () => {
    setReread(null);
    void readAgain().then((answered) => {
      setReread({ version, answered });
    });
  };
  // Until that read is answered, nobody knows whether the price is gone or costs something else.
  const unsure = stale && !(reread?.version === version && reread.answered);
  const rereadFailed = unsure && reread?.version === version;
  // While a try is on its way or unanswered, nothing read since outranks it: the server may have made it.
  const trying = held ?? sending;
  const ending = trying || unsure ? null : endingOf(refusal);
  const short = !trying && refusal?.kind === "stock" ? refusal.available : undefined;
  // Fewer left than asked: a smaller quantity may still go through. None left ends it.
  const fewer = short !== undefined && short !== null && short > 0 ? short : null;
  const none = short !== undefined && fewer === null;
  const preview = one.data?.data ?? null;
  const review = price && preview ? priceReviewOf(price, quantity, preview, now) : null;
  const total = price ? price.amount * last : null;
  const changed =
    price && seen !== null && price.amount !== seen
      ? priceChangedOf(price, seen, last, ticked === total, {
          onTick: () => {
            setTicked((was) => (was === total ? null : total));
          },
          onRefuse: onBack,
        })
      : null;
  const zoneId = price?.outside?.id ?? null;
  const accept = price
    ? acceptOf(price, accepted === zoneId, () => {
        setAccepted((was) => (was === zoneId ? null : zoneId));
      })
    : null;
  const ready =
    wanted !== null &&
    chosen.data !== undefined &&
    fewer === null &&
    (changed === null || changed.ticked) &&
    (accept === null || accept.ticked);
  const limited = [lastSent, ...refusals].find((one) => one?.kind === "rateLimited");
  const tooMany = limited?.kind === "rateLimited" ? tooManyTitle(limited.waitSeconds) : null;
  const notice = unconfirmed
    ? { title: tb("reserve.unconfirmedTitle"), body: tb("reserve.unconfirmedBody"), wait: false }
    : tooMany === null
      ? null
      : { title: tooMany, body: null, wait: true };
  // Said again when another press ends with it.
  useAnnounce(
    notice && !sending ? notice.title : null,
    notice ? [notice.title, notice.body].filter(Boolean).join(". ") : undefined,
  );
  useAnnounce(ending, ending ? priceEndingWords(ending) : undefined);
  useAnnounce(none ? "none" : null, tb("reserve.stockNone"));

  // A read that fails after an answer leaves that answer: « Réserver » is judged by the server anyway.
  const failed = [one, chosen].find(
    (query) => query.isError && query.data === undefined && query.fetchStatus !== "fetching",
  );
  const stop = (): ReviewStopped | null => {
    if (trying || ending || none) return null;
    if (price === undefined) return stopped;
    if (unsure) {
      if (!online) return { kind: "offline" };
      if (!rereadFailed) return { kind: "loading" };
      return { kind: "failed", onRetry: retryRead };
    }
    if (failed && fewer === null)
      return cut(failed, online)
        ? { kind: "offline" }
        : {
            kind: "failed",
            title: tooMany,
            onRetry: () => {
              void failed.refetch();
            },
          };
    if (review) return null;
    return online ? { kind: "loading" } : { kind: "offline" };
  };
  const stopping = stop();
  return (
    <ReservationReview
      onBack={onBack}
      backLabel={tb("daily.back")}
      stopped={stopping}
      review={held ? held.review : stopping ? null : (review ?? sending?.review ?? null)}
      changed={held ? null : changed}
      accept={held ? null : accept}
      stock={none ? { title: tb("reserve.stockNone") } : null}
      product={price ? { title: price.entry.title, photo: price.entry, lines: [price.shop] } : null}
      refused={ending ? priceEndingWords(ending) : null}
      notice={notice}
      busy={sending !== null}
      offline={!online}
      unconfirmed={unconfirmed}
      quantity={
        held
          ? null
          : priceQuantity(
              typed,
              (text) => {
                const next = quantityText(text);
                setTyped(next);
                setLast(quantityIn(next) ?? last);
                setSent(null);
              },
              fewer,
            )
      }
      waiting={!held && !ready}
      onReserve={() => {
        void reserve(
          ready && review && preview && quantity !== null
            ? {
                terms: { ...wanted, branchId: preview.branch.id },
                // As it's shown again if the answer is lost: how many, on the product's line.
                review: {
                  ...review,
                  product: {
                    ...review.product,
                    lines: [productLine({ condition: preview.product.condition, quantity })],
                  },
                },
              }
            : null,
        );
      }}
      onward={holding(ending) ? tb("reserve.mine") : tb("reserve.backPrices")}
      onOthers={
        holding(ending)
          ? () => {
              router.dismissTo("/moi/reservations", { withAnchor: true });
            }
          : onPrices
      }
      onShop={toShop(router, price?.storefrontId)}
    />
  );
}

/** Why the price isn't there yet. */
const unreadAs = (query: UseQueryResult<Fetched<unknown>>, online: boolean, retry: () => void): ReviewStopped => {
  if (cut(query, online)) return { kind: "offline" };
  return unread(query) ? { kind: "failed", onRetry: retry } : { kind: "loading" };
};

/** B22 at one of the pack's prices (B11). */
export function ReservePriceScreen() {
  usePreferencesGate();
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const params = useLocalSearchParams<{ id?: string; prix?: string }>();
  const variantId = typeof params.id === "string" ? params.id : "";
  const priceId = typeof params.prix === "string" ? params.prix : "";
  const seen = useSeenPrice(priceId);
  const { session } = useSession();
  const signedIn = session.status === "signedIn";
  const focused = useIsFocused();
  useCarriedZones(focused, signedIn);
  const zones = useDayZones();
  const zoneIds = zones.kind === "ready" ? zones.key : "";
  const queryKey = keys.dailyPrices(variantId, zoneIds);
  const prices = useQuery({
    queryKey,
    queryFn: dayPricesQuery(send, variantId, zoneIds),
    enabled: signedIn && zoneIds !== "" && variantId !== "",
    refetchOnMount: "always",
  });
  const answered = useAnswered(prices);
  const read = answered?.data;
  const listed = read?.followed ? read.prices.find((one) => one.id === priceId) : undefined;
  const now = useServerNow(read?.serverTime, prices.dataUpdatedAt, listed ? [listed.expiresAt] : []);
  const holds = listed !== undefined && counts(listed, now);
  useReadAtEnd(client, queryKey, listed && !holds ? 1 : 0, focused);
  const toPrices = () => {
    router.dismissTo({ pathname: "/prix-du-jour/[id]", params: { id: variantId } });
  };
  const back = () => {
    if (router.canGoBack()) router.back();
    else toPrices();
  };
  if (session.status === "guest")
    return <Redirect href={{ pathname: "/prix-du-jour/[id]", params: { id: variantId } }} />;
  // An account without a zone yet, or whose zones can't be read: the comparison says so too.
  if (zones.kind === "none")
    return (
      <Screen title={tb("reserve.reviewTitle")} onBack={back} backLabel={tb("daily.back")} testID="reserve-no-zones">
        <Stopped
          stopped={{
            kind: "noZones",
            onZones: () => {
              router.push("/mes-zones");
            },
          }}
        />
      </Screen>
    );
  const stopped = (): ReviewStopped => {
    if (zones.kind === "offline") return { kind: "offline" };
    if (zones.kind === "failed") return { kind: "failed", onRetry: zones.retry };
    if (zones.kind !== "ready" || !signedIn) return { kind: "loading" };
    return unreadAs(prices, online, () => void prices.refetch());
  };
  const priced = (): Priced | null => {
    if (!listed || !holds || !read) return null;
    const mine = zones.kind === "ready" && zones.defaults.some((zone) => zone.id === listed.shop.zoneId);
    const outside = mine ? null : { id: listed.shop.zoneId, name: listed.shop.zone };
    return {
      source: {
        type: "daily_price",
        id: listed.id,
        version: listed.version,
        acceptedZoneId: outside?.id ?? null,
      },
      entry: read.entry,
      shop: tb("daily.place", { shop: listed.shop.name, zone: listed.shop.zone }),
      amount: listed.amount,
      storefrontId: listed.shop.publicId,
      outside,
    };
  };
  return (
    <PriceReview
      slot={`prix ${priceId}`}
      seen={seen}
      price={answered ? priced() : undefined}
      stopped={stopped()}
      now={now}
      readAgain={async () => (await prices.refetch()).isSuccess}
      onBack={back}
      onPrices={toPrices}
    />
  );
}

/** B22 at a shop's private answer (B12): read as the buyer who asked. */
export function ReserveAnswerScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const params = useLocalSearchParams<{ id?: string; reponse?: string }>();
  const inquiryId = typeof params.id === "string" ? params.id : "";
  const answerId = typeof params.reponse === "string" ? params.reponse : "";
  const seen = useSeenPrice(answerId);
  const { session } = useSession();
  const signedIn = session.status === "signedIn";
  const focused = useIsFocused();
  const queryKey = keys.askedOne(inquiryId);
  const inquiry = useQuery({
    queryKey,
    queryFn: askedQuery(send, inquiryId),
    enabled: signedIn && inquiryId !== "",
    refetchOnMount: "always",
  });
  const answered = useAnswered(inquiry);
  const read = answered?.data;
  const given = read?.answers.find((one) => one.id === answerId);
  const now = useServerNow(read?.serverTime, inquiry.dataUpdatedAt, given ? [given.expiresAt] : []);
  const holds = given !== undefined && counts(given, now);
  useReadAtEnd(client, queryKey, given && !holds ? 1 : 0, focused);
  const toAnswers = () => {
    router.dismissTo({ pathname: "/prix-du-jour/demandes/[id]", params: { id: inquiryId } });
  };
  if (session.status === "guest") return <Redirect href="/recherches" />;
  return (
    <PriceReview
      slot={`reponse ${answerId}`}
      seen={seen}
      price={
        !answered
          ? undefined
          : given && holds && read
            ? {
                source: { type: "price_answer", id: given.id, version: given.version },
                entry: read.entry,
                shop: tb("daily.place", { shop: given.shop.name, zone: given.shop.zone }),
                amount: given.amount,
                storefrontId: given.shop.publicId,
                // Its shop answered a request sent in its own zone.
                outside: null,
              }
            : null
      }
      stopped={signedIn ? unreadAs(inquiry, online, () => void inquiry.refetch()) : { kind: "loading" }}
      now={now}
      readAgain={async () => (await inquiry.refetch()).isSuccess}
      onBack={() => {
        if (router.canGoBack()) router.back();
        else toAnswers();
      }}
      onPrices={toAnswers}
    />
  );
}
