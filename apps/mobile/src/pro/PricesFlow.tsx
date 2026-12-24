// M08 · Confirmer mes prix as a person uses it, in the Boutique tab (spec §6; cat §9.2;
// docs/plans/stage-3-shop-prices.md): the active branch's price list (`listBranchPrices`), read again
// each time the page shows and kept for reading offline, and what the person says of the lines they
// chose (`confirmBranchPrices`).
// - Only someone who may confirm this branch's prices (`confirm_prices`) opens it; anyone else reads
//   F11's refusal. The server decides again (T20). Another branch chosen is another page: nothing ticked
//   or typed for one goes to the other.
// - Nothing is ticked at first, and a tick holds for the line as it was read and for the day: once its
//   price changes, a colleague's or the server's, or the day does, the tick is gone, so no amount goes that
//   wasn't looked at (T2). A line opened for its price goes at the version it was opened at: one changed
//   meanwhile is refused by the server, never written over.
// - Whether a price still counts is judged by the server's time, moved on by the phone's clock between
//   reads (`useServerNow`, T1): a line turns « expiré » at its last instant while the page is open.
// - Each send is one command: the same lines under the same key until the server has answered (T54), so
//   a retry after a lost answer is never a second confirmation. Each row is answered on its own: a
//   refused one shows as it is now, and the others stand. After no answer the list is read again: once it
//   says what was sent, that's the outcome; once a line has moved otherwise, « Pas de réponse » goes.
// - The lines keep the place they had when the page showed: what's confirmed doesn't move under the
//   finger. The tab keeps the page, so each visit, and each new day, places them again and forgets what the
//   last confirmation did.
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useIsFocused, useRouter } from "expo-router";
import { useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import {
  branchPricesQuery,
  confirmBranchPrices,
  MOST_CONFIRMED,
  type OwnPrice,
  type PriceChange,
  type PriceList,
  type PriceResult,
} from "../api/prices.ts";
import type { Fetched } from "../api/query.ts";
import { tp } from "../copy/index.ts";
import { matches } from "../prefs/search.ts";
import { useServerNow } from "../requests/CompareFlow.tsx";
import { CURRENCY } from "../screens/Offers.tsx";
import { mostWords, Prices, type PriceLineView } from "../screens/Prices.tsx";
import { ProWaiting } from "../screens/Pro.tsx";
import { LONG } from "../screens/Products.tsx";
import { useProContext, type ProContextState } from "./context.tsx";
import { Denied } from "./DeniedFlow.tsx";
import { useReadOnReturn } from "./fresh.ts";
import { useProHeader } from "./header.tsx";
import { francsOf } from "./offerWords.ts";
import { failureOf, HOME as PRODUCTS, stopOf, tooManyPro, useGate, useLost } from "./ProductsFlow.tsx";
import {
  byNeed,
  confirmWord,
  hiddenTitle,
  mayTick,
  MOST_AMOUNT,
  priceLineOf,
  resultWords,
  sameAgain,
  sameBranchDay,
  sharedTitles,
  wayOf,
} from "./priceWords.ts";
import { grouped } from "./catalogWords.ts";
import { mayConfirmPrices } from "./words.ts";

export function PricesFlow() {
  const context = useProContext();
  const gate = useGate(context, "prices-waiting");
  const active = context.active;
  if (gate || !active) return gate;
  if (!mayConfirmPrices(active)) return <Denied context={context} what="prices" />;
  return <BranchPrices key={active.branch.id} context={context} branchId={active.branch.id} />;
}

/** The answer's lines in the copy kept: each as the server says it is now, one that left the list gone.
 * A line read since at a later version stays (a retry's answer can be older than the last read). The
 * copy keeps the time it was received at with the server's time it holds: together they say what time it
 * is there (T1), and moving one alone would turn the clock back. */
function applyResults(client: QueryClient, branchId: string, results: readonly PriceResult[]) {
  const key = keys.branch(branchId, "prices");
  const receivedAt = client.getQueryState(key)?.dataUpdatedAt;
  client.setQueryData<Fetched<PriceList>>(
    key,
    (kept) => {
      if (!kept) return kept;
      const said = new Map(results.map((one) => [one.variantId, one]));
      const items = kept.data.items.flatMap((line) => {
        const one = said.get(line.variant.id);
        if (one === undefined) return [line];
        if (one.price === undefined) return [];
        return [one.price.version < line.version ? line : one.price];
      });
      return { ...kept, data: { ...kept.data, items } };
    },
    receivedAt === undefined ? {} : { updatedAt: receivedAt },
  );
}

/** Why nothing was done, in words. When nobody knows whether it was, `sent` is what went: the words
 * stand only as long as every line sent is still at its version. */
type Refusal = { words: string; sent?: readonly PriceChange[] };

/** What was sent, as the outcome says it once it stands. */
const doneWords = (sent: readonly PriceChange[]) =>
  sent.some((row) => row.availability === "unavailable") ? tp("prices.noted") : resultWords(sent.length, 0, []);

/** Whether the list says all that was sent, written since. */
const standsIn = (prices: readonly OwnPrice[], sent: readonly PriceChange[]) =>
  sent.every((row) => {
    const line = prices.find((one) => one.variant.id === row.variant_id);
    return (
      line?.last !== undefined &&
      line.version !== row.expected_version &&
      line.last.availability === row.availability &&
      (row.availability === "unavailable" || line.last.amount === row.amount_xof)
    );
  });

type Open = {
  id: string;
  /** The line's version when it was opened, or when the server last refused it: what's written over. */
  version: number;
  amount: string;
  availability: "in_stock" | "unavailable";
  error?: string | undefined;
  refusal?: Refusal | null;
  attempt: number;
};

/** One showing of the page: when it was, by the server's time, and the lines in their place. */
type Visit = {
  since: number;
  order: readonly string[];
  /** The read the order was made from; the next one makes it again, unless something was touched. */
  from: number;
  settled: boolean;
};

function BranchPrices({ context, branchId }: { context: ProContextState; branchId: string }) {
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const command = useCommand();
  const read = useQuery({
    queryKey: keys.branch(branchId, "prices"),
    queryFn: branchPricesQuery(send, branchId),
  });
  useLost(read.error);
  useReadOnReturn(branchId, "prices", true);
  const list = read.data?.data;
  const prices = list?.items ?? [];
  const now = useServerNow(
    list?.serverTime,
    read.dataUpdatedAt,
    prices.flatMap((one) => (one.last ? [one.last.expiresAt] : [])),
  );
  const focused = useIsFocused();
  /** The lines ticked, each at the version it was ticked at. */
  const [ticks, setTicks] = useState<ReadonlyMap<string, number>>(new Map());
  const [open, setOpen] = useState<Open | null>(null);
  const [typed, setTyped] = useState("");
  /** What's under way: the ticked lines, or the open one. */
  const [busy, setBusy] = useState<"ticked" | "line" | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  /** The lines the last confirmation refused, at the version it showed. */
  const [changed, setChanged] = useState<ReadonlyMap<string, number>>(new Map());
  /** A send on its way: a second press before the page redraws sends nothing. */
  const flying = useRef(false);
  const [visit, setVisit] = useState<Visit | null>(null);
  const [left, setLeft] = useState(false);

  const clear = () => {
    setResult(null);
    setRefusal(null);
    setChanged(new Map());
  };
  if (!focused && !left) setLeft(true);
  if (list && focused) {
    const newDay = visit !== null && !sameBranchDay(visit.since, now);
    if (visit === null || left || newDay) {
      setVisit({ since: now, order: byNeed(list.items, now), from: read.dataUpdatedAt, settled: false });
      setLeft(false);
      clear();
      if (newDay) setTicks(new Map());
    } else if (!visit.settled && visit.from !== read.dataUpdatedAt)
      setVisit({ ...visit, order: byNeed(list.items, now), settled: true });
  }
  // A send whose answer never came, and the list read since says it's done.
  for (const { sent } of [refusal, open?.refusal].filter((one) => one != null))
    if (sent && standsIn(prices, sent)) {
      setRefusal(null);
      setOpen((was) => (was?.refusal?.sent === sent ? null : was));
      setResult(doneWords(sent));
    }
  /** Something was touched: the lines stay where they are. */
  const settle = () => {
    setVisit((was) => was && { ...was, settled: true });
  };

  if (!list)
    return <ProWaiting header={header} testID="prices-waiting" stopped={stopOf(read, () => void read.refetch())} />;

  const place = new Map((visit?.order ?? []).map((id, index) => [id, index]));
  const placed = [...prices].sort(
    (a, b) => (place.get(a.variant.id) ?? place.size) - (place.get(b.variant.id) ?? place.size),
  );
  const shared = sharedTitles(prices);
  const hidden = list.hidden !== undefined;
  const isTicked = (one: OwnPrice) => ticks.get(one.variant.id) === one.version;
  const viewOf = (one: OwnPrice): PriceLineView => {
    const line = priceLineOf(one, now, shared.has(one.variant.title), hidden);
    const ticking = !hidden && mayTick(line.state);
    return {
      ...line,
      ticked: ticking ? isTicked(one) : null,
      ...(changed.get(line.id) === one.version ? { problem: tp("prices.changed") } : {}),
      way: hidden ? null : wayOf(line.state),
    };
  };
  const lines = placed.map((price) => ({ price, view: viewOf(price) }));
  const ticked = lines.filter((one) => one.view.ticked === true);
  // What's ticked or open stays in view whatever is typed: the amounts to confirm are always read.
  const long = prices.length > LONG;
  const shown = long
    ? lines.filter((one) => matches(one.view.title, typed) || one.view.ticked === true || one.view.id === open?.id)
    : lines;
  const tickable = shown.filter((one) => one.view.ticked !== null);
  const form = !hidden && open && lines.some((one) => one.view.id === open.id) ? open : null;
  const full = ticked.length === MOST_CONFIRMED;
  const versions = new Map(prices.map((one) => [one.variant.id, one.version]));
  const wordsOf = (one: Refusal | null | undefined) =>
    one && (one.sent ?? []).every((row) => versions.get(row.variant_id) === row.expected_version) ? one.words : null;

  const tick = (chosen: readonly OwnPrice[], on: boolean) => {
    clear();
    settle();
    const next = new Map(ticked.map(({ price }) => [price.variant.id, price.version]));
    for (const { variant, version } of chosen)
      if (!on) next.delete(variant.id);
      else if (next.size < MOST_CONFIRMED) next.set(variant.id, version);
    setTicks(next);
  };

  /** Sends the lines; the rows' answers in the list, or why nothing was done. */
  async function say(what: "ticked" | "line", changes: readonly PriceChange[]) {
    if (flying.current || changes.length === 0) return null;
    flying.current = true;
    setBusy(what);
    clear();
    try {
      const answer = await confirmBranchPrices(
        send,
        // The branch is in the path, so it's in the fingerprint too: another branch, another command.
        command.key(JSON.stringify({ branchId, changes })),
        branchId,
        changes,
      );
      command.settle();
      const titles = new Map(prices.map((one) => [one.variant.id, one.variant.title]));
      applyResults(client, branchId, answer.data.results);
      const refused = answer.data.results.filter((one) => one.refused !== undefined);
      setChanged(new Map(refused.flatMap((one) => (one.price ? [[one.variantId, one.price.version]] : []))));
      for (const key of ["prices", "dashboard"])
        void client.invalidateQueries({ queryKey: keys.branch(branchId, key), exact: true });
      return {
        done: answer.data.results.length - refused.length,
        toCheck: refused.filter((one) => one.price !== undefined),
        gone: refused.flatMap((one) => (one.price === undefined ? [titles.get(one.variantId) ?? ""] : [])),
      };
    } catch (error) {
      command.settle(error);
      return { refusal: refusedWords(error, changes) };
    } finally {
      flying.current = false;
      setBusy(null);
    }
  }

  /** Why nothing was done, in words; and what it says of the page, read again. */
  function refusedWords(error: unknown, sent: readonly PriceChange[]): Refusal {
    const failure = failureOf(error);
    const readAgain = () => void client.invalidateQueries({ queryKey: keys.branch(branchId, "prices"), exact: true });
    switch (failure.kind) {
      case "offline":
      case "unavailable":
        // Perhaps it was done: the list says so once it's read.
        readAgain();
        return { words: tp("prices.errors.unsure"), sent };
      case "rateLimited":
        return { words: tooManyPro(failure.waitSeconds) };
      case "forbidden":
      case "missing":
        void client.invalidateQueries({ queryKey: keys.pro() });
        return { words: tp("prices.errors.forbidden") };
      default:
        // None of the branch's prices reaches buyers any more, or a line no longer stands as sent: the
        // list read again says which.
        readAgain();
        return { words: tp("prices.errors.refused") };
    }
  }

  async function confirmTicked() {
    const said = await say(
      "ticked",
      ticked.map((one) => sameAgain(one.price)),
    );
    if (said === null) return;
    if ("refusal" in said) {
      setRefusal(said.refusal);
      return;
    }
    setTicks(new Map());
    setResult(resultWords(said.done, said.toCheck.length, said.gone));
  }

  async function saveLine(one: Open) {
    const attempt = one.attempt + 1;
    const amount = francsOf(one.amount);
    const gone = one.availability === "unavailable";
    if (!gone && (amount === null || amount < 1 || amount > MOST_AMOUNT)) {
      const error =
        amount !== null && amount > MOST_AMOUNT
          ? mostWords(MOST_AMOUNT)
          : tp("prices.errors.amount", { currency: CURRENCY });
      setOpen({ ...one, error, refusal: null, attempt });
      return;
    }
    const line = { variant_id: one.id, expected_version: one.version };
    const change: PriceChange = gone
      ? { availability: "unavailable", ...line }
      : { availability: "in_stock", ...line, amount_xof: amount ?? 0 };
    const said = await say("line", [change]);
    if (said === null) return;
    if ("refusal" in said) {
      setOpen({ ...one, error: undefined, refusal: said.refusal, attempt });
      return;
    }
    const now = said.toCheck[0]?.price;
    if (now) {
      // The line above the field shows what it is now; what was typed stays, to send again or not.
      setChanged(new Map());
      const refusal = { words: tp("prices.errors.conflict") };
      setOpen({ ...one, version: now.version, error: undefined, refusal, attempt });
      return;
    }
    setOpen(null);
    setTicks((kept) => new Map([...kept].filter(([id]) => id !== one.id)));
    setResult(said.done > 0 ? doneWords([change]) : resultWords(0, 0, said.gone));
  }

  const priced = form ? prices.find((line) => line.variant.id === form.id)?.last !== undefined : false;
  const stale = !online || read.isError;
  const every = full || tickable.every((one) => one.view.ticked === true);
  return (
    <Prices
      header={header}
      lines={shown.map((one) => one.view)}
      none={prices.length === 0}
      find={long ? { value: typed, onChange: setTyped } : null}
      all={
        !hidden && tickable.length > 1
          ? {
              checked: every,
              onToggle: () => {
                // What fifty can't hold is what buyers see for longest.
                const chosen = new Map(tickable.map(({ price }) => [price.variant.id, price]));
                const ids = byNeed([...chosen.values()], now);
                tick(
                  ids.flatMap((id) => chosen.get(id) ?? []),
                  !every,
                );
              },
            }
          : null
      }
      most={full && lines.some((one) => one.view.ticked === false) ? MOST_CONFIRMED : null}
      form={
        form
          ? {
              id: form.id,
              amount: form.amount,
              onAmount: (amount) => {
                setOpen({ ...form, amount, error: undefined });
              },
              amountError: form.error,
              attempt: form.attempt,
              availability: form.availability,
              onAvailability: priced
                ? (availability) => {
                    setOpen({ ...form, availability, error: undefined });
                  }
                : undefined,
              refusal: wordsOf(form.refusal),
              busy: busy === "line",
              onSave: () => void saveLine(form),
              onCancel: () => {
                setOpen(null);
              },
            }
          : null
      }
      onTick={(id) => {
        const one = lines.find((line) => line.view.id === id);
        if (one) tick([one.price], one.view.ticked !== true);
      }}
      onWay={(id, way) => {
        if (way === "products") {
          router.push(PRODUCTS);
          return;
        }
        const one = prices.find((line) => line.variant.id === id);
        if (!one) return;
        clear();
        settle();
        setOpen({
          id,
          version: one.version,
          amount: one.last ? grouped(one.last.amount) : "",
          availability: one.last?.availability ?? "in_stock",
          attempt: 0,
        });
      }}
      onProducts={() => {
        router.push(PRODUCTS);
      }}
      hidden={list.hidden ? hiddenTitle(list.hidden) : null}
      confirm={{
        label: confirmWord(ticked.length),
        count: ticked.length,
        onPress: () => void confirmTicked(),
        busy: busy === "ticked",
      }}
      result={result}
      refusal={wordsOf(refusal)}
      stale={stale ? { refreshedAt: read.data?.at ?? null, onRetry: () => void read.refetch() } : null}
      offline={!online}
    />
  );
}
