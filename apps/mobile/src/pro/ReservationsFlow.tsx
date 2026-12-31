// Ventes as a person uses it (M12, M16; spec §9, §14, §18; ux §16; T1, T7, T9, T13, T20, T23, T52; ADR-108;
// docs/plans/stage-6-app-pro-sales.md), for a role holding `confirm_pickups` at the active branch (anyone else gets
// M03 / Accès refusé and reads nothing; the server refuses them anyway, T20):
// - `SalesHome`: the branch's reservations, every page, kept for reading offline by their cards' fields and replaced by
//   each answer (src/api/reservations.ts `shopReservation`), read again when Ventes shows anew and the copy is older than
//   the cache's half minute; M16 / Aucune vente, under the search, when there are none. Each reads its state by the server's time, moved on
//   by the phone's clock between reads (`useServerNow`, T1): one reserved past its deadline moves to « Terminées » at that
//   instant, unless a case holds it. One to hand over opens the counter's M17, one released its own page.
// - The number a buyer shows, typed there: the list kept is searched as it's typed; a whole number is
//   asked of the server too, whose answer stands (spec §14: looked up without the code), in memory only. It goes when Ventes is left.
// - `ReleasedPage`: M12 / Libérée, one expired or cancelled, from the same list: its units back in free stock once (T23),
//   and M11's line for a role that may manage stock. One the list no longer holds says so.
// A shop never ends a buyer's reservation (FQ45): nothing here sends a command.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useFocusEffect, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { purchaseByReferenceQuery, referenceOf } from "../api/purchases.ts";
import { branchReservationsQuery } from "../api/reservations.ts";
import { tp } from "../copy/index.ts";
import { failureOf } from "../prefs/save.ts";
import { useServerNow } from "../requests/CompareFlow.tsx";
import { ProWaiting } from "../screens/Pro.tsx";
import type { SaleCardView } from "../screens/SaleCard.tsx";
import { ReleasedReservation, Sales, type SalesFound } from "../screens/ShopReservations.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { boardStateAt, purchaseCardOf } from "./counterWords.ts";
import { useProContext, type ProContextState } from "./context.tsx";
import { Denied } from "./DeniedFlow.tsx";
import { useReadOnReturn } from "./fresh.ts";
import { useProHeader } from "./header.tsx";
import { MONEY, readsMoney } from "./MoneyFlow.tsx";
import { staleOf, stopOf, useGate, useLost } from "./ProductsFlow.tsx";
import { opensOf, releasedOf, salesFound, salesOf, SALES_VIEWS, type SalesView } from "./reservationWords.ts";
import { ToHome } from "./ToHome.tsx";
import { hasCapability } from "./words.ts";

/** Ventes' pages: the list, M17 (src/pro/CounterFlow.tsx), then M12 / Libérée. */
export const SALES = "/pro/ventes";
export const HANDOVER = "/pro/ventes/remise";
/** « Je ne peux pas fournir ce produit », for one a Plan d'offre made (`?id=`; F12). */
export const CANNOT = "/pro/ventes/impossible";
export const RELEASED = "/pro/ventes/reservation";
/** M11's history of the released line, inside Ventes (to read). */
export const RELEASED_MOVEMENT = "/pro/ventes/mouvement";

/** A read that stopped: offline when the phone said so or the request couldn't leave it. */
const offline = (query: { error: unknown; fetchStatus: string }) =>
  query.fetchStatus === "paused" || (query.error !== null && failureOf(query.error).kind === "offline");

/** The active branch's reservations as kept, for a role holding `confirm_pickups`, read again when
 * the screen shows anew and the copy is old: Ventes, and the cashier's Accueil (M04). */
