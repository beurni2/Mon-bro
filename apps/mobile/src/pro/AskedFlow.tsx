// M09 · Prix demandés as a person uses it, in the Demandes tab (Stage 3, slice 6; spec §6; T1, T2, T11, T20,
// T54, T65, A07; docs/plans/stage-3-answer-price.md), for a role holding `confirm_prices`:
// - `useAskedRows`: Demandes' section, one row a pack, read again each time the tab shows;
// - `AskedFlow`: one pack's page, its buyers answered one at a time, the first who asked first. The page
//   holds on to its buyer: whatever a new read says, a typed price never goes to somebody else. The answer
//   is for them alone and publishes nothing (T11);
// - `PublishFlow`: the same pack's price for everyone, M08's confirmation of one line (`confirmBranchPrices`):
//   a second command, on a page of its own, that starts from the shop's last price and never from the
//   private amount.
// Each send is one command: the same body under the same key until the server has answered it (T54). After no
// answer the row is read again, and once it says what was sent, that's the outcome. Who still waits and which
// answer holds are judged by the server's time (`useServerNow`, T1). Nothing here is kept on the phone.
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Redirect, useIsFocused, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import {
  answerAsker,
  askedPackQuery,
  askedPacksQuery,
  takeBackAnswer,
  type AskedPack,
  type GivenAnswer,
} from "../api/branch-inquiries.ts";
import { useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { confirmBranchPrices, type OwnPrice, type PriceChange } from "../api/prices.ts";
import { changeKept, retryable } from "../api/query.ts";
import { tp } from "../copy/index.ts";
import { useServerNow } from "../requests/CompareFlow.tsx";
import { AskedPrice, PublishPrice, type AskedNotice, type TurnView } from "../screens/AskedPrices.tsx";
import { ProWaiting } from "../screens/Pro.tsx";
import { priceOf } from "./amounts.ts";
import {
  answeredOf,
  askedRowsOf,
  askerLineOf,
  changedPriceOf,
  endsOf,
  heldBy,
  minesOf,
  retailOf,
  sentLineOf,
  turnsOf,
  without,
  type AskedRow,
} from "./askedWords.ts";
import { useProContext, type ProContextState } from "./context.tsx";
import { useReadOnReturn } from "./fresh.ts";
import { useProHeader } from "./header.tsx";
import { LEADS, PUBLISH } from "./leadRoutes.ts";
import { applyResults, standsIn } from "./PricesFlow.tsx";
import { failureOf, stopOf, tooManyPro, useGate, useLost, useOpenedFor } from "./ProductsFlow.tsx";
import { grouped } from "./catalogWords.ts";
import { shortCardOf } from "./leadWords.ts";
import { mayConfirmPrices } from "./words.ts";

type OnePack = { pack: AskedPack | null; serverTime: string };

/** Demandes' section; `rows` null until they're read. */
export function useAskedRows(branchId: string, allowed: boolean) {
  const send = useApi();
  const query = useQuery({
    queryKey: keys.branch(branchId, "asked"),
    queryFn: askedPacksQuery(send, branchId),
    enabled: branchId !== "" && allowed,
  });
  useLost(query.error);
  useReadOnReturn(branchId, "asked", allowed);
  const packs = query.data?.data.items ?? [];
  const now = useServerNow(query.data?.data.serverTime, query.dataUpdatedAt, endsOf(packs));
  const rows: AskedRow[] | null = !allowed ? [] : query.data ? askedRowsOf(packs, now) : null;
  return { query, rows };
}

/** One pack's page or its publishing: for someone who may confirm this branch's prices (T20), at the branch it
 * was opened at; anyone else goes back to Demandes, which says why. */
function useOpened(testID: string) {
  const context = useProContext();
  const gate = useGate(context, testID);
  const { id = "" } = useLocalSearchParams<{ id?: string }>();
  const active = context.active;
  const branchId = active?.branch.id ?? "";
  const opened = useOpenedFor(branchId);
  const here = active !== null && mayConfirmPrices(active) && opened === branchId && id !== "";
  return { context, gate, id, branchId, here };
}

export function AskedFlow() {
  const { context, gate, id, branchId, here } = useOpened("asked-waiting");
  if (gate) return gate;
  if (!here) return <Redirect href={LEADS} />;
  return <AskedPackPage key={`${branchId} ${id}`} context={context} branchId={branchId} variantId={id} />;
}

export function PublishFlow() {
  const { context, gate, id, branchId, here } = useOpened("publish-waiting");
  if (gate) return gate;
  if (!here) return <Redirect href={LEADS} />;
  return <PublishPage key={`${branchId} ${id}`} context={context} branchId={branchId} variantId={id} />;
}

/** One pack as the branch reads it, and the server's time now. */
function useAskedPack(branchId: string, variantId: string) {
  const send = useApi();
  const query = useQuery({
    queryKey: keys.branch(branchId, "asked", variantId),
    queryFn: askedPackQuery(send, branchId, variantId),
  });
  useLost(query.error);
  useReadOnReturn(branchId, "asked", true, false, variantId);
  const pack = query.data?.data.pack ?? null;
  const now = useServerNow(query.data?.data.serverTime, query.dataUpdatedAt, pack ? endsOf([pack]) : []);
  return { query, pack, now };
}

/** The row in the copy kept, as an answer of the server's says it is now. */
function change(client: QueryClient, branchId: string, variantId: string, to: (pack: AskedPack) => AskedPack) {
  changeKept<OnePack>(client, keys.branch(branchId, "asked", variantId), (kept) =>
    kept.data.pack ? { ...kept, data: { ...kept.data, pack: to(kept.data.pack) } } : kept,
  );
}
const withAnswer =
  (inquiryId: string, answer: GivenAnswer) =>
  (pack: AskedPack): AskedPack => ({
    ...pack,
    askers: pack.askers.map((one) =>
      one.id === inquiryId && (one.answer?.version ?? 0) <= answer.version ? { ...one, answer } : one,
    ),
  });

/** The branch's prices asked for, one pack's and Accueil's counts, read again after a command. */
function readAgain(client: QueryClient, branchId: string) {
  void client.invalidateQueries({ queryKey: keys.branch(branchId, "asked") });
  void client.invalidateQueries({ queryKey: keys.branch(branchId, "dashboard"), exact: true });
}

/** A send whose answer never came: the buyer it was about, the version it was sent at, and the price sent
 * (null: the answer taken back). */
type Unsure = { id: string; version: number; amount: number | null };

function AskedPackPage({
  context,
  branchId,
  variantId,
}: {
  context: ProContextState;
  branchId: string;
  variantId: string;
}) {
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const command = useCommand();
  const { query, pack: read, now } = useAskedPack(branchId, variantId);
  /** The buyer the page is about: the first who waits, then whoever « Répondre au client suivant » gives. */
  const [turn, setTurn] = useState<{ id: string; moved: boolean } | null>(null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState<AskedNotice | null>(null);
  const [unsure, setUnsure] = useState<Unsure | null>(null);
  /** The buyers the server said no longer wait, whatever the row read before says: they count no more. */
  const [over, setOver] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<"answer" | "takeBack" | null>(null);
  const flying = useRef(false);

  const pack = read ? without(read, over) : null;
  const waiting = pack ? turnsOf(pack, now) : [];
  if (turn === null && waiting[0]) setTurn({ id: waiting[0].id, moved: false });
  const asker = pack?.askers.find((one) => one.id === turn?.id) ?? null;
  const held = asker ? heldBy(asker, now) : null;
  // The row read since says how a send without an answer ended: it stands, or somebody else's does.
  const sentTo = unsure ? pack?.askers.find((one) => one.id === unsure.id) : undefined;
  if (unsure && sentTo && (sentTo.answer?.version ?? 0) > unsure.version) {
    const stands = heldBy(sentTo, now)?.amount ?? null;
    setUnsure(null);
    if (stands !== unsure.amount) setNotice({ words: tp("asked.errors.changed"), critical: true });
    else setNotice(unsure.amount === null ? { words: tp("asked.takenBack"), critical: false } : null);
  }

  if (!query.data)
    return <ProWaiting header={header} testID="asked-waiting" stopped={stopOf(query, () => void query.refetch())} />;

  const goTo = (next: { id: string; moved: boolean }) => {
    setTurn(next);
    setTyped("");
    setError(undefined);
    setNotice(null);
    setUnsure(null);
  };

  /** One command on its way at a time: a second press before the page redraws sends nothing. What it came to:
   * done, or nobody knows (`unsure`), or refused, or not sent. */
  async function run(
    what: "answer" | "takeBack",
    id: string,
    act: () => Promise<GivenAnswer>,
  ): Promise<"done" | "unsure" | null> {
    if (flying.current) return null;
    flying.current = true;
    setBusy(what);
    setNotice(null);
    // What's sent now is what the page follows: an earlier send that arrives late is somebody's change.
    setUnsure(null);
    try {
      const answer = await act();
      command.settle();
      change(client, branchId, variantId, withAnswer(id, answer));
      return "done";
    } catch (thrown) {
      command.settle(thrown);
      setNotice(refusedWords(thrown, what, id));
      return retryable(thrown) ? "unsure" : null;
    } finally {
      flying.current = false;
      setBusy(null);
      readAgain(client, branchId);
    }
  }

  /** Why nothing was done, in words. */
  function refusedWords(thrown: unknown, what: "answer" | "takeBack", id: string): AskedNotice | null {
    const failure = failureOf(thrown);
    switch (failure.kind) {
      case "offline":
      case "unavailable":
        return { words: tp(what === "answer" ? "asked.errors.unsure" : "asked.errors.unsureBack"), critical: true };
      case "rateLimited":
        return { words: tooManyPro(failure.waitSeconds), critical: true };
      case "stateConflict":
      case "missing":
        // An answer already taken back or replaced: the row read again says which.
        if (what === "takeBack") return { words: tp("asked.errors.changed"), critical: true };
        // Their 24 hours are over, or the product is no longer this branch's to answer for: the page says
        // they no longer wait.
        setOver((was) => new Set([...was, id]));
        return null;
      case "forbidden":
        void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
        return { words: tp("asked.errors.forbidden"), critical: true };
      default:
        return { words: tp("asked.errors.changed"), critical: true };
    }
  }

  async function answer() {
    if (!asker) return;
    const price = priceOf(typed);
    setAttempt((was) => was + 1);
    if ("error" in price) {
      setError(price.error);
      return;
    }
    setError(undefined);
    const { id } = asker;
    const version = asker.answer?.version ?? 0;
    const { amount } = price;
    const said = await run("answer", id, () =>
      answerAsker(send, command.key(JSON.stringify({ branchId, id, amount, version })), branchId, id, amount, version),
    );
    if (said === "done") setTyped("");
    if (said === "unsure") setUnsure({ id, version, amount });
  }

  async function takeBack(id: string) {
    const given = pack?.askers.find((one) => one.id === id)?.answer;
    if (!given) return;
    const said = await run("takeBack", id, () =>
      takeBackAnswer(
        send,
        command.key(JSON.stringify({ branchId, back: given.id, version: given.version })),
        branchId,
        given,
      ),
    );
    if (said === "unsure") setUnsure({ id, version: given.version, amount: null });
    if (said !== "done") return;
    // The page stays with its buyer: a price typed for them outlives another's answer taken back.
    if (id === turn?.id) goTo({ id, moved: true });
    setNotice({ words: tp("asked.takenBack"), critical: false });
  }

  const next = waiting.find((one) => one.id !== asker?.id);
  const answered = pack ? answeredOf(pack, now) : [];
  const nobody = pack === null || (waiting.length === 0 && answered.length === 0);
  const turnView = (): TurnView | null => {
    if (turn === null) return null;
    if (held) return { kind: "sent", line: sentLineOf(held) };
    if (pack && asker && waiting.includes(asker))
      return {
        kind: "waiting",
        id: asker.id,
        line: askerLineOf(pack, asker, now),
        field: {
          value: typed,
          onChange: (text) => {
            setTyped(text);
            setError(undefined);
          },
          error,
          attempt,
        },
        moved: turn.moved,
      };
    return { kind: "over" };
  };
  const view = nobody ? null : turnView();
  const stale = !online || query.isError;
  return (
    <AskedPrice
      header={header}
      card={pack && !nobody ? shortCardOf(pack.variant) : null}
      turn={view}
      onNext={
        // Once their answer is taken back, a buyer the shop leaves there keeps nobody else waiting.
        next && (view?.kind !== "waiting" || asker?.answer)
          ? () => {
              goTo({ id: next.id, moved: true });
            }
          : null
      }
      mine={pack ? minesOf(pack, held ? (asker?.id ?? null) : null, now) : []}
      retail={pack && !nobody ? retailOf(pack.price, now) : null}
      notice={notice}
      busy={busy}
      onAnswer={() => void answer()}
      onTakeBack={(id) => {
        const from = id ?? asker?.id;
        if (from !== undefined) void takeBack(from);
      }}
      onPublish={() => {
        router.push({ pathname: PUBLISH, params: { id: variantId } });
      }}
      onList={() => {
        if (router.canGoBack()) router.back();
        else router.replace(LEADS);
      }}
      stale={stale ? { refreshedAt: query.data.at, onRetry: () => void query.refetch() } : null}
      offline={!online}
    />
  );
}

/** What's being published: the line as it was opened, or as the server last said it is. */
type Draft = { version: number; amount: string; error?: string | undefined; attempt: number };

function PublishPage({
  context,
  branchId,
  variantId,
}: {
  context: ProContextState;
  branchId: string;
  variantId: string;
}) {
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const command = useCommand();
  const navigation = useNavigation();
  const focused = useIsFocused();
  const { query, pack: read, now } = useAskedPack(branchId, variantId);
  /** The pack as last read: the last buyer gone, a price being typed for everyone still has its product. */
  const [pack, setPack] = useState<AskedPack | null>(null);
  if (read && read !== pack) setPack(read);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [notice, setNotice] = useState<AskedNotice | null>(null);
  const [unsure, setUnsure] = useState<PriceChange | null>(null);
  /** Published: the page closes, as soon as it's the one shown. */
  const [sent, setSent] = useState(false);
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState(false);
  const flying = useRef(false);
  const price = pack?.price ?? null;
  if (draft === null && price)
    setDraft({ version: price.version, amount: price.last ? grouped(price.last.amount) : "", attempt: 0 });

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace(LEADS);
  };
  // Its answer came, or the line read since says it's done. Gone from the page meanwhile, or on another tab,
  // nothing moves under the person: the page closes when they come back to it.
  const done = sent || (unsure !== null && price !== null && standsIn([price], [unsure]));
  const shown = price ? retailOf(price, now) : null;
  const said = shown && shown !== "publish" ? shown.shown.spoken : null;
  const left = useRef(false);
  useEffect(() => {
    if (!done || !focused || left.current) return;
    left.current = true;
    if (said !== null) AccessibilityInfo.announceForAccessibility(said);
    // The tab's own pages: coming back to the tab, the router still answers for the one left.
    if (navigation.canGoBack()) navigation.goBack();
    else router.replace(LEADS);
  }, [done, focused, said, navigation, router]);

  if (!query.data)
    return <ProWaiting header={header} testID="publish-waiting" stopped={stopOf(query, () => void query.refetch())} />;
  // Nobody asks for it any more: the price is given in Boutique, with the others.
  if (!pack || !draft) return <Redirect href={LEADS} />;

  async function publish(one: Draft) {
    const attempt = one.attempt + 1;
    const typed = priceOf(one.amount);
    if ("error" in typed) {
      setDraft({ ...one, error: typed.error, attempt });
      return;
    }
    if (flying.current) return;
    flying.current = true;
    setBusy(true);
    setNotice(null);
    setUnsure(null);
    setDraft({ ...one, error: undefined, attempt });
    const row: PriceChange = {
      availability: "in_stock",
      variant_id: variantId,
      expected_version: one.version,
      amount_xof: typed.amount,
    };
    try {
      const { data } = await confirmBranchPrices(send, command.key(JSON.stringify({ branchId, row })), branchId, [row]);
      command.settle();
      applyResults(client, branchId, data.results);
      const [result] = data.results;
      const line: OwnPrice | undefined = result?.price;
      if (line) {
        change(client, branchId, variantId, (was) => ({ ...was, price: line }));
        setPack((was) => (was ? { ...was, price: line } : was));
      }
      // Confirmed, or already at this price by somebody else.
      if (result?.refused === undefined || (line && standsIn([line], [row]))) {
        setSent(true);
      } else if (line) {
        setDraft({ ...one, version: line.version, error: undefined, attempt });
        setNotice({ ...changedPriceOf(line), critical: true });
      } else {
        setGone(true);
        setNotice({ words: tp("prices.gone", { title: pack?.variant.title ?? "" }), critical: true });
      }
    } catch (thrown) {
      command.settle(thrown);
      const failure = failureOf(thrown);
      if (failure.kind === "offline" || failure.kind === "unavailable") setUnsure(row);
      if (failure.kind === "forbidden" || failure.kind === "missing")
        void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      setNotice({ words: refusal(failure), critical: true });
    } finally {
      flying.current = false;
      setBusy(false);
      void client.invalidateQueries({ queryKey: keys.branch(branchId, "prices"), exact: true });
      readAgain(client, branchId);
    }
  }

  return (
    <PublishPrice
      header={header}
      card={shortCardOf(pack.variant)}
      field={{
        value: draft.amount,
        onChange: (amount) => {
          setDraft({ ...draft, amount, error: undefined });
        },
        error: draft.error,
        attempt: draft.attempt,
      }}
      notice={notice}
      busy={busy}
      gone={gone}
      onPublish={() => void publish(draft)}
      onCancel={leave}
      offline={!online}
    />
  );
}

/** Why nothing was published, in words. */
const refusal = (failure: ReturnType<typeof failureOf>): string => {
  switch (failure.kind) {
    case "offline":
    case "unavailable":
      return tp("asked.errors.publishUnsure");
    case "rateLimited":
      return tooManyPro(failure.waitSeconds);
    case "forbidden":
    case "missing":
      return tp("prices.errors.forbidden");
    default:
      return tp("asked.errors.publishRefused");
  }
};
