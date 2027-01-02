// M14, M15 and Produits' « Plans d'offre » (Stage 6, slice 8; spec §10, §12, §18; ux §16, §17; T1, T7, T9, T20, T34, T37,
// T43, T54; docs/plans/stage-6-app-shop-plan.md; src/screens/ShopPlan.tsx draws them, src/pro/shopPlanWords.ts words
// them):
// - A plan is read for whoever holds `publish_offers` or `view_settlements` at the branch (the server's own rule); it's
//   cancelled, or another begun from its prices, for `publish_offers` alone (T20). A plan opened for a branch is that
//   branch's: once another is active, Produits takes its place.
// - Others pay meanwhile: in front, it's read again every half-minute, at each of its instants and on coming back to
//   it, and an older copy says its time until then; what it becomes is said by ear. It's never kept on the phone.
// - « Annuler le plan »: asked in a sheet with what goes back, read again before it can be confirmed, then sent under
//   one key. After an answer that never came, the sheet says so at once and the plan is read again, which says whether
//   it's cancelled; a press after it sends the same. The server judges whether it still can be.
// - « Confirmer cette adresse » (FQ176): the branch has moved, and nobody new joins until its shop says that they collect
//   there. The address read is what's sent, under one key; another since is refused, and read again.
// - « Refaire un plan avec ces prix » never writes over another begun for that product: that one is taken up again.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import {
  branchPlanQuery,
  branchPlansQuery,
  cancelPlan,
  confirmPlanAddress,
  type ShopPlan,
} from "../api/branchPlans.ts";
import { useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { FailureError, retryable, type Fetched } from "../api/query.ts";
import { tp } from "../copy/index.ts";
import { useReadAgain } from "../daily/read.ts";
import { FOLLOW_MS, isAged, useNews } from "../plans/follow.ts";
import { endsOfPlan, pastOfPlan } from "../plans/planWords.ts";
import { failureOf, isRule } from "../prefs/save.ts";
import { readAgain, useServerNow } from "../requests/CompareFlow.tsx";
import type { Stopped } from "../screens/Register.tsx";
import { ShopPlanPage, type ShopPlansProps } from "../screens/ShopPlan.tsx";
import { useHere } from "../session/here.ts";
import { useSession } from "../session/SessionProvider.tsx";
import { SITE_URL } from "../session/site.ts";
import { sharePlan } from "../plans/share.ts";
import { useAnnounce } from "../ui/a11y.ts";
import { useProContext } from "./context.tsx";
import { useProHeader } from "./header.tsx";
import { beginAlone, fillPlan, planDraft, usePlanDraft, usePlansFull, usePlansUnread } from "./planDrafts.ts";
import { NEW_PLAN, type PlanFields } from "./planForm.ts";
import { OFFERS, PLAN_PIECES, PLAN_SALES, SHOP_PLAN } from "./planRoutes.ts";
import { staleOf, stopOf, tooManyPro, useGate, useLost, useOpenedFor } from "./ProductsFlow.tsx";
import {
  fieldsOfPlan,
  isRunning,
  moves,
  shopPlanLineOf,
  shopPlanNews,
  shopPlanViewOf,
  shopStageAt,
} from "./shopPlanWords.ts";
import { ToHome } from "./ToHome.tsx";
import { hasCapability } from "./words.ts";

/** Who reads the branch's plans, who may cancel one, and who counts its stock (T20). */
export function usePlanRights() {
  const context = useProContext();
  const active = context.active;
  const holds = (capability: "publish_offers" | "view_settlements" | "adjust_stock" | "confirm_pickups") =>
    active !== null && hasCapability(active.capabilities, capability);
  const may = holds("publish_offers");
  return {
    context,
    active,
    branchId: active?.branch.id ?? "",
    may,
    reads: may || holds("view_settlements"),
    counts: holds("adjust_stock"),
    /** Who reads what's left to hand over of one (FQ140). */
    handsOver: may || holds("confirm_pickups"),
  };
}

const NO_LIST = new FailureError({ kind: "missing", param: null });

/** How many of those over Produits shows before « Voir les plans plus anciens ». */
const LAST = 3;

/** Produits' own plans, for whoever may read them. */
export function useShopPlans(): {
  /** Null until they're read, to whoever may not read them, and when there are none. */
  plans: ShopPlansProps | null;
  /** Whether what's asked for is known: there are some, or there are none. */
  known: boolean;
  stopped: Stopped | null;
  /** The read behind what's shown, when it was answered, and whether that's too old to pass for now. */
  read: { error: unknown; at: string | null; aged: boolean } | null;
  retry: () => void;
} {
  const { branchId, reads } = usePlanRights();
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const enabled = useIsFocused() && reads && branchId !== "";
  const [older, setOlder] = useState("");
  const queryKey = keys.branch(branchId, "plans");
  const queryFn = branchPlansQuery(send, branchId);
  const query = useQuery({
    queryKey,
    queryFn,
    enabled,
    refetchInterval: ({ state }) => (state.data?.data.items.some(isRunning) ? FOLLOW_MS : false),
  });
  const read = reads ? query.data?.data : undefined;
  const readAt = read?.serverTime ?? "";
  // No such list: the server has none yet, or the branch is gone, which Espace Pro's context says.
  useLost(read && readAt === "" ? NO_LIST : query.error);
  const items = read?.items ?? [];
  const now = useServerNow(
    read?.serverTime,
    query.dataUpdatedAt,
    items.flatMap((one) => endsOfPlan(one, readAt)),
  );
  useReadAgain(
    client,
    queryKey,
    items.reduce((sum, one) => sum + pastOfPlan(one, readAt, now), 0),
    enabled,
  );
  const retry = () => {
    if (reads) readAgain(client, queryKey, queryFn);
  };
  if (!reads) return { plans: null, known: true, stopped: null, read: null, retry };
  if (!read) return { plans: null, known: false, stopped: stopOf(query, retry), read: null, retry };
  const running = items.filter(isRunning);
  const over = items.filter((one) => !isRunning(one));
  const shown = [...running, ...(older === branchId ? over : over.slice(0, LAST))];
  return {
    plans:
      shown.length === 0
        ? null
        : {
            items: shown.map((one) => shopPlanLineOf(one, now, readAt)),
            simulated: shown.some((one) => one.simulated),
            onOlder:
              shown.length === items.length
                ? null
                : () => {
                    setOlder(branchId);
                  },
            onOpen: (id) => {
              router.push({ pathname: SHOP_PLAN, params: { id } });
            },
          },
    known: true,
    stopped: null,
    // No list at all has no time of its own.
    read:
      readAt === ""
        ? null
        : { error: query.error, at: query.data?.at ?? readAt, aged: shown.some(isRunning) && isAged(readAt, now) },
    retry,
  };
}

const isSame = (one: PlanFields, other: PlanFields) => JSON.stringify(one) === JSON.stringify(other);

/** M14 and M15: what's asked, sent and said of one plan is never another's. */
export function ShopPlanFlow() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const planId = typeof id === "string" ? id : "";
  return <OnePlan key={planId} planId={planId} />;
}