export function useShopReservations(context: ProContextState) {
  const send = useApi();
  const client = useQueryClient();
  const active = context.active;
  const branchId = active?.branch.id ?? "";
  const allowed = active !== null && hasCapability(active.capabilities, "confirm_pickups");
  const key = keys.branch(branchId, "reservations");
  const list = useQuery({
    queryKey: key,
    queryFn: branchReservationsQuery(send, branchId),
    enabled: allowed && branchId !== "",
  });
  useLost(list.error);
  useReadOnReturn(branchId, "reservations", allowed);
  const kept = allowed ? list.data : undefined;
  const now = useServerNow(
    kept?.data.serverTime,
    list.dataUpdatedAt,
    (kept?.data.items ?? []).filter((one) => one.state === "reserved").map((one) => one.deadline),
  );
  // « Réessayer »: now, whatever the phone says of its connection; a failure keeps the copy shown.
  const readNow = async () => {
    await client.cancelQueries({ queryKey: keys.branch(branchId, "reservations"), exact: true });
    await client
      .query({
        queryKey: keys.branch(branchId, "reservations"),
        queryFn: branchReservationsQuery(send, branchId),
        networkMode: "always",
        retry: false,
        staleTime: 0,
      })
      .catch(() => undefined);
  };
  const retry = () => void readNow();
  return { active, allowed, list, kept, now, retry, readNow };
}

const viewOf = (named: string | undefined): SalesView => SALES_VIEWS.find((view) => view === named) ?? "ready";

/** The server's card and the list's say the same of what the counter does, a handover's receipt included: then the list's
 * stays, which knows more (the shelf short, why it ended). */
const agree = (a: SaleCardView, b: SaleCardView) =>
  a.amount?.text === b.amount?.text &&
  a.held === b.held &&
  (a.status === null) === (b.status === null) &&
  a.opens === b.opens;

/** What the number typed finds: in the list kept, at once; then, for a whole one, what the server says of it now, since
 * it may have ended, or be of a reservation made since (another branch's lists nothing, T7). */
