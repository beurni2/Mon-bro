// A shop's cases as a person uses them (Stage 4, slice 6a; M19; ux §15, §26; spec §17, §18; T1, T6, T7, T9, T14, T20,
// T52, T54; FQ128; docs/plans/stage-4-app-shop-disputes.md), for the branch's owner, its manager and its finance role;
// each reads only the kinds its role allows (src/pro/caseWords.ts `mayReadCase`), and anyone else asks for nothing.
// - « Assistance » lists them; a case opens in Boutique, or over « Bloqué » in Ventes, so Back leads where it was opened.
// - Each is read again when it shows, in memory only (T14); read, then offline or failed: as last read, with when.
// - The answer goes under one key for every try, and what was sent stays as it was until its fate is known (T54).
//   STATE_CONFLICT means the case moved on: it's read again and shown as it is, and what wasn't sent is said. An answer
//   may be an earlier try's, replayed as it was then: the case is read again after each.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState, type ComponentRef } from "react";
import type { Pressable } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { retryable } from "../api/query.ts";
import { answerShopCase, shopCaseQuery, shopCasesQuery, type ShopAnswer } from "../api/shopCases.ts";
import { tp } from "../copy/index.ts";
import { useAndroidBack } from "../nav/back.ts";
import { failureOf } from "../prefs/save.ts";
import { JUDGED, photoRefused } from "../requests/CaseFormFlow.tsx";
import { useEvidence } from "../requests/evidence.ts";
import { waitText } from "../screens/failures.ts";
import { CasesPage, ShopCasePage } from "../screens/ShopCases.tsx";
import type { SendNotice } from "../screens/Support.tsx";
import { useHere } from "../session/here.ts";
import { useAnnounce, useFocusOnClose } from "../ui/a11y.ts";
import { caseListOf, mayReadCase, mayReadCases, shopCaseViewOf } from "./caseWords.ts";
import { useProContext, type BranchAccess, type ProContextState } from "./context.tsx";
import { Denied } from "./DeniedFlow.tsx";
import { useReadOnReturn } from "./fresh.ts";
import { useProHeader } from "./header.tsx";
import { useMoney } from "./MoneyFlow.tsx";
import { useGate } from "./ProductsFlow.tsx";

export const CASES = "/pro/boutique/assistance";
const CASE = "/pro/boutique/assistance/dossier";

/** Whether any of the active branch's cases is this person's to read (T20). */
export const readsCases = (context: ProContextState) =>
  context.active !== null && mayReadCases(context.active.capabilities);

function useShopCases(branchId: string, allowed: boolean) {
  const send = useApi();
  return useQuery({
    queryKey: keys.branch(branchId, "cases"),
    queryFn: shopCasesQuery(send, branchId),
    enabled: allowed,
  });
}

/** The way to « Assistance » from Boutique, once the shop has a case this person may read; none until then. */
export function useWayToCases(active: BranchAccess | null): (() => void) | undefined {
  const router = useRouter();
  const branchId = active?.branch.id ?? "";
  const capabilities = active?.capabilities ?? [];
  const allowed = active !== null && mayReadCases(capabilities);
  const query = useShopCases(branchId, allowed);
  useReadOnReturn(branchId, "cases", allowed, true);
  if (!allowed || !query.data?.data?.items.some((one) => mayReadCase(one.kind, capabilities))) return undefined;
  return () => {
    router.push(CASES);
  };
}

/** M19 / Assistance. */
export function CasesScreen() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const branchId = context.active?.branch.id ?? "";
  const allowed = readsCases(context);
  const query = useShopCases(branchId, allowed);
  const { read, now, stops } = useMoney("cases", query, branchId, allowed);
  const failed =
    read === null && !query.isFetching ? { offline: false, onRetry: () => void query.refetch() } : stops.failed;
  const gate = useGate(context, "cases-gate");
  if (gate) return gate;
  if (!context.active || !allowed) return <Denied context={context} what="cases" />;
  return (
    <CasesPage
      header={header}
      view={read ? caseListOf(read.items, context.active.capabilities, now) : null}
      {...stops}
      failed={failed}
      onOpen={(id) => {
        router.push({ pathname: CASE, params: { id } });
      }}
    />
  );
}

