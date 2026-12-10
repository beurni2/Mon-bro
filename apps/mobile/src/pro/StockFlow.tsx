// M11 · Stock de la boutique as a person uses it, in the Boutique tab (spec §9, §18;
// docs/plans/stage-1-app-pro-catalog-stock.md): the active branch's lines (`listBranchStock`), a
// line's history (`listStockMovements`), a count and a discrepancy (`recordStockMovement`).
// - Only a person who may move this branch's stock (`adjust_stock`: the owner, a manager) opens it;
//   anyone else sees F11 · Accès au stock refusé, as handoff 2 draws it ("Le stock peut être consulté
//   et géré par un responsable disposant du droit d'inventaire"). The server decides again (T20).
// - A count or a discrepancy belongs to the branch it opened for: another branch chosen meanwhile
//   closes it, and its key's fingerprint names the branch, so nothing typed for one branch is ever
//   sent for another (T20).
// - A count starts from its line read afresh when it opens (`lineQuery`, by `variant_id`), never
//   from a copy kept on the phone, and sends that line's version (0 for an article not yet in the
//   branch's stock), so it never overwrites a movement it didn't see (T22): on VERSION_CONFLICT the
//   line is read again and shown with the number typed, for the person to confirm. Each move has
//   its key, the same for every retry of the same move (T54); a retry sends what the screen shows.
// - A discrepancy takes the units found missing: stock on hand less what's really there, which must
//   be below stock on hand, with what happened (spec §9, physical exceptions). STOCK_CONFLICT says
//   the free stock the answer gives; STATE_CONFLICT, that the reference is no longer active, or, when
//   Studio merged it, the reference it became (`successorOf`, through `getVariant`'s `merged_into`),
//   with a way to it: its stock moved there with the merge, so nothing is sent again for it.
// Offline, the lines and their history read from the phone with the time of their last answer
// (T52), and the moves wait: nothing is queued.
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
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
  type MovementCreate,
  type OwnLine,
  type OwnMovement,
} from "../api/catalog.ts";
import { useCommand } from "../api/commands.ts";
import type { Failure } from "../api/failures.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { FailureError, type Fetched } from "../api/query.ts";
import type { Send } from "../api/session.ts";
import { tp } from "../copy/index.ts";
import { AccessDenied } from "../screens/Branches.tsx";
import { ProWaiting } from "../screens/Pro.tsx";
import type { Stopped } from "../screens/Register.tsx";
import { StockCount, StockGap, StockHistory, StockList, type StockCounts } from "../screens/Stock.tsx";
import { movementUnits, movementWord, recordedBy, unitsWord } from "./catalogWords.ts";
import { useProContext, type BranchAccess, type ProContextState } from "./context.tsx";
import { useProHeader } from "./header.tsx";
import { hasCapability, rolesLine } from "./words.ts";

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

/** Whole units as typed ("50", "1 000"), at most the contract's million; else null. */
export function unitsOf(text: string): number | null {
  const clean = text.replace(/[\s\u00A0\u202F]/g, "");
  if (!/^\d{1,7}$/.test(clean)) return null;
  const n = Number(clean);
  return n <= 1_000_000 ? n : null;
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

/** One line read alone, afresh each time its screen opens (memory only): a count starts from it, and
 * an article past the list's first page still opens. */
function useLine(branchId: string, allowed: boolean, variantId: string) {
  const send = useApi();
  const line = useQuery({
    queryKey: keys.branch(branchId, "stock", variantId),
    queryFn: lineQuery(send, branchId, variantId),
    enabled: allowed && branchId !== "" && variantId !== "",
    refetchOnMount: "always",
  });
  useLost(line.error);
  return line;
}

/** "Maison Awa · Gounghin". */
const placeOf = (context: ProContextState, active: BranchAccess) =>
  tp("scope", { business: context.merchant?.business_name ?? active.branch.name, branch: active.branch.zone.name });

/** What every M11 screen shows before its own: the wait for the context, no branch, or F11. */
function useGate(context: ProContextState, allowed: boolean, testID: string): ReactNode | null {
  const header = useProHeader(context);
  const router = useRouter();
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
  if (!allowed)
    return (
      <AccessDenied
        header={header}
        what="stock"
        role={rolesLine(active.roles)}
        onBack={() => {
          router.dismissTo("/pro/boutique");
        }}
      />
    );
  return null;
}

export function StockListFlow() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const online = useOnline();
  const { active, allowed, stock } = useStock(context);
  const gate = useGate(context, allowed, "stock-waiting");
  if (gate || !active) return gate;
  const read = stock.data;
  if (!read)
    return <ProWaiting header={header} testID="stock-waiting" stopped={stopOf(stock, () => void stock.refetch())} />;
  return (
    <StockList
      header={header}
      place={placeOf(context, active)}
      lines={read.data.items.map((line) => ({
        id: line.variant.id,
        label: line.variant.label,
        onHand: line.counts.on_hand,
        free: line.counts.free,
      }))}
      stale={!online || stock.isError ? { refreshedAt: read.at, onRetry: () => void stock.refetch() } : null}
      onLine={(id) => {
        router.push({ pathname: "/pro/boutique/article", params: { variant: id } });
      }}
      onCatalog={() => {
        router.navigate("/pro/offres/catalogue");
      }}
    />
  );
}