function useFound(
  branchId: string,
  allowed: boolean,
  typed: string,
  local: readonly SaleCardView[],
): { found: SalesFound | null; purchaseId: string | null } {
  const send = useApi();
  const online = useOnline();
  const focused = useIsFocused();
  const whole = referenceOf(typed);
  const asks = allowed && branchId !== "" && whole !== null;
  const answer = useQuery({
    queryKey: keys.branch(branchId, "purchase-reference", whole ?? ""),
    queryFn: purchaseByReferenceQuery(send, branchId, whole ?? ""),
    enabled: asks && focused,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  // The role no longer confirms pickups here: Espace Pro's context read again says so (T20).
  useLost(asks ? answer.error : null);
  const one = asks ? (answer.data?.data ?? null) : null;
  // The card found moves on with the server's time (T1).
  const now = useServerNow(
    answer.data?.at ?? undefined,
    answer.dataUpdatedAt,
    one && boardStateAt(one, 0) === "ready" ? [one.deadline] : [],
  );
  const read = one ? purchaseCardOf(one, now) : null;
  const kept = local[0];
  const nobody = asks && answer.data !== undefined && one === null;
  const cards = read ? [kept && agree(kept, read) ? kept : read] : nobody ? [] : local;
  const none =
    typed.trim() === "" || cards.length > 0
      ? null
      : whole === null
        ? tp("counter.search.invalid")
        : nobody
          ? tp("counter.search.none")
          : null;
  // The answer comes under the field: said once for each whole number (ux §22).
  const said = whole === null ? null : (none ?? cards[0]?.spoken ?? null);
  useAnnounce(said === null ? null : `${whole ?? ""}:${said}`, said ?? undefined, focused);
  // A request that couldn't leave a phone that thinks it's connected can be asked again.
  const stopped = asks && !online;
  return {
    found:
      typed.trim() === ""
        ? null
        : {
            cards,
            none,
            searching: asks && !stopped && answer.isFetching && cards.length === 0,
            failed:
              asks && !stopped && answer.error && !answer.isFetching ? { onRetry: () => void answer.refetch() } : null,
            offline: stopped && cards.length === 0,
          },
    purchaseId: one?.id ?? null,
  };
}

/** Ventes, M16 / Aucune vente, or M03 / Accès refusé (ventes). The view is the one the route names (`?vue=`), so
 * Accueil's lines open it at « À remettre » even with Ventes already open at the other; a way back that names none keeps
 * the last. */
export function SalesHome() {
  const context = useProContext();
  // Another branch chosen: nothing typed at the first one carries over.
  return <SalesList key={context.active?.branch.id ?? ""} context={context} />;
}

function SalesList({ context }: { context: ProContextState }) {
  const header = useProHeader(context);
  const router = useRouter();
  const online = useOnline();
  const { active, allowed, list, kept, now, retry } = useShopReservations(context);
  const named = useLocalSearchParams<{ vue?: string }>().vue;
  const [last, setLast] = useState<SalesView>("ready");
  const view = named === undefined ? last : viewOf(named);
  if (view !== last) setLast(view);
  const [typed, setTyped] = useState("");
  useFocusEffect(
    useCallback(
      () => () => {
        setTyped("");
      },
      [],
    ),
  );
  const items = kept?.data.items ?? [];
  const { found, purchaseId } = useFound(active?.branch.id ?? "", allowed, typed, salesFound(items, now, typed));
  const gate = useGate(context, "sales-waiting");
  if (gate || !active) return gate;
  // For whoever only follows the money, that page, in Boutique.
  if (!allowed)
    return readsMoney(context) ? <Redirect href={MONEY} withAnchor /> : <Denied context={context} what="sales" />;
  const stopped = !online || offline(list);
  const shown = salesOf(items, now, view);
  return (
    <Sales
      header={header}
      views={shown.views}
      view={view}
      onView={(vue) => {
        router.setParams({ vue });
      }}
      cards={kept ? shown.cards : null}
      none={shown.none}
      never={kept !== undefined && items.length === 0}
      typed={typed}
      onType={setTyped}
      found={found}
      stale={kept ? staleOf(kept.at, !stopped, [list], retry) : null}
      failed={
        kept
          ? null
          : stopped
            ? { offline: true, onRetry: retry }
            : list.error && list.fetchStatus !== "fetching"
              ? { offline: false, onRetry: retry }
              : null
      }
      onOpen={({ id }) => {
        const one = items.find((each) => each.id === id);
        if (one && opensOf(one, now) === "released") router.push({ pathname: RELEASED, params: { id } });
        else if (one) router.push({ pathname: HANDOVER, params: { id: one.purchaseId } });
        else if (id === purchaseId) router.push({ pathname: HANDOVER, params: { id } });
      }}
    />
  );
}

/** F29 · Libérée, from the list as kept. */
export function ReleasedPage() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { active, allowed, list, kept, now, retry, readNow } = useShopReservations(context);
  const one = kept?.data.items.find((each) => each.id === id) ?? null;
  const released = one ? releasedOf(one, now) : null;
  // The counter found it over, and the list kept is from before: it's read again before anything is said of it.
  const [read, setRead] = useState(false);
  const unsure = kept !== undefined && released === null && !read;
  useEffect(() => {
    if (!unsure) return;
    void readNow().then(() => {
      setRead(true);
    });
    // Once: `unsure` alone says when.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unsure]);
  const gate = useGate(context, "reservation-waiting");
  if (gate || !active) return gate;
  const back = () => {
    router.dismissTo(SALES);
  };
  if (!allowed) return <Denied context={context} what="sales" />;
  if (!kept || unsure || (released === null && list.isError))
    return (
      <ProWaiting
        header={header}
        testID="reservation-waiting"
        stopped={unsure ? null : stopOf(list, retry)}
        onBack={back}
      />
    );
  // One the list holds but not released (still reserved, handed over or closed by a case) has no page
  // here: the list, at the view that holds its card, which says where it stands (a reserved one opens the counter's M17).
  if (one && !released) return <ToHome home={one.state === "reserved" ? SALES : `${SALES}?vue=done`} />;
  const mayMoveStock = hasCapability(active.capabilities, "adjust_stock");
  return (
    <ReleasedReservation
      header={header}
      released={released}
      onMovement={
        released && one && mayMoveStock
          ? () => {
              router.push({
                pathname: RELEASED_MOVEMENT,
                params: { variant: one.variantId, condition: one.condition },
              });
            }
          : undefined
      }
      onBack={back}
    />
  );
}
