// M11 · Stock de la boutique as a person uses it, in the Boutique tab (spec §9, §18;
// docs/plans/stage-1-app-pro-catalog-stock.md, docs/plans/simple-count.md): the products the active
// branch sells (Mes produits' `listBranchProducts`), each with its numbers (`listBranchStock`) or « pas
// encore compté », a line's history (`listStockMovements`), a count and a discrepancy
// (`recordStockMovement`). A product is added in Mes produits, never here: what's listed is counted.
// - Only a person who may move this branch's stock (`adjust_stock`: the owner, a manager) opens it;
//   anyone else sees F11 · Accès au stock refusé, as handoff 2 draws it ("Le stock peut être consulté
//   et géré par un responsable disposant du droit d'inventaire"). The server decides again (T20).
// - A count or a discrepancy belongs to the branch it opened for: another branch chosen meanwhile
//   closes it, and its key's fingerprint names the branch, so nothing typed for one branch is ever
//   sent for another (T20).
// - A line is a variant in one condition (ADR-052): a branch may hold a variant new and used, each
//   its own line, history and moves, named "Neuf" or "D’occasion". The routes name both (`variant`,
//   `condition`; left out, new, as every Stage 1 link and the contract's default), and every read,
//   move and cache key names the condition. A product not counted yet is counted in the condition Mes
//   produits holds it in; sold in both, it's there twice, and so here.
// - A count starts from its line read afresh when it opens (`lineQuery`, by variant and condition),
//   never from a copy kept on the phone, and sends that line's version (0 for an article not yet in the
//   branch's stock), so it never overwrites a movement it didn't see (T22): on VERSION_CONFLICT the
//   line is read again and shown with the number typed, for the person to confirm. Each move has
//   its key, the same for every retry of the same move (T54); a retry sends what the screen shows.
// - A discrepancy takes the units found missing: stock on hand less what's really there, which must
//   be below stock on hand, with what happened (spec §9, physical exceptions). STOCK_CONFLICT says
//   what the answer gives it can take (free stock, then stock on hand once the api lane's slice 5
//   part 2 lets it leave reservations without their units); STATE_CONFLICT, that the reference is no longer active, or, when
//   Studio merged it, the reference it became (`successorOf`, through `getVariant`'s `merged_into`),
//   with a way to it: its stock moved there with the merge, so nothing is sent again for it.
// Offline, the products, the lines and their history read from the phone with the time of their last
// answer (T52), and the moves wait: nothing is queued.
import { useInfiniteQuery, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import {
  lineQuery,
  movementsQuery,
  recordMovement,
  stockQuery,
  variantQuery,
  type LineCondition,
  type MovementCreate,
  type MovementPage,
  type OwnLine,
  type OwnMovement,
} from "../api/catalog.ts";
import { useCommand } from "../api/commands.ts";
import type { Failure } from "../api/failures.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import type { OwnProduct } from "../api/products.ts";
import { FailureError, type Fetched } from "../api/query.ts";
import type { Send } from "../api/session.ts";
import { tp } from "../copy/index.ts";
import { ProWaiting } from "../screens/Pro.tsx";
import type { Stopped } from "../screens/Register.tsx";
import {
  StockCount,
  StockGap,
  StockHistory,
  StockList,
  type OlderMovements,
  type StockCounts,
  type StockLineItem,
} from "../screens/Stock.tsx";
import {
  grouped,
  movementUnits,
  movementWord,
  promisedUnits,
  recordedBy,
  settleFirst,
  unitsWord,
} from "./catalogWords.ts";
import { conditionWord } from "./productWords.ts";
import { earliest, HOME as PRODUCTS, staleOf, useProducts } from "./ProductsFlow.tsx";
import { useProContext, type BranchAccess, type ProContextState } from "./context.tsx";
import { Denied } from "./DeniedFlow.tsx";
import { useReadOnReturn } from "./fresh.ts";
import { useProHeader } from "./header.tsx";
import { shopPlace } from "./place.ts";
import { hasCapability } from "./words.ts";

const failureOf = (error: unknown): Failure =>
  error instanceof FailureError ? error.failure : { kind: "unavailable" };
const stopKind = (error: unknown) => (failureOf(error).kind === "offline" ? "offline" : "unavailable");

/** Why a read isn't there yet, if it has stopped: its failure, or the phone offline (TanStack
 * pauses a read while the phone is offline, with no error). Null while it's still coming. */
function stopOf(query: { error: unknown; fetchStatus: string }, retry: () => void): Stopped | null {
  if (query.error) return { kind: stopKind(query.error), retry };
  if (query.fetchStatus === "paused") return { kind: "offline", retry };
  return null;
}

/** A read refused because the right or the branch is gone: Espace Pro's context is read again, so
 * the gate shows F11 or another branch once it has, instead of "Réessayer" for ever. */
function useLost(error: unknown) {
  const client = useQueryClient();
  const kind = error ? failureOf(error).kind : null;
  const lost = kind === "forbidden" || kind === "missing";
  useEffect(() => {
    // One re-read for the screen's reads refused together (`cancelRefetch: false` joins one already
    // under way instead of starting another).
    if (lost) void client.invalidateQueries({ queryKey: keys.pro(), exact: true }, { cancelRefetch: false });
  }, [lost, client]);
}

/** The server's now, as the dates need it: the latest answer's time, else the phone's. */
const nowOf = (...times: (string | null | undefined)[]) =>
  times
    .filter((one): one is string => typeof one === "string")
    .sort()
    .at(-1) ?? new Date().toISOString();

/** How many promised units a count typed would leave missing: those reservations and Plans d'offre
 * hold beyond it (the api lane's slice 5 part 2 records it so, spec §9's physical exceptions). */
export function shortCount(counted: string, counts: OwnLine["counts"] | null): number {
  const n = unitsOf(counted);
  return counts === null || n === null ? 0 : Math.max(promisedUnits(counts) - n, 0);
}

/** Whole units as typed ("50", "1 000"), at most the contract's million; else null. */
export function unitsOf(text: string): number | null {
  const clean = text.replace(/[\s\u00A0\u202F]/g, "");
  if (!/^\d{1,7}$/.test(clean)) return null;
  const n = Number(clean);
  return n <= 1_000_000 ? n : null;
}

/** A route's condition; left out (every Stage 1 link) or unknown, new, as the contract's default. */
export const conditionOf = (value: string | undefined): LineCondition => (value === "used" ? "used" : "new");

/** By name, then the variant, then new before used: the server's order of a branch's lines. */
type Named = { id: string; label: string; condition: LineCondition };
const byName = (a: Named, b: Named) =>
  a.label.localeCompare(b.label, "fr") ||
  (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) ||
  (a.condition === b.condition ? 0 : a.condition === "new" ? -1 : 1);
const byLine = (a: OwnLine, b: OwnLine) =>
  byName({ ...a.variant, condition: a.condition }, { ...b.variant, condition: b.condition });

/** Whether a kept line is this variant's in this condition. */
const isLine = (variantId: string, condition: LineCondition) => (one: OwnLine) =>
  one.variant.id === variantId && one.condition === condition;

/** Whether a registration is this variant's in this condition. */
const isProduct = (variantId: string, condition: LineCondition) => (one: OwnProduct) =>
  one.variant.id === variantId && one.condition === condition;

/** What M11 lists: the branch's lines, those to settle first, then its products with no line in their
 * condition yet, each by name. A product removed from Mes produits, or gone from the catalog (it takes
 * no movement), isn't to count; its line stays only while units or reservations stand on it. While the
 * products aren't read (null), the lines alone, so nothing above moves once they are. */
export function stockItems(lines: readonly OwnLine[], products: readonly OwnProduct[] | null): StockLineItem[] {
  const sold = (products ?? []).filter((one) => one.state !== "removed" && !one.archived);
  const counted = lines
    .filter(
      (line) =>
        products === null ||
        line.counts.on_hand + promisedUnits(line.counts) > 0 ||
        sold.some(isProduct(line.variant.id, line.condition)),
    )
    .map((line) => ({
      id: line.variant.id,
      label: line.variant.label,
      condition: line.condition,
      counts: line.counts,
    }));
  const toCount = sold
    .filter((one) => !lines.some(isLine(one.variant.id, one.condition)))
    .map((one) => ({ id: one.variant.id, label: one.variant.title, condition: one.condition, counts: null }));
  return [...settleFirst(counted.sort(byName)), ...toCount.sort(byName)].map((one) => ({
    ...one,
    conditionWord: conditionWord(one.condition),
  }));
}

/** Whether the active branch's role may move its stock. */
const mayMove = (active: BranchAccess | null) => active !== null && hasCapability(active.capabilities, "adjust_stock");

/** The active branch's stock list, read for a person who may move it (and kept for offline). */
function useStock(context: ProContextState) {
  const send = useApi();
  const active = context.active;
  const branchId = active?.branch.id ?? "";
  const allowed = mayMove(active);
  const stock = useQuery({
    queryKey: keys.branch(branchId, "stock"),
    queryFn: stockQuery(send, branchId),
    enabled: allowed && branchId !== "",
  });
  useLost(stock.error);
  return { active, branchId, allowed, stock };
}

/** One line read alone, afresh each time its screen opens (memory only): a count starts from it. */
function useLine(branchId: string, allowed: boolean, variantId: string, condition: LineCondition) {
  const send = useApi();
  const line = useQuery({
    queryKey: keys.branch(branchId, "stock", variantId, condition),
    queryFn: lineQuery(send, branchId, variantId, condition),
    enabled: allowed && branchId !== "" && variantId !== "",
    refetchOnMount: "always",
  });
  useLost(line.error);
  return line;
}

/** « Maison Awa · Gounghin » (place.ts). */
const placeOf = (context: ProContextState, active: BranchAccess) =>
  tp("scope", {
    business: context.merchant?.business_name ?? active.branch.name,
    branch: shopPlace(active.branch, context.pro),
  });

/** What every M11 screen shows before its own: the wait for the context, no branch, or F11. */
function useGate(context: ProContextState, allowed: boolean, testID: string): ReactNode | null {
  const header = useProHeader(context);
  const active = context.active;
  if (context.pro && !context.reading && !active) return <Redirect href="/pro/boutique" />;
  if (!active)
    return (
      <ProWaiting
        header={header}
        testID={testID}
        stopped={context.failed ? { kind: stopKind(context.failed), retry: context.retry } : null}
      />
    );
  if (!allowed) return <Denied context={context} what="stock" />;
  return null;
}

export function StockListFlow() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const online = useOnline();
  const { active, branchId, allowed, stock } = useStock(context);
  const products = useProducts(allowed ? branchId : "");
  useLost(products.error);
  useReadOnReturn(branchId, "stock", allowed);
  useReadOnReturn(branchId, "products", allowed);
  const gate = useGate(context, allowed, "stock-waiting");
  if (gate || !active) return gate;
  const retry = () => void Promise.all([stock.refetch(), products.refetch()]);
  const read = stock.data;
  const own = products.data;
  const lines = read ? stockItems(read.data.items, own ? own.data.items : null) : [];
  const ownStopped = own ? null : stopOf(products, retry);
  // With no line to show and the products not read, nothing says the shop sells nothing.
  if (!read || (!own && lines.length === 0))
    return <ProWaiting header={header} testID="stock-waiting" stopped={read ? ownStopped : stopOf(stock, retry)} />;
  const stale = staleOf(earliest(read.at, own?.at), online, own ? [stock, products] : [stock], retry);
  return (
    <StockList
      header={header}
      lines={lines}
      stale={stale}
      reading={!own && !ownStopped}
      stopped={stale || !ownStopped ? null : { ...ownStopped, nothingKept: true }}
      onLine={(id, condition, counted) => {
        router.push({
          pathname: counted ? "/pro/boutique/article" : "/pro/boutique/comptage",
          params: { variant: id, condition },
        });
      }}
      onAdd={() => {
        // Mes produits stands beneath, as when a product is added from it: its end and Back lead there,
        // then here.
        router.push(PRODUCTS);
        router.push("/pro/boutique/produits/types");
      }}
      offline={!online}
    />
  );
}