export function HistoryFlow() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const online = useOnline();
  const { variant: variantId = "" } = useLocalSearchParams<{ variant?: string }>();
  const { active, branchId, allowed, stock } = useStock(context);
  const fresh = useLine(branchId, allowed, variantId);
  const movements = useQuery({
    queryKey: keys.branch(branchId, "movements", variantId),
    queryFn: movementsQuery(send, branchId, variantId),
    enabled: allowed && branchId !== "" && variantId !== "",
  });
  useLost(movements.error);
  const gate = useGate(context, allowed, "stock-history-waiting");
  if (gate || !active) return gate;
  // The line as last read: alone if it has answered, else from the list kept on the phone.
  const line = fresh.data ? fresh.data.data : stock.data?.data.items.find((one) => one.variant.id === variantId);
  if (!line) {
    if (fresh.data) return <Redirect href="/pro/boutique/stock" />;
    return (
      <ProWaiting header={header} testID="stock-history-waiting" stopped={stopOf(fresh, () => void fresh.refetch())} />
    );
  }
  const offline = !online;
  const refreshedAt = nowOf(fresh.data?.at, stock.data?.at);
  const movementsStopped = movements.data ? null : stopOf(movements, () => void movements.refetch());
  return (
    <StockHistory
      header={header}
      label={line.variant.label}
      place={placeOf(context, active)}
      counts={line.counts}
      movements={
        movements.data?.data.items.map((movement) => ({
          id: movement.id,
          reason: movementWord(movement),
          units: movementUnits(movement),
          by: recordedBy(movement),
          at: movement.recorded_at,
          ...(movement.note ? { note: movement.note } : {}),
        })) ?? (movementsStopped ? [] : null)
      }
      now={nowOf(fresh.data?.at, stock.data?.at, movements.data?.at)}
      offline={offline}
      onCount={() => {
        router.push({ pathname: "/pro/boutique/comptage", params: { variant: variantId } });
      }}
      onGap={
        line.counts.on_hand > 0
          ? () => {
              router.push({ pathname: "/pro/boutique/ecart", params: { variant: variantId } });
            }
          : undefined
      }
      stale={
        offline || fresh.isError || movements.isError
          ? {
              refreshedAt: fresh.data || stock.data ? refreshedAt : null,
              onRetry: () => void Promise.all([fresh.refetch(), movements.refetch()]),
            }
          : null
      }
      stopped={movementsStopped ? { ...movementsStopped, nothingKept: true } : null}
    />
  );
}

/** The line as the count or the discrepancy started from: its counts and its version. */
type Start = { counts: StockCounts; version: number };
const startOf = (line: OwnLine | null | undefined): Start | null =>
  line ? { counts: line.counts, version: line.version } : null;

/** Puts a movement's answer into the cache at once: the line's counts and version after it, and the
 * movement at the head of its history; then they're read again. */