/** M19 / Preuves and M19 / Décision. */
export function ShopCaseScreen() {
  const context = useProContext();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const gate = useGate(context, "shop-case-gate");
  if (gate) return gate;
  if (!context.active || !readsCases(context)) return <Denied context={context} what="cases" />;
  const caseId = typeof id === "string" ? id : "";
  // Another branch, or another case, starts from its own read and an empty field.
  return (
    <ShopCaseOf
      key={`${context.active.branch.id}:${caseId}`}
      context={context}
      active={context.active}
      caseId={caseId}
    />
  );
}

/** What became of a send that didn't succeed. `held`: an earlier try's answer is unknown, and only a refusal that
 * judged this one (`JUDGED`) settles it. */
function noticeOf(error: unknown, held: boolean): SendNotice {
  const failure = failureOf(error);
  if (retryable(error) || (held && !JUDGED.includes(failure.kind)))
    return { text: tp("cases.unconfirmed"), wait: true };
  if (failure.kind === "rateLimited")
    return {
      text:
        failure.waitSeconds === null
          ? tp("cases.tooManyLater")
          : tp("cases.tooMany", { time: waitText(failure.waitSeconds) }),
      wait: true,
    };
  if (failure.kind === "rule" && failure.code === "MEDIA_NOT_READY")
    return { text: tp("attach.errors.slow"), wait: true };
  return { text: tp("cases.notSent"), wait: false };
}

/** What's written about a case, in this phone's memory alone until it's sent (T14): the page may close before a send's
 * answer comes. `lost`: what a send took with it, whose answer isn't known. It goes with the right to read the case
 * (src/api/cache.ts `NEEDS`). */
type Draft = { text: string; uploadId: string | null; lost: (ShopAnswer & { key: string }) | null };
const EMPTY: Draft = { text: "", uploadId: null, lost: null };
const bodyOf = ({ text, photoId }: ShopAnswer) => JSON.stringify([text, photoId]);

type CaseProps = { context: ProContextState; active: BranchAccess; caseId: string };