export function HistoryFlow() {
  return <History readOnly={false} />;
}

/** M11's history of a line opened from M12 / Libérée (« Consulter le mouvement de stock », slice 7c),
 * inside Ventes so Back returns to the reservation: to read, its count and discrepancy left to
 * Boutique, where the line lives. */
export function ReleasedMovementFlow() {
  return <History readOnly />;
}

function History({ readOnly }: { readOnly: boolean }) {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const online = useOnline();
  const params = useLocalSearchParams<{ variant?: string; condition?: string }>();
  const variantId = params.variant ?? "";
  const condition = conditionOf(params.condition);
  const { active, branchId, allowed, stock } = useStock(context);
  const fresh = useLine(branchId, allowed, variantId, condition);
  const movements = useQuery({
    queryKey: keys.branch(branchId, "movements", variantId, condition),
    queryFn: movementsQuery(send, branchId, variantId, condition),
    enabled: allowed && branchId !== "" && variantId !== "",
  });
  useLost(movements.error);
  const read = useMovements(branchId, variantId, condition, allowed, movements.data?.data);
  const gate = useGate(context, allowed, "stock-history-waiting");
  if (gate || !active) return gate;
  // The line as last read: alone if it has answered, else from the list kept on the phone.
  const line = fresh.data ? fresh.data.data : stock.data?.data.items.find(isLine(variantId, condition));
  if (!line) {
    if (fresh.data) return <Redirect href={readOnly ? "/pro/ventes/reservations" : "/pro/boutique/stock"} />;
    return (
      <ProWaiting header={header} testID="stock-history-waiting" stopped={stopOf(fresh, () => void fresh.refetch())} />
    );
  }
  const offline = !online;
  const refreshedAt = nowOf(fresh.data?.at, stock.data?.at);
  const movementsStopped = movements.data ? null : stopOf(movements, () => void movements.refetch());
  const stale = staleOf(
    fresh.data || stock.data ? refreshedAt : null,
    online,
    movements.data ? [fresh, movements] : [fresh],
    () => void Promise.all([fresh.refetch(), movements.refetch()]),
  );
  return (
    <StockHistory
      header={header}
      label={line.variant.label}
      condition={conditionWord(condition)}
      counts={line.counts}
      movements={
        movements.data
          ? read.items.map((movement) => ({
              id: movement.id,
              reason: movementWord(movement),
              units: movementUnits(movement),
              by: recordedBy(movement),
              at: movement.recorded_at,
              ...(movement.note ? { note: movement.note } : {}),
            }))
          : movementsStopped
            ? "unread"
            : null
      }
      older={read.more}
      now={nowOf(fresh.data?.at, stock.data?.at, movements.data?.at)}
      offline={offline}
      onCount={
        readOnly
          ? undefined
          : () => {
              router.push({ pathname: "/pro/boutique/comptage", params: { variant: variantId, condition } });
            }
      }
      onGap={
        line.counts.on_hand > 0 && !readOnly
          ? () => {
              router.push({ pathname: "/pro/boutique/ecart", params: { variant: variantId, condition } });
            }
          : undefined
      }
      stale={stale}
      stopped={stale || !movementsStopped ? null : { ...movementsStopped, nothingKept: true }}
    />
  );
}

