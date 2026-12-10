// M11 · Stock de la boutique as a person uses it, in the Boutique tab (spec §9, §18;
// docs/plans/stage-1-app-pro-catalog-stock.md): the active branch's lines (`listBranchStock`), a
// line's history (`listStockMovements`), a count and a discrepancy (`recordStockMovement`).
// - Only a person who may move this branch's stock (`adjust_stock`: the owner, a manager) opens it;
//   anyone else sees F11 · Accès au stock refusé, as handoff 2 draws it ("Le stock peut être consulté
//   et géré par un responsable disposant du droit d'inventaire"). The server decides again (T20).
// - A count sends the line's version as read when the count started (0 for an article not yet in
//   the branch's stock), so it never overwrites a movement it didn't see (T22): on VERSION_CONFLICT
//   the line is read again and shown with the number typed, for the person to confirm. Each move
//   has its key, the same for every retry of the same move (T54).
// - A discrepancy takes the units found missing: stock on hand less what's really there, which must
//   be below stock on hand, with what happened (spec §9, physical exceptions). STOCK_CONFLICT says
//   the free stock the answer gives; STATE_CONFLICT, that the reference is no longer active.
// Offline, the lines and their history read from the phone with the time of their last answer
// (T52), and the moves wait: nothing is queued.
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { AccessibilityInfo } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import { movementsQuery, recordMovement, stockQuery, variantQuery, type MovementCreate } from "../api/catalog.ts";
import { useCommand } from "../api/commands.ts";
import type { Failure } from "../api/failures.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { FailureError, type Fetched } from "../api/query.ts";
import type { MovementBody, MovementPageBody, StockLineBody, StockPageBody } from "../api/shapes.ts";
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

/** The active branch's stock, read for a person who may move it. */
function useStock(context: ProContextState) {
  const send = useApi();
  const active = context.active;
  const branchId = active?.branch.id ?? "";
  const allowed = active !== null && hasCapability(active.capabilities, "adjust_stock");
  const stock = useQuery({
    queryKey: keys.branch(branchId, "stock"),
    queryFn: stockQuery(send, branchId),
    enabled: allowed && branchId !== "",
  });
  return { active, branchId, allowed, stock };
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
    return (
      <ProWaiting
        header={header}
        testID="stock-waiting"
        stopped={stock.error ? { kind: stopKind(stock.error), retry: () => void stock.refetch() } : null}
      />
    );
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
  const movements = useQuery({
    queryKey: keys.branch(branchId, "movements", variantId),
    queryFn: movementsQuery(send, branchId, variantId),
    enabled: allowed && branchId !== "" && variantId !== "",
  });
  const gate = useGate(context, allowed, "stock-history-waiting");
  if (gate || !active) return gate;
  const line = stock.data?.data.items.find((one) => one.variant.id === variantId);
  if (!line) {
    if (stock.data) return <Redirect href="/pro/boutique/stock" />;
    return (
      <ProWaiting
        header={header}
        testID="stock-history-waiting"
        stopped={stock.error ? { kind: stopKind(stock.error), retry: () => void stock.refetch() } : null}
      />
    );
  }
  const offline = !online;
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
        })) ?? (movements.error ? [] : null)
      }
      now={nowOf(stock.data?.at, movements.data?.at)}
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
        offline || stock.isError || movements.isError
          ? {
              refreshedAt: stock.data?.at ?? null,
              onRetry: () => void Promise.all([stock.refetch(), movements.refetch()]),
            }
          : null
      }
      stopped={
        movements.error && !movements.data
          ? { kind: stopKind(movements.error), retry: () => void movements.refetch(), nothingKept: true }
          : null
      }
    />
  );
}

/** The line as the count or the discrepancy started from: its counts and its version. */
type Start = { counts: StockCounts; version: number };
const startOf = (line: StockLineBody | undefined): Start | null =>
  line ? { counts: line.counts, version: line.version } : null;

/** Puts a movement's answer into the cache at once: the line's counts and version after it, and the
 * movement at the head of its history; then both are read again. */
function applyMovement(client: QueryClient, branchId: string, movement: MovementBody, at: string | null) {
  const line: StockLineBody = {
    variant: movement.variant,
    counts: movement.counts_after,
    version: movement.version_after,
    updated_at: movement.recorded_at,
  };
  client.setQueryData<Fetched<StockPageBody>>(keys.branch(branchId, "stock"), (now) =>
    now
      ? {
          data: {
            ...now.data,
            items: [...now.data.items.filter((one) => one.variant.id !== line.variant.id), line].sort((a, b) =>
              a.variant.label.localeCompare(b.variant.label, "fr"),
            ),
          },
          at: at ?? now.at,
        }
      : now,
  );
  client.setQueryData<Fetched<MovementPageBody>>(keys.branch(branchId, "movements", movement.variant.id), (now) =>
    now
      ? {
          data: { ...now.data, items: [movement, ...now.data.items.filter((one) => one.id !== movement.id)] },
          at: at ?? now.at,
        }
      : now,
  );
  void client.invalidateQueries({ queryKey: keys.branch(branchId, "stock"), exact: true });
  void client.invalidateQueries({ queryKey: keys.branch(branchId, "movements", movement.variant.id), exact: true });
}

type Refusal = { title?: string; body: string } | null;

/** One move of the line, sent with its held key; its refusals said in words, the line read again
 * when the server says it moved. */
