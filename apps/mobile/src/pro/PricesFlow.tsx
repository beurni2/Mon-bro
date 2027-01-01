// M08 · Confirmer mes prix as a person uses it, in the Produits tab (spec §6; cat §9.2;
// docs/plans/stage-3-shop-prices.md): the active branch's price list (`listBranchPrices`), read again
// each time the page shows and kept for reading offline, and what the person says of the lines they
// chose (`confirmBranchPrices`).
// - Only someone who may confirm this branch's prices (`confirm_prices`) opens it; anyone else reads
//   F11's refusal. The server decides again (T20). Another branch chosen is another page: nothing ticked
//   or typed for one goes to the other.
// - Every line that confirming again settles is ticked as the page opens (ADR-108), but for a price of more
//   than seven days, which the shop ticks itself (FQ172), and those unticked or confirmed the same day, which
//   the app remembers while it runs. A tick holds for the line as it was read: once its price changes under the person's eyes, a colleague's or the server's, the tick is gone
//   (T2). Only the lines the list holds go: what a search leaves out doesn't, and the button counts the
//   rest. A line opened for its price goes at the version it was opened at: one changed meanwhile is
//   refused by the server, never written over.
// - Whether a price still counts is judged by the server's time, moved on by the phone's clock between
//   reads (`useServerNow`, T1): a line says « Prix expiré » from its last instant while the page is open.
// - Each send is one command: the same lines under the same key until the server has answered (T54), so
//   a retry after a lost answer is never a second confirmation. Each row is answered on its own: a
//   refused one shows as it is now, and the others stand. After no answer the list is read again: once it
//   says what was sent, that's the outcome; once a line has moved otherwise, « Pas de réponse » goes.
// - The lines keep the place they had when the page showed: nothing moves under the finger. After a
//   confirmation, those still ticked, past fifty or left out by a search, come to the top, where the next
//   press confirms what's in sight. The tab keeps the page, so each visit, and each new day, places them again and forgets what the
//   last confirmation did.
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useIsFocused, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";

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
import { changeKept } from "../api/query.ts";
import { tp } from "../copy/index.ts";
import { matches } from "../prefs/search.ts";
import { useServerNow } from "../requests/CompareFlow.tsx";
import { Prices, type PriceLineView } from "../screens/Prices.tsx";
import { ProWaiting } from "../screens/Pro.tsx";
import { LONG } from "../screens/Products.tsx";
import { priceOf } from "./amounts.ts";
import { useProContext, type ProContextState } from "./context.tsx";
import { Denied } from "./DeniedFlow.tsx";
import { useReadOnReturn } from "./fresh.ts";
import { useProHeader } from "./header.tsx";
import { failureOf, HOME as PRODUCTS, staleOf, stopOf, tooManyPro, useGate, useLost } from "./ProductsFlow.tsx";
import {
  byNeed,
  confirmWord,
  hiddenTitle,
  mayTick,
  preselected,
  priceLineOf,
  resultWords,
  sameAgain,
  sameBranchDay,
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
 * A line read since at a later version stays (a retry's answer can be older than the last read). */
export function applyResults(client: QueryClient, branchId: string, results: readonly PriceResult[]) {
  changeKept<PriceList>(client, keys.branch(branchId, "prices"), (kept) => {
    const said = new Map(results.map((one) => [one.variantId, one]));
    const items = kept.data.items.flatMap((line) => {
      const one = said.get(line.variant.id);
      if (one === undefined) return [line];
      if (one.price === undefined) return [];
      return [one.price.version < line.version ? line : one.price];
    });
    return { ...kept, data: { ...kept.data, items } };
  });
}

/** Why nothing was done, in words. When nobody knows whether it was, `sent` is what went: the words
 * stand only as long as every line sent is still at its version. */
type Refusal = { words: string; sent?: readonly PriceChange[] };

/** What was sent, as the outcome says it once it stands. */
const doneWords = (sent: readonly PriceChange[]) =>
  sent.some((row) => row.availability === "unavailable") ? tp("prices.noted") : resultWords(sent.length, 0, []);

/** Whether the list says all that was sent, written since. */
export const standsIn = (prices: readonly OwnPrice[], sent: readonly PriceChange[]) =>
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
  /** Each line's price as the page first showed it: one that changed since is for the person to tick. */
  shown: ReadonlyMap<string, string>;
};

type Decided = ReadonlyMap<string, number>;
/** What was unticked or confirmed at each branch, and when: kept in memory alone, for the page opened
 * again the same day; gone at sign-out with the rest of the cache. */
type Remembered = { since: number; decided: Decided };
const rememberedKey = (branchId: string) => keys.branch(branchId, "decided-prices");
const NONE: Decided = new Map();
const worth = (one: OwnPrice) => `${String(one.last?.amount)} ${String(one.last?.availability)}`;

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
  /** The lines unticked by hand or confirmed today, each at that version: nothing ticks them again before tomorrow. */
  const [decided, setDecided] = useState<Decided>(NONE);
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
      setVisit({
        since: now,
        order: byNeed(list.items, now),
        from: read.dataUpdatedAt,
        settled: false,
        shown: new Map(list.items.map((one) => [one.variant.id, worth(one)])),
      });
      setLeft(false);
      clear();
      const kept = visit === null ? client.getQueryData<Remembered>(rememberedKey(branchId)) : undefined;
      const before = newDay ? NONE : kept && sameBranchDay(kept.since, now) ? kept.decided : decided;
      if (before !== decided) setDecided(before);
      setTicks(preselected(list.items, before, now));
    } else if (!visit.settled && visit.from !== read.dataUpdatedAt) {
      setVisit({ ...visit, order: byNeed(list.items, now), settled: true });
      const moved = list.items.filter((one) => (visit.shown.get(one.variant.id) ?? worth(one)) !== worth(one));
      const kept = new Map([...decided, ...moved.map((one) => [one.variant.id, one.version] as const)]);
      setTicks(preselected(list.items, kept, now));
      if (moved.length > 0) {
        setDecided(kept);
        setChanged(new Map(moved.map((one) => [one.variant.id, one.version])));
      }
    }
  }
  // A send whose answer never came, and the list read since says it's done.
  for (const { sent } of [refusal, open?.refusal].filter((one) => one != null))
    if (sent && standsIn(prices, sent)) {
      setRefusal(null);
      setOpen((was) => (was?.refusal?.sent === sent ? null : was));
      setResult(doneWords(sent));
      const done = new Set(sent.map((row) => row.variant_id));
      const kept = new Map([
        ...decided,
        ...prices.filter((one) => done.has(one.variant.id)).map((one) => [one.variant.id, one.version] as const),
      ]);
      setDecided(kept);
    }
  const since = visit?.since;
  useEffect(() => {
    if (since !== undefined) client.setQueryData<Remembered>(rememberedKey(branchId), { since, decided });
  }, [client, branchId, since, decided]);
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
  const hidden = list.hidden !== undefined;
  const isTicked = (one: OwnPrice) => ticks.get(one.variant.id) === one.version;
  const viewOf = (one: OwnPrice): PriceLineView => {
    const line = priceLineOf(one, now, hidden);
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
  // The line open stays in view whatever is typed.
  const long = prices.length > LONG;
  const shown = long ? lines.filter((one) => matches(one.view.title, typed) || one.view.id === open?.id) : lines;
  // What a search leaves out isn't confirmed.
  const toSend = shown.filter((one) => one.view.ticked === true);
  const form = !hidden && open && lines.some((one) => one.view.id === open.id) ? open : null;
  const full = ticked.length === MOST_CONFIRMED;
  const versions = new Map(prices.map((one) => [one.variant.id, one.version]));
  const wordsOf = (one: Refusal | null | undefined) =>
    one && (one.sent ?? []).every((row) => versions.get(row.variant_id) === row.expected_version) ? one.words : null;

  const tick = (chosen: readonly OwnPrice[], on: boolean) => {
    clear();
    settle();
    const next = new Map(ticked.map(({ price }) => [price.variant.id, price.version]));
    const kept = new Map(decided);
    for (const { variant, version } of chosen)
      if (!on) {
        next.delete(variant.id);
        kept.set(variant.id, version);
      } else if (next.size < MOST_CONFIRMED) {
        next.set(variant.id, version);
        kept.delete(variant.id);
      }
    setTicks(next);
    setDecided(kept);
  };

  /** Sends the lines; the rows' answers in the list, or why nothing was done. */
  async function say(what: "ticked" | "line", changes: readonly PriceChange[]) {
    if (flying.current || changes.length === 0) return null;
    flying.current = true;
    setBusy(what);
    clear();
    settle();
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
      setDecided(
        (was) =>
          new Map([
            ...was,
            ...answer.data.results.flatMap((one) => (one.price ? [[one.variantId, one.price.version] as const] : [])),
          ]),
      );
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
      toSend.map((one) => sameAgain(one.price)),
    );
    if (said === null) return;
    if ("refusal" in said) {
      setRefusal(said.refusal);
      return;
    }
    const sent = new Set(toSend.map(({ price }) => price.variant.id));
    // What fifty couldn't hold, or a search left out, is next: at the top, so the next press confirms what's in sight.
    const next = preselected(
      prices.filter((one) => !sent.has(one.variant.id)),
      decided,
      now,
      ticks,
    );
    setTicks(next);
    setVisit((was) => was && { ...was, order: [...next.keys(), ...was.order.filter((id) => !next.has(id))] });
    setResult(resultWords(said.done, said.toCheck.length, said.gone));
  }

  async function saveLine(one: Open) {
    const attempt = one.attempt + 1;
    const typed = priceOf(one.amount);
    const gone = one.availability === "unavailable";
    if (!gone && "error" in typed) {
      setOpen({ ...one, error: typed.error, refusal: null, attempt });
      return;
    }
    const line = { variant_id: one.id, expected_version: one.version };
    const change: PriceChange =
      gone || "error" in typed
        ? { availability: "unavailable", ...line }
        : { availability: "in_stock", ...line, amount_xof: typed.amount };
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
  const stale = staleOf(read.data?.at ?? null, online, [read], () => void read.refetch());
  return (
    <Prices
      header={header}
      lines={shown.map((one) => one.view)}
      none={prices.length === 0}
      find={long ? { value: typed, onChange: setTyped } : null}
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
          router.dismissTo(PRODUCTS);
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
        router.dismissTo(PRODUCTS);
      }}
      hidden={list.hidden ? hiddenTitle(list.hidden) : null}
      confirm={{
        label: confirmWord(toSend.length),
        count: toSend.length,
        onPress: () => void confirmTicked(),
        busy: busy === "ticked",
      }}
      result={result}
      refusal={wordsOf(refusal)}
      stale={stale}
      offline={!online}
    />
  );
}