function OnePlan({ planId }: { planId: string }) {
  const { context, active, branchId, may, reads, counts, handsOver } = usePlanRights();
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const focused = useIsFocused();
  const here = useHere();
  const command = useCommand();
  const moving = useCommand();
  const { cacheTag } = useSession();
  const unread = usePlansUnread(cacheTag);
  const opened = useOpenedFor(branchId);
  const own = reads && opened === branchId;
  const enabled = own && focused && planId !== "";
  const queryKey = keys.branch(branchId, "plan", planId);
  const queryFn = branchPlanQuery(send, branchId, planId);
  const query = useQuery({
    queryKey,
    queryFn,
    enabled,
    refetchInterval: ({ state }) => (state.data?.data && moves(state.data.data) ? FOLLOW_MS : false),
  });
  useLost(query.error);
  const plan = own ? (query.data?.data ?? null) : null;
  const gone = planId === "" || query.data?.data === null;
  const readAt = plan?.serverTime ?? "";
  const now = useServerNow(plan?.serverTime, query.dataUpdatedAt, plan ? endsOfPlan(plan, readAt) : []);
  useReadAgain(client, queryKey, plan ? pastOfPlan(plan, readAt, now) : 0, enabled);
  const view = plan && shopPlanViewOf(plan, now, { may, counts });
  const asked = view?.cancel ?? null;
  const registration = plan?.registration ?? "";
  const draft = usePlanDraft(branchId, registration);
  const full = usePlansFull(branchId, registration);
  const prefill = plan && fieldsOfPlan(plan);
  // One begun for this product, and not just these prices taken up a moment ago.
  const resume =
    !unread && (draft.sent !== null || !(isSame(draft.fields, NEW_PLAN) || (prefill && isSame(draft.fields, prefill))));

  const [asking, setAsking] = useState(false);
  /** The question waits for what cancelling would do now. */
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [told, setTold] = useState<string | null>(null);
  /** How many presses changed nothing: each has its words said. */
  const [presses, setPresses] = useState(0);
  const flying = useRef(false);
  const [confirming, setConfirming] = useState(false);
  const [moveTold, setMoveTold] = useState<string | null>(null);
  const moveNotice = view?.move ? moveTold : null;
  // What a press came to goes once the plan is over: the page says what became of it.
  const notice = plan && isRunning(plan) ? told : null;
  const stage = plan && shopStageAt(plan, now, readAt);
  useNews(gone ? "gone" : stage, gone ? tp("plans.own.gone") : view ? shopPlanNews(view) : undefined, focused);
  // Once it can't be cancelled, nothing is asked: were it possible again, it's asked anew.
  if (asking && !busy && asked === null) setAsking(false);
  // Said once it's read, and again if it changes while it's asked: someone has just paid.
  useAnnounce(asking && !checking && asked ? asked.spoken : null, asked?.spoken, focused);
  useAnnounce(notice ? String(presses) : null, notice ?? undefined, focused);
  useAnnounce(moveNotice ? String(presses) : null, moveNotice ?? undefined, focused);

  const gate = useGate(context, "shop-plan-waiting");
  if (gate || !active) return gate;
  if (!own) return <ToHome home={OFFERS} />;

  /** What the plan is now, read once: one still out, with its own retries, isn't waited for. */
  const readNow = async () => {
    await client.cancelQueries({ queryKey, exact: true });
    await client.query({ queryKey, queryFn, networkMode: "always", retry: false, staleTime: 0 }).catch(() => undefined);
  };

  async function ask() {
    const still = here();
    setTold(null);
    setAsking(true);
    setChecking(true);
    await readNow();
    if (still()) setChecking(false);
  }

  /** Its line in Produits is read again; one read of it still out was asked before the answer. False once the page is
   * another's. */
  const changed = async (still: () => boolean) => {
    await client.cancelQueries({ queryKey, exact: true });
    if (!still()) return false;
    void client.invalidateQueries({ queryKey: keys.branch(branchId, "plans"), exact: true });
    return true;
  };

  async function confirmAddress() {
    const address = view?.move?.address;
    if (flying.current || address === undefined || !online) return;
    const still = here();
    flying.current = true;
    setConfirming(true);
    setMoveTold(null);
    try {
      const answer = await confirmPlanAddress(send, moving.key(`${planId} ${address}`), branchId, planId, address);
      moving.settle();
      if (await changed(still)) client.setQueryData<Fetched<ShopPlan | null>>(queryKey, answer);
    } catch (error) {
      moving.settle(error);
      const failure = failureOf(error);
      if (!(await changed(still))) return;
      if (failure.kind === "forbidden") void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      // What the plan has become, and the branch's address now, are read behind what's said.
      if (failure.kind !== "rateLimited") void readNow();
      setMoveTold(
        failure.kind === "rateLimited"
          ? tooManyPro(failure.waitSeconds)
          : tp(
              retryable(error)
                ? "plans.own.move.unknown"
                : isRule(error, "PREVIEW_STALE")
                  ? "plans.own.move.changed"
                  : failure.kind === "stateConflict"
                    ? "plans.own.move.conflict"
                    : failure.kind === "forbidden"
                      ? "plans.own.move.forbidden"
                      : "plans.own.move.refused",
            ),
      );
      setPresses((count) => count + 1);
    } finally {
      flying.current = false;
      if (still()) setConfirming(false);
    }
  }

  async function cancel() {
    if (flying.current || !plan || !online) return;
    const still = here();
    flying.current = true;
    setBusy(true);
    setTold(null);
    const tell = (words: string) => {
      setTold(words);
      setPresses((count) => count + 1);
    };
    // Its pieces are free again, or may be.
    const moved = async () => {
      if (!(await changed(still))) return false;
      void client.invalidateQueries({ queryKey: keys.branch(branchId, "stock") });
      // Its product may have another plan (FQ175): what was said of it isn't true any more.
      void client.resetQueries({ queryKey: keys.branch(branchId, "plan-check") });
      return true;
    };
    try {
      const answer = await cancelPlan(send, command.key(plan.id), branchId, plan.id);
      command.settle();
      if (!(await moved())) return;
      client.setQueryData<Fetched<ShopPlan | null>>(queryKey, answer);
      setAsking(false);
    } catch (error) {
      command.settle(error);
      const failure = failureOf(error);
      if (failure.kind === "rateLimited") {
        // Too many tries judged nothing: what was last read of the plan still holds.
        if (still()) tell(tooManyPro(failure.waitSeconds));
        return;
      }
      if (!(await moved())) return;
      if (failure.kind === "forbidden") void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      // The answer is said at once; what the plan has become is read behind it.
      void readNow();
      if (!retryable(error)) setAsking(false);
      tell(
        tp(
          retryable(error)
            ? "plans.own.cancel.unknown"
            : failure.kind === "forbidden"
              ? "plans.own.cancel.forbidden"
              : failure.kind === "stateConflict"
                ? "plans.own.cancel.conflict"
                : "plans.own.cancel.refused",
        ),
      );
    } finally {
      flying.current = false;
      if (still()) setBusy(false);
    }
  }

  const retry = () => {
    readAgain(client, queryKey, queryFn);
  };
  const at = query.data?.at ?? readAt;
  const stale = plan ? staleOf(at, online, [query], retry) : null;
  return (
    <ShopPlanPage
      header={header}
      view={view}
      gone={
        gone
          ? {
              onOffers: () => {
                router.dismissTo(OFFERS);
              },
            }
          : null
      }
      stopped={gone || plan ? null : stopOf(query, retry)}
      stale={stale}
      since={stale || (plan && moves(plan) && isAged(readAt, now)) ? at : null}
      offline={!online}
      onStock={() => {
        if (!plan) return;
        router.push(
          { pathname: "/pro/produits/article", params: { variant: plan.card.id, condition: plan.condition } },
          { withAnchor: true },
        );
      }}
      onSales={
        handsOver && plan?.result && plan.result.toHandOver > 0
          ? () => {
              router.push({ pathname: PLAN_SALES, params: { id: plan.id } });
            }
          : null
      }
      onShare={
        view && SITE_URL !== null
          ? () => {
              // What anyone reads of it, nothing of what the shop alone does (T9).
              const { name, zone } = active.branch;
              sharePlan({
                id: planId,
                title: view.card.title,
                exact: view.card.line,
                shop: tp("branches.scope", { business: name, zone: zone.name }),
                simulated: view.simulated,
              });
            }
          : null
      }
      again={{
        resume,
        // Beginning one more takes the place of the oldest: it's said before the press.
        full: !resume && full,
        onAgain: () => {
          if (!plan) return;
          // One already begun for this product stays as it was typed.
          beginAlone(branchId, plan.registration);
          const { fields, sent } = planDraft(branchId, plan.registration);
          if (!unread && !sent && isSame(fields, NEW_PLAN))
            fillPlan(cacheTag, branchId, plan.registration, {
              patch: fieldsOfPlan(plan),
              // Its first price held from a minimum, which a new plan hasn't.
              said: { filled: [], left: [], minimum: plan.minimum > 1, seen: [] },
              gone: [],
            });
          router.push({ pathname: PLAN_PIECES, params: { produit: plan.registration } });
        },
      }}
      move={{ busy: confirming, notice: moveNotice, onConfirm: () => void confirmAddress() }}
      cancel={{
        asking,
        checking,
        busy,
        notice,
        onAsk: () => void ask(),
        onConfirm: () => void cancel(),
        onKeep: () => {
          setAsking(false);
        },
      }}
    />
  );
}
