// M11 · Stock de la boutique as a person uses it, in the Boutique tab (spec §9, §18;
// docs/plans/stage-1-app-pro-catalog-stock.md): the active branch's lines (`listBranchStock`), a
// line's history (`listStockMovements`), a count and a discrepancy (`recordStockMovement`).
// - Only a person who may move this branch's stock (`adjust_stock`: the owner, a manager) opens it;
//   anyone else sees F11 · Accès au stock refusé, as handoff 2 draws it ("Le stock peut être consulté
//   et géré par un responsable disposant du droit d'inventaire"). The server decides again (T20).
// - A count or a discrepancy belongs to the branch it opened for: another branch chosen meanwhile
//   closes it, and its key's fingerprint names the branch, so nothing typed for one branch is ever
//   sent for another (T20).
// - A line is a variant in one condition (ADR-052): a branch may hold a variant new and used, each
//   its own line, history and moves, named "Neuf" or "D’occasion". The routes name both (`variant`,
//   `condition`; left out, new, as every Stage 1 link and the contract's default), and every read,
//   move and cache key names the condition. A count of an article not held yet in a given condition
//   asks it when the catalog allows two (`variantEntryQuery`); one never published allows new alone.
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
  type LineCondition,
  type MovementCreate,
  type OwnLine,
  type OwnMovement,
} from "../api/catalog.ts";
import { useCommand } from "../api/commands.ts";
import type { Failure } from "../api/failures.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { variantEntryQuery } from "../api/products.ts";
import { FailureError, type Fetched } from "../api/query.ts";
import type { Send } from "../api/session.ts";
import { tp } from "../copy/index.ts";
import { AccessDenied } from "../screens/Branches.tsx";
import { ProWaiting } from "../screens/Pro.tsx";
import type { Stopped } from "../screens/Register.tsx";
import type { CardView } from "../screens/Products.tsx";
import { StockCount, StockGap, StockHistory, StockList, type StockCounts } from "../screens/Stock.tsx";
import { movementUnits, movementWord, recordedBy, unitsWord } from "./catalogWords.ts";
import { conditionWord } from "./productWords.ts";
import { cardOf } from "./ProductsFlow.tsx";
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

/** A count typed below what reservations and Plans d'offre hold leaves promised units missing (the
 * api lane's slice 5 part 2 records it so, spec §9's physical exceptions). */
