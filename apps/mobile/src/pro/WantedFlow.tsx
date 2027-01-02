// M23 as a shop uses it (Stage 7, slice 6; spec §7, §8, §18; ux §16; T1, T7, T9, T12, T18, T20, T31, T52, T54, T65, T66;
// docs/plans/stage-7-app-answer.md; src/screens/ShopWanted.tsx draws it, src/pro/wantedWords.ts words it):
// - `useWanteds`: what Accueil's « Plans d'achat » are made of, for whoever holds `answer_requests` or `publish_offers` at the
//   branch, the server's own rule (T20). Read again each time Accueil shows, and kept for reading offline.
// - `ShopWantedFlow`, one of them (`?id=`), read for the branch it was opened at. It's read again on coming back, and at its
//   last moment it's over (T1).
// - « Créer un Plan d'offre » opens M13's two pages, which answer it as they publish (src/pro/PlanEditorFlow.tsx).
//   « Proposer mon plan en cours » answers with the one that runs, as it is (T31; FQ185), under one key for every try (T54);
//   after an answer that was lost or refused the plan is read again, and says whether it's answered. For
//   `publish_offers` alone: the others read without a button.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { branchWantedQuery, branchWantedsQuery, proposePlan } from "../api/branchWanted.ts";
import { useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { retryable } from "../api/query.ts";
import { tp } from "../copy/index.ts";
import { useServerNow } from "../requests/CompareFlow.tsx";
import { ShopWantedPage } from "../screens/ShopWanted.tsx";
import { useHere } from "../session/here.ts";
import { useSession } from "../session/SessionProvider.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { useWaitDown } from "../ui/useWaitDown.ts";
import { useProContext, type BranchAccess, type ProContextState } from "./context.tsx";
import { useReadAgainOnReturn, useReadOnReturn } from "./fresh.ts";
import { useProHeader } from "./header.tsx";
import { LEADS } from "./leadRoutes.ts";
import { beginAnswer } from "./planDrafts.ts";
import { PLAN_PIECES, SHOP_PLAN } from "./planRoutes.ts";
import { failureOf, staleOf, stopOf, tooManyPro, useGate, useLost, useOpenedFor } from "./ProductsFlow.tsx";
import { firstChoice, wantedPageOf } from "./wantedWords.ts";
import { hasCapability } from "./words.ts";

/** Who reads the Plans d'achat the branch could answer. */
export const readsWanted = ({ capabilities }: BranchAccess) =>
  hasCapability(capabilities, "answer_requests") || hasCapability(capabilities, "publish_offers");

/** Those the branch could answer, for Accueil. */
export function useWanteds(branchId: string, allowed: boolean) {
  const send = useApi();
  const query = useQuery({
    queryKey: keys.branch(branchId, "wanteds"),
    queryFn: branchWantedsQuery(send, branchId),
    enabled: branchId !== "" && allowed,
  });
  useLost(query.error);
  useReadOnReturn(branchId, "wanteds", allowed, true);
  return query;
}

export function ShopWantedFlow() {
  const context = useProContext();
  const gate = useGate(context, "wanted-waiting");
  const { id } = useLocalSearchParams<{ id?: string }>();
  const wantedId = typeof id === "string" ? id : "";
  const active = context.active;
  const branchId = active?.branch.id ?? "";
  const opened = useOpenedFor(branchId);
  if (gate || !active) return gate;
  if (!readsWanted(active) || opened !== branchId || wantedId === "") return <Redirect href={LEADS} />;
  return <OneWanted key={`${branchId} ${wantedId}`} context={context} active={active} wantedId={wantedId} />;
}

/** What the last press came to, when it didn't answer. */
type Came = { text: string; wait?: number | null };

function OneWanted({
  context,
  active,
  wantedId,
}: {
  context: ProContextState;
  active: BranchAccess;
  wantedId: string;
}) {
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const focused = useIsFocused();
  const here = useHere();
  const command = useCommand();
  const { cacheTag } = useSession();
  const branchId = active.branch.id;
  const may = hasCapability(active.capabilities, "publish_offers");
  const queryKey = keys.branch(branchId, "wanted", wantedId);
  const queryFn = branchWantedQuery(send, branchId, wantedId);
  const query = useQuery({ queryKey, queryFn });
  useLost(query.error);
  useReadAgainOnReturn(branchId, "wanted", wantedId, true);
  const read = query.data?.data;
  const now = useServerNow(read?.serverTime, query.dataUpdatedAt, read ? [read.endsAt] : []);
  const view = read ? wantedPageOf(read, now) : null;
  const gone = (read && !view) || (query.error !== null && failureOf(query.error).kind === "missing");

  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [came, setCame] = useState<Came | null>(null);
  const [presses, setPresses] = useState(0);
  const waiting = useWaitDown(came, (ended) => {
    setCame((was) => (was === ended ? null : was));
  });
  // What the plan read again says stands for it: answered after all, or over.
  const told = came && !view?.answer && !gone ? came : null;
  const text = told && (waiting === null ? told.text : tooManyPro(waiting));
  useAnnounce(gone ? "gone" : null, tp("wanted.one.gone"), focused);
  useAnnounce(told ? String(presses) : null, told?.text, focused);
  useAnnounce(view?.answer ?? null, `${tp("wanted.answered")}. ${tp("wanted.one.answeredBody")}`, focused);
  const retry = () => void query.refetch();

  async function propose(campaignId: string) {
    if (busy || waiting !== null || !online) return;
    const still = here();
    setBusy(true);
    setCame(null);
    setPresses((count) => count + 1);
    try {
      const answer = await proposePlan(send, command.key(`${wantedId} ${campaignId}`), branchId, wantedId, campaignId);
      command.settle();
      // A read still out was asked before the answer.
      await client.cancelQueries({ queryKey, exact: true });
      void client.invalidateQueries({ queryKey: keys.branch(branchId, "wanteds"), exact: true });
      if (!still()) {
        // Opened again, it's asked again.
        void client.invalidateQueries({ queryKey, exact: true });
        return;
      }
      client.setQueryData(queryKey, answer);
    } catch (error) {
      command.settle(error);
      const failure = failureOf(error);
      if (failure.kind === "forbidden") void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      if (failure.kind !== "rateLimited" && still()) {
        // It says what became of it: answered after all, ended, or nothing.
        await client.cancelQueries({ queryKey, exact: true });
        await client
          .query({ queryKey, queryFn, networkMode: "always", retry: false, staleTime: 0 })
          .catch(() => undefined);
      }
      void client.invalidateQueries({ queryKey: keys.branch(branchId, "wanteds"), exact: true });
      if (!still()) {
        void client.invalidateQueries({ queryKey, exact: true });
        return;
      }
      setCame(
        failure.kind === "rateLimited"
          ? { text: tooManyPro(failure.waitSeconds), wait: failure.waitSeconds }
          : {
              text: tp(
                retryable(error)
                  ? "wanted.one.lost"
                  : failure.kind === "stateConflict" || failure.kind === "missing"
                    ? "wanted.one.cannot"
                    : failure.kind === "forbidden"
                      ? "wanted.one.forbidden"
                      : "wanted.one.refused",
              ),
            },
      );
    } finally {
      if (still()) setBusy(false);
    }
  }

  return (
    <ShopWantedPage
      header={header}
      view={gone ? null : view}
      gone={
        gone
          ? {
              onHome: () => {
                void client.invalidateQueries({ queryKey: keys.branch(branchId, "wanteds"), exact: true });
                router.dismissTo(LEADS);
              },
            }
          : null
      }
      stopped={read || gone ? null : stopOf(query, retry)}
      stale={read && !gone ? staleOf(query.data?.at ?? read.serverTime, online, [query], retry) : null}
      refreshing={null}
      chosen={picked ?? (view && firstChoice(view.choices))}
      onChoose={(registration) => {
        setPicked(registration);
        setCame(null);
      }}
      answer={
        may
          ? {
              onCreate: (produit) => {
                beginAnswer(cacheTag, branchId, produit, wantedId);
                router.push({ pathname: PLAN_PIECES, params: { produit } }, { withAnchor: true });
              },
              onPropose: (campaignId) => void propose(campaignId),
              busy,
              notice: text ? { text, said: String(presses) } : null,
              waiting: waiting !== null,
              offline: !online,
            }
          : null
      }
      onPlan={
        may || hasCapability(active.capabilities, "view_settlements")
          ? (planId) => {
              router.push({ pathname: SHOP_PLAN, params: { id: planId } }, { withAnchor: true });
            }
          : null
      }
    />
  );
}