function applyMovement(client: QueryClient, branchId: string, movement: OwnMovement, at: string | null) {
  const line: OwnLine = {
    variant: movement.variant,
    counts: movement.counts_after,
    version: movement.version_after,
    updated_at: movement.recorded_at,
  };
  const variantId = line.variant.id;
  client.setQueryData<Fetched<{ items: OwnLine[] }>>(keys.branch(branchId, "stock"), (now) =>
    now
      ? {
          data: {
            items: [...now.data.items.filter((one) => one.variant.id !== variantId), line].sort((a, b) =>
              a.variant.label.localeCompare(b.variant.label, "fr"),
            ),
          },
          at: at ?? now.at,
        }
      : now,
  );
  client.setQueryData<Fetched<OwnLine | null>>(keys.branch(branchId, "stock", variantId), (now) => ({
    data: line,
    at: at ?? now?.at ?? null,
  }));
  client.setQueryData<Fetched<{ items: OwnMovement[] }>>(keys.branch(branchId, "movements", variantId), (now) =>
    now
      ? { data: { items: [movement, ...now.data.items.filter((one) => one.id !== movement.id)] }, at: at ?? now.at }
      : now,
  );
  void client.invalidateQueries({ queryKey: keys.branch(branchId, "stock"), exact: true });
  void client.invalidateQueries({ queryKey: keys.branch(branchId, "movements", variantId), exact: true });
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

/** One move of the line. `stocked`: the line held stock at this branch when the screen opened, so a
 * merge moved it to the reference it became. */
function useMove(branchId: string, variantId: string, restart: (start: Start | null) => void, stocked: boolean) {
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
        queryKey: keys.branch(branchId, "stock", variantId),
        queryFn: lineQuery(send, branchId, variantId),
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
      // Back to the article's history: the one beneath, else in this screen's place.
      router.dismissTo({ pathname: "/pro/boutique/article", params: { variant: variantId } });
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
            body: tp("stock.errors.shortBody", { units: unitsWord(failure.available ?? 0) }),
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
          void client.invalidateQueries({ queryKey: keys.branch(branchId, "stock", variantId), refetchType: "none" });
          void client.invalidateQueries({
            queryKey: keys.branch(branchId, "movements", variantId),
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
                router.push({ pathname: "/pro/boutique/article", params: { variant: next.id } });
              },
            },
          });
          return;
        }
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
function useStart(context: ProContextState, active: BranchAccess, variantId: string) {
  const branchId = active.branch.id;
  const { stock } = useStock(context);
  const fresh = useLine(branchId, true, variantId);
  const [start, setStart] = useState<Start | null | undefined>(undefined);
  const answered = fresh.isFetchedAfterMount && !fresh.isFetching && !fresh.isError && fresh.data !== undefined;
  if (start === undefined && answered) setStart(startOf(fresh.data.data));
  const kept = fresh.data?.data ?? stock.data?.data.items.find((one) => one.variant.id === variantId);
  return { fresh, stock, start, setStart, kept };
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
  const { variant: variantId = "" } = useLocalSearchParams<{ variant?: string }>();
  const branchId = active.branch.id;
  const { fresh, start, setStart, kept } = useStart(context, active, variantId);
  const variant = useQuery({
    queryKey: keys.variant(variantId),
    queryFn: variantQuery(send, variantId),
    enabled: variantId !== "" && fresh.data?.data === null,
    staleTime: Infinity,
  });
  const [counted, setCounted] = useState("");
  const [countedError, setCountedError] = useState<string | undefined>(undefined);
  const [note, setNote] = useState("");
  const move = useMove(branchId, variantId, setStart, Boolean(start));
  const label = kept?.variant.label ?? variant.data?.data.label;
  // Offline before the fresh read: the copy kept, with the count held.
  const shown = start !== undefined ? start : !online && kept ? startOf(kept) : undefined;
  if (shown === undefined || label === undefined) {
    if (variant.error && failureOf(variant.error).kind === "missing") return <Redirect href="/pro/boutique/stock" />;
    const retry = () => void Promise.all([fresh.refetch(), variant.refetch()]);
    return (
      <ProWaiting
        header={header}
        testID="stock-count-waiting"
        stopped={stopOf(fresh, retry) ?? (variant.error ? stopOf(variant, retry) : null)}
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
      counted_on_hand: n,
      expected_version: start?.version ?? 0,
      ...(reason ? { note: reason } : {}),
    });
  };

  return (
    <StockCount
      header={header}
      label={label}
      place={placeOf(context, active)}
      counts={shown?.counts ?? null}
      counted={counted}
      onCounted={(text) => {
        setCounted(text);
        setCountedError(undefined);
      }}
      countedError={countedError}
      note={note}
      onNote={setNote}
      busy={move.busy}
      offline={!online}
      held={move.closed}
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
  const { variant: variantId = "" } = useLocalSearchParams<{ variant?: string }>();
  const { fresh, start, setStart, kept } = useStart(context, active, variantId);
  /** The line as first read: a discrepancy needs units on hand to take. */
  const [first, setFirst] = useState<Start | null | undefined>(undefined);
  if (first === undefined && start !== undefined) setFirst(start);
  const [present, setPresent] = useState("");
  const [presentError, setPresentError] = useState<string | undefined>(undefined);
  const [motive, setMotive] = useState("");
  const [motiveError, setMotiveError] = useState<string | undefined>(undefined);
  const move = useMove(active.branch.id, variantId, setStart, true);
  // An article not in the stock, or with none on hand when the screen opened, has nothing to take.
  if (first === null || (first && first.counts.on_hand === 0)) return <Redirect href="/pro/boutique/stock" />;
  const shown = start ?? (!online && kept ? startOf(kept) : undefined);
  if (!shown || !kept)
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
          ? tp("stock.errors.notBelow", { units: unitsWord(start.counts.on_hand) })
          : undefined;
    setPresentError(nError);
    setMotiveError(reason ? undefined : tp("stock.errors.motive"));
    if (n === null || nError || !reason) return;
    void move.run({
      reason: "discrepancy",
      variant_id: variantId,
      quantity: start.counts.on_hand - n,
      expected_version: start.version,
      note: reason,
    });
  };

  return (
    <StockGap
      header={header}
      label={kept.variant.label}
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
      held={onHand === 0 || move.closed}
      stopped={move.stopped ? { kind: move.stopped, retry: save } : null}
      refusal={move.refusal}
      onSave={save}
    />
  );
}