export function shortCount(counted: string, counts: OwnLine["counts"] | null): boolean {
  const n = unitsOf(counted);
  return counts !== null && n !== null && n < counts.reserved + counts.pooled;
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

/** The other condition, for the count of a line not held yet beside one that is. */
const otherOf = (condition: LineCondition): LineCondition => (condition === "new" ? "used" : "new");

/** The lines in the server's order: by label, then the variant, then new before used. */
const byLine = (a: OwnLine, b: OwnLine) =>
  a.variant.label.localeCompare(b.variant.label, "fr") ||
  (a.variant.id < b.variant.id ? -1 : a.variant.id > b.variant.id ? 1 : 0) ||
  (a.condition === b.condition ? 0 : a.condition === "new" ? -1 : 1);

/** Whether a kept line is this variant's in this condition. */
const isLine = (variantId: string, condition: LineCondition) => (one: OwnLine) =>
  one.variant.id === variantId && one.condition === condition;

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
 * an article past the list's first page still opens. No condition yet (a count asking it): no read. */
function useLine(branchId: string, allowed: boolean, variantId: string, condition: LineCondition | null) {
  const send = useApi();
  const line = useQuery({
    queryKey: keys.branch(branchId, "stock", variantId, condition ?? ""),
    queryFn: lineQuery(send, branchId, variantId, condition ?? "new"),
    enabled: allowed && branchId !== "" && variantId !== "" && condition !== null,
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
      role={rolesLine(active.roles)}
      place={placeOf(context, active)}
      lines={read.data.items.map((line) => ({
        id: line.variant.id,
        condition: line.condition,
        label: line.variant.label,
        conditionWord: conditionWord(line.condition),
        onHand: line.counts.on_hand,
        free: line.counts.free,
        uncovered: line.counts.uncovered ?? 0,
      }))}
      stale={!online || stock.isError ? { refreshedAt: read.at, onRetry: () => void stock.refetch() } : null}
      onLine={(id, condition) => {
        router.push({ pathname: "/pro/boutique/article", params: { variant: id, condition } });
      }}
      onCatalog={() => {
        router.navigate("/pro/offres/catalogue");
      }}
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
  // The conditions the catalog allows, for the count of the other one when it isn't held yet (a
  // variant never published, or a read that fails, offers none: the server allows new alone).
  const entry = useQuery({
    queryKey: keys.entry(variantId),
    queryFn: variantEntryQuery(send, variantId),
    enabled: allowed && variantId !== "",
    retry: false,
  });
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
  const other = otherOf(condition);
  // Offered once the list is read and holds no line of the other condition (else it opens from F16).
  // An archived entry offers nothing: its variant takes no move (STATE_CONFLICT).
  const countOther =
    entry.data &&
    !entry.data.data.archived &&
    entry.data.data.conditions.includes(other) &&
    stock.data &&
    !stock.data.data.items.some(isLine(variantId, other))
      ? other
      : null;
  return (
    <StockHistory
      header={header}
      role={rolesLine(active.roles)}
      label={line.variant.label}
      condition={conditionWord(condition)}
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
      onCount={
        readOnly
          ? undefined
          : () => {
              router.push({ pathname: "/pro/boutique/comptage", params: { variant: variantId, condition } });
            }
      }
      onCountOther={
        countOther && !readOnly
          ? {
              condition: countOther,
              onPress: () => {
                router.push({
                  pathname: "/pro/boutique/comptage",
                  params: { variant: variantId, condition: countOther },
                });
              },
            }
          : undefined
      }
      onGap={
        line.counts.on_hand > 0 && !readOnly
          ? () => {
              router.push({ pathname: "/pro/boutique/ecart", params: { variant: variantId, condition } });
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
  client.setQueryData<Fetched<{ items: OwnMovement[] }>>(
    keys.branch(branchId, "movements", variantId, condition),
    (now) =>
      now
        ? { data: { items: [movement, ...now.data.items.filter((one) => one.id !== movement.id)] }, at: at ?? now.at }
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
  condition: LineCondition | null,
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
    if (condition === null) return;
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
          // isn't read again (ADR-052); the catalog entry is, so neither the history nor the count's
          // choice offers that condition again.
          if (failure.param === "condition") {
            setRefusal({ body: tp("stock.errors.condition") });
            void client.invalidateQueries({ queryKey: keys.entry(variantId) });
          } else setRefusal({ body: tp("stock.errors.invalid") });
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

  /** A condition chosen by hand: what was said of the other one no longer stands. */
  const clear = () => {
    setRefusal(null);
  };

  return { busy, stopped, refusal, closed, run, clear };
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
 * kept on the phone); until then, offline, the copy kept, to show with the move held. No condition
 * yet (a count asking it): nothing read, nothing kept. */
function useStart(context: ProContextState, active: BranchAccess, variantId: string, condition: LineCondition | null) {
  const branchId = active.branch.id;
  const { stock } = useStock(context);
  const fresh = useLine(branchId, true, variantId, condition);
  const [start, setStart] = useState<Start | null | undefined>(undefined);
  // Another condition chosen: its own line, read afresh, starts the count again (the screen stays,
  // with what was typed and the choice in place).
  const [startedFor, setStartedFor] = useState(condition);
  if (startedFor !== condition) {
    setStartedFor(condition);
    setStart(undefined);
  }
  const answered = fresh.isFetchedAfterMount && !fresh.isFetching && !fresh.isError && fresh.data !== undefined;
  if (startedFor === condition && start === undefined && answered) setStart(startOf(fresh.data.data));
  const kept =
    condition === null ? undefined : (fresh.data?.data ?? stock.data?.data.items.find(isLine(variantId, condition)));
  return { fresh, stock, start, setStart, kept };
}

export function CountFlow() {
  const { gate, context, active } = useMoveGate("stock-count-waiting");
  if (gate || !active) return gate;
  return <CountChoice key={active.branch.id} context={context} active={active} />;
}

/** What's typed in a count, kept while its condition is chosen or changed. */
type Typed = { counted: string; setCounted: (text: string) => void; note: string; setNote: (text: string) => void };

/** The conditions a count may choose from, when the catalog allows two. */
type Choice = {
  allowed: readonly LineCondition[];
  /** The article as the catalog shows it (part 6's F32). */
  product: CardView;
  onChoose: (condition: LineCondition) => void;
};

/** The line a count is for: the route's condition; else the one the catalog allows, or, when it
 * allows two, the one the person chooses ("État de l’article", part 6's F32). A variant
 * the catalog doesn't publish (Stage 1's alone) allows new alone, as the server does. */
function CountChoice({ context, active }: { context: ProContextState; active: BranchAccess }) {
  const header = useProHeader(context);
  const send = useApi();
  const params = useLocalSearchParams<{ variant?: string; condition?: string }>();
  const variantId = params.variant ?? "";
  const given = params.condition === undefined ? null : conditionOf(params.condition);
  const entry = useQuery({
    queryKey: keys.entry(variantId),
    queryFn: variantEntryQuery(send, variantId),
    enabled: given === null && variantId !== "",
  });
  const [chosen, setChosen] = useState<LineCondition | null>(null);
  // Once the catalog has said it holds no such entry, the count stays the one it opened: the read
  // tried again (the phone back online) never takes the form, and what was typed, away.
  const [unlisted, setUnlisted] = useState(false);
  if (!unlisted && !entry.data && entry.error && failureOf(entry.error).kind === "missing") setUnlisted(true);
  const [counted, setCounted] = useState("");
  const [note, setNote] = useState("");
  const typed: Typed = { counted, setCounted, note, setNote };
  // Each condition's own form, its line read afresh: what's typed stays across a change.
  // One form whatever the condition: a choice keeps the screen, its options and what was typed.
  const form = (condition: LineCondition | null, choice: Choice | null) => (
    <CountForm
      context={context}
      active={active}
      variantId={variantId}
      condition={condition}
      choice={choice}
      typed={typed}
    />
  );
  if (given) return form(given, null);
  if (unlisted) return form("new", null);
  if (!entry.data)
    return (
      <ProWaiting header={header} testID="stock-count-waiting" stopped={stopOf(entry, () => void entry.refetch())} />
    );
  const allowed = (["new", "used"] as const).filter((one) => entry.data.data.conditions.includes(one));
  // An archived entry asks nothing: its variant takes no move, and the save says so (STATE_CONFLICT).
  // One archived once its condition was chosen (a merge) keeps the count as it stands (F31).
  const settled = chosen !== null && entry.data.data.archived;
  if (!settled && (allowed.length < 2 || entry.data.data.archived)) return form(allowed[0] ?? "new", null);
  return form(chosen, {
    allowed,
    product: cardOf(entry.data.data),
    onChoose: setChosen,
  });
}

function CountForm({
  context,
  active,
  variantId,
  condition,
  choice,
  typed,
}: {
  context: ProContextState;
  active: BranchAccess;
  variantId: string;
  /** Null while a choice is asked and none is made. */
  condition: LineCondition | null;
  choice: Choice | null;
  typed: Typed;
}) {
  const header = useProHeader(context);
  const send = useApi();
  const online = useOnline();
  const branchId = active.branch.id;
  const { fresh, stock, start, setStart, kept } = useStart(context, active, variantId, condition);
  const variant = useQuery({
    queryKey: keys.variant(variantId),
    queryFn: variantQuery(send, variantId),
    enabled: variantId !== "" && choice === null && fresh.data?.data === null,
    staleTime: Infinity,
  });
  const [countedError, setCountedError] = useState<string | undefined>(undefined);
  const move = useMove(branchId, variantId, condition, setStart, Boolean(start));
  // Offline before the fresh read: the copy kept, with the count held. No condition yet: no line.
  const shown = condition === null ? null : start !== undefined ? start : !online && kept ? startOf(kept) : undefined;
  // The line's own name; else, for an article new to the stock, the catalog card's asking its
  // condition, or the reference's.
  const label = shown?.label ?? choice?.product.title ?? variant.data?.data.label;
  // A condition just chosen: the form stays while its line is read, the save held until it has.
  const reading = choice !== null && condition !== null && shown === undefined;
  // Before one is chosen: whether the branch holds the article in any condition, as last read.
  const unstocked = condition === null && stock.data?.data.items.every((one) => one.variant.id !== variantId);
  if ((shown === undefined && !reading) || label === undefined) {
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
    // No condition chosen yet, or its line still being read: the save is held.
    if (condition === null || start === undefined) return;
    const n = unitsOf(typed.counted);
    if (n === null) {
      setCountedError(tp("stock.errors.counted"));
      return;
    }
    const reason = typed.note.trim();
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
      role={rolesLine(active.roles)}
      label={label}
      product={choice?.product}
      unstocked={unstocked}
      condition={condition ? conditionWord(condition) : undefined}
      choice={
        choice
          ? {
              options: choice.allowed.map((one) => ({ value: one, label: conditionWord(one) })),
              value: condition,
              onChoose: (one) => {
                move.clear();
                choice.onChoose(one);
              },
              // Held while a try's end is unknown or the reference is closed: the retry must go as
              // the same move, under its key (T54), never as another condition's.
              disabled: move.busy || move.stopped !== null || move.closed,
            }
          : undefined
      }
      place={placeOf(context, active)}
      counts={shown?.counts ?? null}
      reading={reading}
      counted={typed.counted}
      short={shortCount(typed.counted, shown?.counts ?? null)}
      onCounted={(text) => {
        typed.setCounted(text);
        setCountedError(undefined);
      }}
      countedError={countedError}
      note={typed.note}
      onNote={typed.setNote}
      busy={move.busy}
      offline={!online}
      held={reading}
      closed={move.closed}
      stopped={
        move.stopped ? { kind: move.stopped, retry: save } : reading ? stopOf(fresh, () => void fresh.refetch()) : null
      }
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
          ? tp("stock.errors.notBelow", { units: unitsWord(start.counts.on_hand) })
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
      role={rolesLine(active.roles)}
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