/** A line's movements, with those older than the last fifty once asked for (« Voir les mouvements plus anciens »), a
 * page at each press, kept while the page is open and never on the phone. A movement never changes once recorded
 * (T22): a new one goes in front of those already read, which stay. Only when the last fifty no longer meet them
 * does it start again from these, rather than leave a gap. */
function useMovements(
  branchId: string,
  variantId: string,
  condition: LineCondition,
  allowed: boolean,
  latest: MovementPage | undefined,
): { items: OwnMovement[]; more: OlderMovements | undefined } {
  const send = useApi();
  const online = useOnline();
  const line = `${branchId} ${variantId} ${condition}`;
  /** The last fifty at the first press, with those recorded since in front: the older ones start where they ended. */
  const [begun, setBegun] = useState<{ line: string; items: OwnMovement[]; start: string | undefined } | null>(null);
  const first = begun?.line === line ? begun : null;
  const older = useInfiniteQuery({
    queryKey: keys.branch(branchId, "movements-older", variantId, condition, first?.start ?? ""),
    queryFn: ({ pageParam }) => movementsQuery(send, branchId, variantId, condition, pageParam)(),
    initialPageParam: first?.start,
    getNextPageParam: (last) => last.data.next_cursor,
    enabled: allowed && first !== null,
    staleTime: Infinity,
    gcTime: 0,
  });
  useLost(older.error);
  const newest = latest?.items ?? [];
  const pages = older.data?.pages ?? [];
  const known = first ? [...first.items, ...pages.flatMap((page) => page.data.items)] : [];
  const ids = new Set(known.map(({ id }) => id));
  const recorded = newest.filter(({ id }) => !ids.has(id));
  if (first && recorded.length > 0)
    setBegun(recorded.length === newest.length ? null : { ...first, items: [...recorded, ...first.items] });
  const items = [...recorded, ...known];
  if (first ? pages.length > 0 && !older.hasNextPage : latest?.next_cursor === undefined)
    return { items, more: undefined };
  return {
    items,
    more: {
      reading: older.isFetching,
      failed: older.isError && !older.isFetching,
      offline: !online,
      onMore: () => {
        if (first) void older.fetchNextPage();
        else setBegun({ line, items: newest, start: latest?.next_cursor });
      },
    },
  };
}