function ShopCaseOf({ context, active, caseId }: CaseProps) {
  const header = useProHeader(context);
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const here = useHere();
  const branchId = active.branch.id;
  const caseKey = keys.branch(branchId, "case", caseId);
  const draftKey = keys.branch(branchId, "case-draft", caseId);
  const query = useQuery({ queryKey: caseKey, queryFn: shopCaseQuery(send, branchId, caseId), enabled: caseId !== "" });
  const { read, now, stops } = useMoney("case", query, branchId, caseId !== "", caseId);
  const one = read && mayReadCase(read.kind, active.capabilities) ? read : null;
  const gone = caseId === "" || (query.data !== undefined && one === null);
  const view = one ? shopCaseViewOf(one, now) : null;

  const [kept] = useState(() => client.getQueryData<Draft>(draftKey) ?? EMPTY);
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState(kept.text);
  /** What a try sent, held while its answer is unknown: it goes again as it was. */
  const [lost, setLost] = useState<ShopAnswer | null>(kept.lost);
  const [notice, setNotice] = useState<SendNotice | null>(null);
  /** What a send did, said until the case is decided, or no longer is: then it says so itself. */
  const [told, setTold] = useState<{ text: string; decided: boolean } | null>(null);
  const [tries, setTries] = useState(0);
  const [busy, setBusy] = useState(false);
  const flying = useRef(false);
  const command = useCommand(kept.lost && { key: kept.lost.key, body: bodyOf(kept.lost) });
  const keep = (change: Partial<Draft>) => {
    client.setQueryData<Draft>(draftKey, (was) => ({ ...(was ?? EMPTY), ...change }));
  };
  /** Changed by an answer that may come once the page is closed: never written anew, so nothing comes back into the
   * memory that signing out, or a right taken away, emptied (T14, T20). */
  const amend = (change: Partial<Draft>) => {
    client.setQueryData<Draft>(draftKey, (was) => was && { ...was, ...change });
  };
  const evidence = useEvidence(
    kept.uploadId,
    (uploadId) => {
      (uploadId === null ? amend : keep)({ uploadId });
    },
    active.branch.merchant_id,
  );
  const opener = useRef<ComponentRef<typeof Pressable> | null>(null);
  const said = told && told.decided === (one !== null && one.decision !== null) ? told.text : null;
  useAnnounce(notice ? `notice:${String(tries)}` : null, notice?.text ?? "");
  useAnnounce(said ? `told:${String(tries)}` : null, said ?? "");

  const asked = view?.question != null;
  const kind = !view?.mayAdd ? null : asked ? "answer" : adding || lost ? "add" : null;
  useFocusOnClose(kind === "add", opener);
  // A photo on its way, or that failed, is waited for or taken off: it never goes missing unsaid.
  const settled = evidence.photo.kind === "none" || evidence.photo.kind === "sent" || evidence.photo.kind === "gone";
  const written = lost?.text ?? text;
  const ready = lost !== null || (settled && (text.trim() !== "" || evidence.uploadId !== null));

  async function sendIt() {
    if (flying.current || !online || kind === null || !ready) return;
    const tried: ShopAnswer = lost ?? { text: text.trim(), photoId: evidence.uploadId };
    const sent = tp(`cases.${kind}.sent`);
    flying.current = true;
    setBusy(true);
    setNotice(null);
    setTold(null);
    setTries((was) => was + 1);
    const still = here();
    const key = command.key(bodyOf(tried));
    keep({ lost: { ...tried, key } });
    try {
      const answer = await answerShopCase(send, key, branchId, caseId, tried);
      command.settle();
      client.removeQueries({ queryKey: draftKey, exact: true });
      // A read on its way would put the case back as it was: it's cancelled first. Then it's read again.
      await client.cancelQueries({ queryKey: caseKey, exact: true });
      if (still()) client.setQueryData(caseKey, answer);
      for (const what of ["cases", "dashboard"])
        void client.invalidateQueries({ queryKey: keys.branch(branchId, what), exact: true });
      void client.invalidateQueries({ queryKey: caseKey, exact: true });
      setLost(null);
      setAdding(false);
      setText("");
      evidence.remove();
      setTold({ text: sent, decided: answer.data.decision !== null });
    } catch (error) {
      const failure = failureOf(error);
      const judged = JUDGED.includes(failure.kind);
      // A refusal that judged nothing leaves a lost try as unknown as it was: its key stays (T54).
      if (lost === null || judged) command.settle(error);
      if (retryable(error)) setLost(tried);
      else if (judged || lost === null) {
        setLost(null);
        amend({ lost: null });
      }
      if (photoRefused(failure)) evidence.lapse();
      else if (failure.kind === "stateConflict" || failure.kind === "missing") {
        void client.invalidateQueries({ queryKey: keys.branch(branchId, "cases"), exact: true });
        const now = (await query.refetch()).data?.data ?? null;
        // Nothing more can be written: what was belongs to the case as it stood before.
        if (!now?.canAdd) {
          client.removeQueries({ queryKey: draftKey, exact: true });
          setText("");
          evidence.remove();
        }
        setTold({ text: tp("cases.moved"), decided: now !== null && now.decision !== null });
      } else {
        // The role changed meanwhile: what it may read is read again, and this page goes with it (T20).
        if (failure.kind === "forbidden") void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
        setNotice(noticeOf(error, lost !== null));
      }
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }

  const close = () => {
    if (busy) return;
    setAdding(false);
    setNotice(null);
  };
  // Android's Back closes what's being added first; its words stay.
  const closes = kind === "add" && lost === null;
  useAndroidBack(closes ? close : null);

  return (
    <ShopCasePage
      header={header}
      view={view}
      gone={gone}
      {...stops}
      told={said}
      answering={
        kind === null
          ? null
          : {
              kind,
              text: written,
              onText: (typed) => {
                if (lost) return;
                setText(typed);
                keep({ text: typed });
                setNotice(null);
              },
              photo: evidence.photo,
              onPick: evidence.pick,
              onPhotoAgain: evidence.retry,
              onPhotoRemove: evidence.remove,
              notice: notice ?? (lost ? { text: tp("cases.unconfirmed"), wait: true } : null),
              held: lost !== null,
              busy,
              offline: !online,
              ready,
              onSend: () => {
                void sendIt();
              },
              onCancel: closes ? close : null,
            }
      }
      onAdd={() => {
        setTold(null);
        setAdding(true);
      }}
      openerRef={opener}
    />
  );
}