function useMove(branchId: string, variantId: string, restart: (start: Start | null) => void) {
  const send = useApi();
  const client = useQueryClient();
  const router = useRouter();
  const command = useCommand();
  const [busy, setBusy] = useState(false);
  const [stopped, setStopped] = useState<Stopped | null>(null);
  const [refusal, setRefusal] = useState<Refusal>(null);

  async function reread() {
    try {
      const fresh = await client.query({
        queryKey: keys.branch(branchId, "stock"),
        queryFn: stockQuery(send, branchId),
        staleTime: 0,
        retry: false,
      });
      restart(startOf(fresh.data.items.find((one) => one.variant.id === variantId)));
    } catch {
      // The refusal stays said; the next try reads the line again.
    }
  }

  async function run(body: MovementCreate, retry: () => void) {
    if (busy) return;
    setBusy(true);
    setStopped(null);
    setRefusal(null);
    try {
      const answer = await recordMovement(send, command.key(JSON.stringify(body)), branchId, body);
      command.settle();
      applyMovement(client, branchId, answer.data, answer.at);
      AccessibilityInfo.announceForAccessibility(tp("stock.saved"));
      router.replace({ pathname: "/pro/boutique/article", params: { variant: variantId } });
    } catch (error) {
      command.settle(error);
      const failure = failureOf(error);
      switch (failure.kind) {
        case "offline":
        case "unavailable":
          setStopped({ kind: failure.kind, retry });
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
        case "stateConflict":
          setRefusal({ body: tp("stock.errors.inactive") });
          await reread();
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
      setBusy(false);
    }
  }

  return { busy, stopped, refusal, run };
}

export function CountFlow() {
  const context = useProContext();
  const header = useProHeader(context);
  const send = useApi();
  const online = useOnline();
  const { variant: variantId = "" } = useLocalSearchParams<{ variant?: string }>();
  const { active, branchId, allowed, stock } = useStock(context);
  const line = stock.data?.data.items.find((one) => one.variant.id === variantId);
  const variant = useQuery({
    queryKey: keys.variant(variantId),
    queryFn: variantQuery(send, variantId),
    enabled: allowed && variantId !== "" && stock.data !== undefined && line === undefined,
    staleTime: Infinity,
  });
  /** The line as the count started: undefined until the stock is read, null for a new article. */
  const [start, setStart] = useState<Start | null | undefined>(undefined);
  if (start === undefined && stock.data) setStart(startOf(line));
  const [counted, setCounted] = useState("");
  const [countedError, setCountedError] = useState<string | undefined>(undefined);
  const [note, setNote] = useState("");
  const move = useMove(branchId, variantId, setStart);
  const gate = useGate(context, allowed, "stock-count-waiting");
  if (gate || !active) return gate;
  const label = line?.variant.label ?? variant.data?.data.label;
  if (start === undefined || label === undefined) {
    const error = stock.error ?? variant.error;
    return (
      <ProWaiting
        header={header}
        testID="stock-count-waiting"
        stopped={
          error ? { kind: stopKind(error), retry: () => void Promise.all([stock.refetch(), variant.refetch()]) } : null
        }
      />
    );
  }

  const save = () => {
    const n = unitsOf(counted);
    if (n === null) {
      setCountedError(tp("stock.errors.counted"));
      return;
    }
    const reason = note.trim();
    void move.run(
      {
        reason: "count",
        variant_id: variantId,
        counted_on_hand: n,
        expected_version: start?.version ?? 0,
        ...(reason ? { note: reason } : {}),
      },
      save,
    );
  };

  return (
    <StockCount
      header={header}
      label={label}
      place={placeOf(context, active)}
      counts={start?.counts ?? null}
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
      stopped={move.stopped}
      refusal={move.refusal}
      onSave={save}
    />
  );
}

export function GapFlow() {
  const context = useProContext();
  const header = useProHeader(context);
  const online = useOnline();
  const { variant: variantId = "" } = useLocalSearchParams<{ variant?: string }>();
  const { active, branchId, allowed, stock } = useStock(context);
  const line = stock.data?.data.items.find((one) => one.variant.id === variantId);
  const [start, setStart] = useState<Start | null | undefined>(undefined);
  if (start === undefined && stock.data) setStart(startOf(line));
  const [present, setPresent] = useState("");
  const [presentError, setPresentError] = useState<string | undefined>(undefined);
  const [motive, setMotive] = useState("");
  const [motiveError, setMotiveError] = useState<string | undefined>(undefined);
  const move = useMove(branchId, variantId, setStart);
  const gate = useGate(context, allowed, "stock-gap-waiting");
  if (gate || !active) return gate;
  // A discrepancy needs units on hand to take: an article not in the stock, or with none, has none.
  if (start === null || (start && start.counts.on_hand === 0) || (stock.data && !line))
    return <Redirect href="/pro/boutique/stock" />;
  if (!start || !line)
    return (
      <ProWaiting
        header={header}
        testID="stock-gap-waiting"
        stopped={stock.error ? { kind: stopKind(stock.error), retry: () => void stock.refetch() } : null}
      />
    );
  const onHand = start.counts.on_hand;
  const typed = unitsOf(present);
  const missing = typed !== null && typed < onHand ? onHand - typed : null;

  const save = () => {
    const n = unitsOf(present);
    const reason = motive.trim();
    const nError =
      n === null
        ? tp("stock.errors.counted")
        : n >= onHand
          ? tp("stock.errors.notBelow", { units: unitsWord(onHand) })
          : undefined;
    setPresentError(nError);
    setMotiveError(reason ? undefined : tp("stock.errors.motive"));
    if (n === null || nError || !reason) return;
    void move.run(
      {
        reason: "discrepancy",
        variant_id: variantId,
        quantity: onHand - n,
        expected_version: start.version,
        note: reason,
      },
      save,
    );
  };

  return (
    <StockGap
      header={header}
      label={line.variant.label}
      place={placeOf(context, active)}
      counts={start.counts}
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
      stopped={move.stopped}
      refusal={move.refusal}
      onSave={save}
    />
  );
}