/** The line as the count or the discrepancy started from: its article's name, its counts and its
 * version, kept by the form: once Studio merged its reference, a read of the line finds none (F31). */
type Start = { label: string; counts: StockCounts; version: number };
const startOf = (line: OwnLine | null | undefined): Start | null =>
  line ? { label: line.variant.label, counts: line.counts, version: line.version } : null;

/** Puts a movement's answer into the cache at once: the line's counts and version after it, and the
 * movement at the head of its history; then they're read again. */
function applyMovement(client: QueryClient, branchId: string, movement: OwnMovement, at: string | null) {
  const line: OwnLine = {
    variant: movement.variant,
    condition: movement.condition,
    counts: movement.counts_after,
    version: movement.version_after,
    updated_at: movement.recorded_at,
  };
  const variantId = line.variant.id;
  const condition = line.condition;
  const same = isLine(variantId, condition);
  client.setQueryData<Fetched<{ items: OwnLine[] }>>(keys.branch(branchId, "stock"), (now) =>
    now
      ? { data: { items: [...now.data.items.filter((one) => !same(one)), line].sort(byLine) }, at: at ?? now.at }
      : now,
  );
  client.setQueryData<Fetched<OwnLine | null>>(keys.branch(branchId, "stock", variantId, condition), (now) => ({
    data: line,
    at: at ?? now?.at ?? null,
  }));
  client.setQueryData<Fetched<MovementPage>>(keys.branch(branchId, "movements", variantId, condition), (now) =>
    now
      ? {
          // Older ones still start where they did.
          data: { ...now.data, items: [movement, ...now.data.items.filter((one) => one.id !== movement.id)] },
          at: at ?? now.at,
        }
      : now,
  );
  void client.invalidateQueries({ queryKey: keys.branch(branchId, "stock"), exact: true });
  void client.invalidateQueries({ queryKey: keys.branch(branchId, "movements", variantId, condition), exact: true });
}

type Refusal = {
  title?: string;
  body: string;
  /** Where to go instead: the reference a merged one became. */
  action?: { label: string; onPress: () => void; testID: string };
} | null;

/** How many merges `successorOf` follows before it gives up (Studio refuses a cycle: a merge's
 * target must be active, and merged is final; a chain this long would be an error worth saying as
 * "no longer active"). */
export const MERGE_STEPS = 5;

/** What became of a reference that can't take a movement any more. */
type Successor = { kind: "merged"; id: string; label: string } | { kind: "inactive" };

/** The active reference a merged one became, read afresh (Studio's merges can chain: each merged
 * variant names the one it went into, spec §19); "inactive" if it's archived, or the chain ends
 * nowhere active within `MERGE_STEPS` merges. A read that fails throws, for the screen to say so. */
async function successorOf(client: QueryClient, send: Send, variantId: string): Promise<Successor> {
  let id = variantId;
  for (let step = 0; step <= MERGE_STEPS; step += 1) {
    const answer = await client.query({
      queryKey: keys.variant(id),
      queryFn: variantQuery(send, id),
      staleTime: 0,
      retry: false,
      // Asked even when the phone says it's offline, so an offline phone fails at once, never paused.
      networkMode: "always",
    });
    const variant = answer.data;
    if (variant.status === "active")
      return id === variantId ? { kind: "inactive" } : { kind: "merged", id, label: variant.label };
    if (variant.status !== "merged" || !variant.merged_into || step === MERGE_STEPS) return { kind: "inactive" };
    id = variant.merged_into.id;
  }
  return { kind: "inactive" };
}

/** One move of the line (a variant in one condition). `stocked`: the line held stock at this branch
 * when the screen opened, so a merge moved it to the reference it became, in the same condition. */
function useMove(
  branchId: string,
  variantId: string,
  condition: LineCondition,
  restart: (start: Start | null) => void,
  stocked: boolean,
) {
  const send = useApi();
  const client = useQueryClient();
  const router = useRouter();
  const command = useCommand();
  const [busy, setBusy] = useState(false);
  /** A try nobody knows the end of; the screen's own `save` tries again with what it shows. */
  const [stopped, setStopped] = useState<Stopped["kind"] | null>(null);
  const [refusal, setRefusal] = useState<Refusal>(null);
  /** The reference can't take a movement any more (merged or archived): the save is held. */
  const [closed, setClosed] = useState(false);
  /** A try on its way: a second tap before the screen redraws sends nothing. */
  const flying = useRef(false);

  async function reread() {
    try {
      const fresh = await client.query({
        queryKey: keys.branch(branchId, "stock", variantId, condition),
        queryFn: lineQuery(send, branchId, variantId, condition),
        staleTime: 0,
        retry: false,
        networkMode: "always",
      });
      restart(startOf(fresh.data));
    } catch {
      // The refusal stays said; the next try reads the line again.
    }
  }

  async function run(body: MovementCreate) {
    if (flying.current) return;
    flying.current = true;
    setBusy(true);
    setStopped(null);
    setRefusal(null);
    try {
      // The branch is in the path, so it goes in the fingerprint too: another branch, another move.
      const answer = await recordMovement(send, command.key(JSON.stringify({ branchId, body })), branchId, body);
      command.settle();
      applyMovement(client, branchId, answer.data, answer.at);
      AccessibilityInfo.announceForAccessibility(tp("stock.saved"));
      // Back to the line's history: the history beneath, given this line's params, else in this
      // screen's place.
      router.dismissTo({
        pathname: "/pro/boutique/article",
        params: { variant: variantId, condition: body.condition },
      });
    } catch (error) {
      command.settle(error);
      const failure = failureOf(error);
      switch (failure.kind) {
        case "offline":
        case "unavailable":
          setStopped(failure.kind);
          return;
        case "versionConflict":
          setRefusal({ body: tp("stock.errors.conflict") });
          await reread();
          return;
        case "stockConflict":
          setRefusal({
            title: tp("stock.errors.shortTitle"),
            // A discrepancy takes what the answer says this one can take (free stock, then on hand
            // once the api lane's slice 5 part 2 lets a discrepancy uncover reservations).
            body: tp(body.reason === "discrepancy" ? "stock.errors.shortGapBody" : "stock.errors.shortBody", {
              units: unitsWord(failure.available ?? 0),
            }),
          });
          await reread();
          return;
        case "stateConflict": {
          // The reference is merged or archived: no movement will land on it any more, so nothing is
          // read again for this screen (its line may be gone: the form keeps what it showed) and the
          // save is held. The list is read again now, since the merge changed it; the reference's
          // line and history are marked stale, read again when next shown.
          let next: Successor;
          try {
            next = await successorOf(client, send, variantId);
          } catch (readFailed) {
            setStopped(failureOf(readFailed).kind === "offline" ? "offline" : "unavailable");
            return;
          }
          setClosed(true);
          void client.invalidateQueries({ queryKey: keys.branch(branchId, "stock"), exact: true });
          void client.invalidateQueries({
            queryKey: keys.branch(branchId, "stock", variantId, body.condition),
            refetchType: "none",
          });
          void client.invalidateQueries({
            queryKey: keys.branch(branchId, "movements", variantId, body.condition),
            refetchType: "none",
          });
          if (next.kind === "inactive") {
            setRefusal({ body: tp("stock.errors.inactive") });
            return;
          }
          setRefusal({
            title: tp("stock.errors.mergedTitle"),
            body: tp(stocked ? "stock.errors.merged" : "stock.errors.mergedNew", { label: next.label }),
            action: {
              label: tp("stock.openNext"),
              testID: "stock-open-next",
              onPress: () => {
                // The list, then the reference it became: the merged one's history isn't left beneath.
                router.dismissTo("/pro/boutique/stock");
                router.push({
                  pathname: "/pro/boutique/article",
                  params: { variant: next.id, condition: body.condition },
                });
              },
            },
          });
          return;
        }
        case "invalid":
          // A condition the catalog no longer allows for this variant: nothing moved, so the line
          // isn't read again (ADR-052).
          setRefusal({
            body: tp(failure.param === "condition" ? "stock.errors.condition" : "stock.errors.invalid"),
          });
          return;
        case "missing":
          if (failure.param === "variant_id") setRefusal({ body: tp("stock.errors.inactive") });
          else {
            setRefusal({ body: tp("stock.errors.gone") });
            void client.invalidateQueries({ queryKey: keys.pro() });
          }
          return;
        case "forbidden":
          setRefusal({ body: tp("stock.errors.forbidden") });
          void client.invalidateQueries({ queryKey: keys.pro() });
          return;
        default:
          setRefusal({ body: tp("stock.errors.invalid") });
      }
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }

  return { busy, stopped, refusal, closed, run };
}

/** The branch a count or a discrepancy opened for, once known. */
function useOpenedFor(active: BranchAccess | null): string | null {
  const [opened, setOpened] = useState<string | null>(null);
  if (opened === null && active) setOpened(active.branch.id);
  return opened;
}

/** A count's or a discrepancy's gate: the wait, F11, and another branch chosen since it opened,
 * which closes it (its form is that branch's alone). */
function useMoveGate(testID: string): {
  gate: ReactNode | null;
  context: ProContextState;
  active: BranchAccess | null;
} {
  const context = useProContext();
  const active = context.active;
  const opened = useOpenedFor(active);
  const gate = useGate(context, mayMove(active), testID);
  if (gate || !active) return { gate, context, active: null };
  if (opened !== null && opened !== active.branch.id)
    return { gate: <Redirect href="/pro/boutique/stock" />, context, active: null };
  return { gate: null, context, active };
}

/** The line a move starts from, frozen once read afresh after the screen opened (never from a copy
 * kept on the phone); until then, offline, the copy kept, to show with the move held. */
function useStart(context: ProContextState, active: BranchAccess, variantId: string, condition: LineCondition) {
  const { stock } = useStock(context);
  const fresh = useLine(active.branch.id, true, variantId, condition);
  const [start, setStart] = useState<Start | null | undefined>(undefined);
  const answered = fresh.isFetchedAfterMount && !fresh.isFetching && !fresh.isError && fresh.data !== undefined;
  if (start === undefined && answered) setStart(startOf(fresh.data.data));
  const kept = fresh.data?.data ?? stock.data?.data.items.find(isLine(variantId, condition));
  return { fresh, start, setStart, kept };
}

export function CountFlow() {
  const { gate, context, active } = useMoveGate("stock-count-waiting");
  if (gate || !active) return gate;
  return <CountForm key={active.branch.id} context={context} active={active} />;
}

function CountForm({ context, active }: { context: ProContextState; active: BranchAccess }) {
  const header = useProHeader(context);
  const send = useApi();
  const online = useOnline();
  const params = useLocalSearchParams<{ variant?: string; condition?: string }>();
  const variantId = params.variant ?? "";
  const condition = conditionOf(params.condition);
  const branchId = active.branch.id;
  const { fresh, start, setStart, kept } = useStart(context, active, variantId, condition);
  // A product not counted yet is named by Mes produits' copy; one opened by a link and not there, by
  // the catalog.
  const products = useProducts(branchId);
  const product = products.data?.data.items.find(isProduct(variantId, condition));
  const variant = useQuery({
    queryKey: keys.variant(variantId),
    queryFn: variantQuery(send, variantId),
    enabled: variantId !== "" && fresh.data?.data === null && !product && !products.isPending,
    staleTime: Infinity,
  });
  const [counted, setCounted] = useState("");
  const [countedError, setCountedError] = useState<string | undefined>(undefined);
  const [note, setNote] = useState("");
  const move = useMove(branchId, variantId, condition, setStart, Boolean(start));
  // Offline before the fresh read: the copy kept, with the count held.
  const shown = start !== undefined ? start : !online && kept ? startOf(kept) : undefined;
  const label = shown?.label ?? product?.variant.title ?? variant.data?.data.label;
  if (shown === undefined || label === undefined) {
    if (variant.error && failureOf(variant.error).kind === "missing") return <Redirect href="/pro/boutique/stock" />;
    const retry = () => void Promise.all([fresh.refetch(), variant.refetch()]);
    return (
      <ProWaiting
        header={header}
        testID="stock-count-waiting"
        stopped={stopOf(fresh, retry) ?? stopOf(variant, retry)}
      />
    );
  }

  const save = () => {
    if (start === undefined) return;
    const n = unitsOf(counted);
    if (n === null) {
      setCountedError(tp("stock.errors.counted"));
      return;
    }
    const reason = note.trim();
    void move.run({
      reason: "count",
      variant_id: variantId,
      condition,
      counted_on_hand: n,
      expected_version: start?.version ?? 0,
      ...(reason ? { note: reason } : {}),
    });
  };

  return (
    <StockCount
      header={header}
      label={label}
      condition={conditionWord(condition)}
      place={placeOf(context, active)}
      counts={shown?.counts ?? null}
      counted={counted}
      short={shortCount(counted, shown?.counts ?? null)}
      onCounted={(text) => {
        setCounted(text);
        setCountedError(undefined);
      }}
      countedError={countedError}
      note={note}
      onNote={setNote}
      busy={move.busy}
      offline={!online}
      closed={move.closed}
      stopped={move.stopped ? { kind: move.stopped, retry: save } : null}
      refusal={move.refusal}
      onSave={save}
    />
  );
}

export function GapFlow() {
  const { gate, context, active } = useMoveGate("stock-gap-waiting");
  if (gate || !active) return gate;
  return <GapForm key={active.branch.id} context={context} active={active} />;
}

function GapForm({ context, active }: { context: ProContextState; active: BranchAccess }) {
  const header = useProHeader(context);
  const online = useOnline();
  const params = useLocalSearchParams<{ variant?: string; condition?: string }>();
  const variantId = params.variant ?? "";
  const condition = conditionOf(params.condition);
  const { fresh, start, setStart, kept } = useStart(context, active, variantId, condition);
  /** The line as first read: a discrepancy needs units on hand to take. */
  const [first, setFirst] = useState<Start | null | undefined>(undefined);
  if (first === undefined && start !== undefined) setFirst(start);
  const [present, setPresent] = useState("");
  const [presentError, setPresentError] = useState<string | undefined>(undefined);
  const [motive, setMotive] = useState("");
  const [motiveError, setMotiveError] = useState<string | undefined>(undefined);
  const move = useMove(active.branch.id, variantId, condition, setStart, true);
  // An article not in the stock, or with none on hand when the screen opened, has nothing to take.
  if (start === null || (first && first.counts.on_hand === 0)) return <Redirect href="/pro/boutique/stock" />;
  const shown = start ?? (!online && kept ? startOf(kept) : undefined);
  if (!shown)
    return (
      <ProWaiting header={header} testID="stock-gap-waiting" stopped={stopOf(fresh, () => void fresh.refetch())} />
    );
  const onHand = shown.counts.on_hand;
  const typed = unitsOf(present);
  const missing = typed !== null && typed < onHand ? onHand - typed : null;

  const save = () => {
    if (!start) return;
    const n = unitsOf(present);
    const reason = motive.trim();
    const nError =
      n === null
        ? tp("stock.errors.counted")
        : n >= start.counts.on_hand
          ? tp("stock.errors.notBelow", { n: grouped(start.counts.on_hand) })
          : undefined;
    setPresentError(nError);
    setMotiveError(reason ? undefined : tp("stock.errors.motive"));
    if (n === null || nError || !reason) return;
    void move.run({
      reason: "discrepancy",
      variant_id: variantId,
      condition,
      quantity: start.counts.on_hand - n,
      expected_version: start.version,
      note: reason,
    });
  };

  return (
    <StockGap
      header={header}
      label={shown.label}
      condition={conditionWord(condition)}
      place={placeOf(context, active)}
      counts={shown.counts}
      present={present}
      onPresent={(text) => {
        setPresent(text);
        setPresentError(undefined);
      }}
      presentError={presentError}
      motive={motive}
      onMotive={(text) => {
        setMotive(text);
        setMotiveError(undefined);
      }}
      motiveError={motiveError}
      missing={missing}
      busy={move.busy}
      offline={!online}
      held={onHand === 0}
      closed={move.closed}
      stopped={move.stopped ? { kind: move.stopped, retry: save } : null}
      refusal={move.refusal}
      onSave={save}
    />
  );
}
