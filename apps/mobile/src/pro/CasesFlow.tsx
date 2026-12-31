// A shop's cases as a person uses them (Stage 4, slices 6a and 6b; M19; ux §15, §26; spec §17, §18; T1, T6, T7, T9, T14,
// T20, T52, T54; FQ128; docs/plans/stage-4-app-shop-disputes.md, docs/plans/stage-4-app-shop-cases.md), for the branch's
// owner, its manager and its finance role; each reads only the kinds its role allows (src/pro/caseWords.ts `mayReadCase`),
// and anyone else asks for nothing.
// - « Assistance » lists them; a case opens in Boutique, or over « Bloqué » in Ventes, so Back leads where it was opened.
// - Each is read again when it shows, in memory only (T14); read, then offline or failed: as last read, with when.
// - What the shop writes goes by src/pro/writing.ts: once, whatever is lost on the way (T54). STATE_CONFLICT means the case
//   moved on: it's read again and shown as it is, and what wasn't sent is said. An answer may be an earlier try's,
//   replayed as it was then: the case is read again after each.
// - A decision is contested once, by whoever manages the branch: a second field, apart from a precision's.
// - A new case is about a blocked sale or the restriction, and leads to its page. When one is open already the page says
//   so and leads there, what was written kept for it.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import type { Pressable } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import type { Fetched } from "../api/query.ts";
import {
  answerShopCase,
  contestShopCase,
  openShopCase,
  shopCaseQuery,
  shopCasesQuery,
  type CaseAbout,
  type ShopCase,
  type ShopCaseSummary,
  type Written,
} from "../api/shopCases.ts";
import { blockedMoneyQuery } from "../api/shopMoney.ts";
import { tp } from "../copy/index.ts";
import { useAndroidBack } from "../nav/back.ts";
import type { Stops } from "../screens/Money.tsx";
import { CasesPage, NewCasePage, ShopCasePage } from "../screens/ShopCases.tsx";
import { useAnnounce, useFocusOnClose } from "../ui/a11y.ts";
import {
  caseListOf,
  mayOpenCase,
  mayReadCase,
  mayReadCases,
  newCaseOf,
  shopCaseViewOf,
  type NewCaseView,
} from "./caseWords.ts";
import { useOpensCases, useShopCases } from "./casesRead.ts";
import { useProContext, type BranchAccess, type ProContextState } from "./context.tsx";
import { Denied } from "./DeniedFlow.tsx";
import { useReadOnReturn } from "./fresh.ts";
import { useProHeader } from "./header.tsx";
import { readsMoney, useMoney } from "./MoneyFlow.tsx";
import { useGate } from "./ProductsFlow.tsx";
import { EMPTY, joined, useWriting, type Draft } from "./writing.ts";

export const CASES = "/pro/boutique/assistance";
const CASE = "/pro/boutique/assistance/dossier";
/** A case opened from « Bloqué » stays over it, in Ventes. */
const SALE_CASE = "/pro/boutique/argent/dossier";

/** Whether any of the active branch's cases is this person's to read (T20). */
export const readsCases = (context: ProContextState) =>
  context.active !== null && mayReadCases(context.active.capabilities);

/** What's still open about the restriction, if anything. */
const aboutRestriction = (one: ShopCaseSummary) => one.kind === "restriction" && one.state !== "resolved";

/** The ways from Boutique: to « Assistance », once the shop has a case this person may read; and, for a restricted shop's
 * « Contacter l'assistance », to the case about the restriction, the one that's open or a new one, unless the server has
 * no cases yet. */
export function useWaysToCases(active: BranchAccess | null): {
  list: (() => void) | undefined;
  restriction: (() => void) | undefined;
} {
  const router = useRouter();
  const branchId = active?.branch.id ?? "";
  const capabilities = active?.capabilities ?? [];
  const allowed = active !== null && mayReadCases(capabilities);
  const query = useShopCases(branchId, allowed);
  useReadOnReturn(branchId, "cases", allowed, true);
  const opens = useOpensCases(active);
  const cases = allowed ? query.data?.data?.items : undefined;
  const open = cases?.find(aboutRestriction);
  return {
    list: cases?.some((one) => mayReadCase(one.kind, capabilities))
      ? () => {
          router.push(CASES);
        }
      : undefined,
    restriction: opens
      ? () => {
          if (open) router.push({ pathname: CASE, params: { id: open.id } });
          else router.push("/pro/boutique/assistance/nouveau");
        }
      : undefined,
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

/** What an answer brought is kept, and read again: it may be an earlier try's. A read on its way would put the case back as
 * it was: it's cancelled first. */
function useLanding(branchId: string) {
  const client = useQueryClient();
  return async (answer: Fetched<ShopCase>, still: () => boolean) => {
    const caseKey = keys.branch(branchId, "case", answer.data.id);
    await client.cancelQueries({ queryKey: caseKey, exact: true });
    if (still()) client.setQueryData(caseKey, answer);
    for (const what of ["cases", "dashboard", "blocked"])
      void client.invalidateQueries({ queryKey: keys.branch(branchId, what), exact: true });
    void client.invalidateQueries({ queryKey: caseKey, exact: true });
  };
}

/** What « Contacter l'assistance » did, said once by the case it leads to: it was just opened, or was open already, Mon
 * Bro's question waiting there or not. In memory alone, never in the address. */
type News = { what: "sent" | "already" | "asked"; decided: boolean };
const newsKey = (branchId: string, caseId: string) => keys.branch(branchId, "case-news", caseId);
/** A precision's own words, apart from an answer's: what's added is never sent as the answer to a question. */
const precisionKey = (branchId: string, caseId: string) => keys.branch(branchId, "case-draft", `${caseId}:add`);

type CaseProps = { context: ProContextState; active: BranchAccess; caseId: string };

function ShopCaseOf({ context, active, caseId }: CaseProps) {
  const header = useProHeader(context);
  const send = useApi();
  const client = useQueryClient();
  const branchId = active.branch.id;
  const caseKey = keys.branch(branchId, "case", caseId);
  const query = useQuery({ queryKey: caseKey, queryFn: shopCaseQuery(send, branchId, caseId), enabled: caseId !== "" });
  const { read, now, stops } = useMoney("case", query, branchId, caseId !== "", caseId);
  const one = read && mayReadCase(read.kind, active.capabilities) ? read : null;
  const gone = caseId === "" || (query.data !== undefined && one === null);
  const view = one ? shopCaseViewOf(one, now) : null;
  const mayContest = one !== null && one.canAppeal && mayOpenCase(active.capabilities);

  const [news] = useState(() => client.getQueryData<News>(newsKey(branchId, caseId)) ?? null);
  useEffect(() => {
    client.removeQueries({ queryKey: newsKey(branchId, caseId), exact: true });
  }, [client, branchId, caseId]);
  /** The field the person opened: Mon Bro's question opens its own. */
  const [writing, setWriting] = useState<"add" | "contest" | null>(news && news.what !== "sent" ? "add" : null);
  /** What a send did, said until the case is decided, or no longer is: then it says so itself. */
  const [told, setTold] = useState<{ text: string; decided: boolean } | null>(
    news && { text: tp(`cases.new.${news.what}`), decided: news.decided },
  );
  const landed = useLanding(branchId);
  const asked = view?.question != null;
  const common = {
    merchantId: active.branch.merchant_id,
    onTry: () => {
      setTold(null);
    },
  };
  /** Its own field closes; another one opened meanwhile stays. */
  const sentAs = (words: string, mine: typeof writing) => async (answer: Fetched<ShopCase>, still: () => boolean) => {
    await landed(answer, still);
    setWriting((was) => (was === mine ? null : was));
    setTold({ text: words, decided: answer.data.decision !== null });
  };
  const movedOn = (open: (one: ShopCase) => boolean) => async () => {
    void client.invalidateQueries({ queryKey: keys.branch(branchId, "cases"), exact: true });
    const is = (await query.refetch()).data?.data ?? null;
    setTold({ text: tp("cases.moved"), decided: is !== null && is.decision !== null });
    return is !== null && open(is);
  };
  const message = {
    ...common,
    post: (key: string, written: Written) => answerShopCase(send, key, branchId, caseId, written),
    onMoved: movedOn((is) => is.canAdd),
  };
  const answer = useWriting({
    ...message,
    draftKey: keys.branch(branchId, "case-draft", caseId),
    onSent: asked ? sentAs(tp("cases.answer.sent"), null) : sentAs(tp("cases.add.sent"), "add"),
  });
  const precision = useWriting({
    ...message,
    draftKey: precisionKey(branchId, caseId),
    onSent: sentAs(tp("cases.add.sent"), "add"),
  });
  const appeal = useWriting({
    ...common,
    draftKey: keys.branch(branchId, "case-draft", `${caseId}:appeal`),
    post: (key, { text }) => contestShopCase(send, key, branchId, caseId, text),
    onSent: sentAs(tp("cases.contest.sent"), "contest"),
    onMoved: movedOn((is) => is.canAppeal),
  });
  const opener = useRef<ComponentRef<typeof Pressable> | null>(null);
  const contester = useRef<ComponentRef<typeof Pressable> | null>(null);
  const said = told && told.decided === (one !== null && one.decision !== null) ? told.text : null;
  const tries = answer.tries + precision.tries + appeal.tries;
  useAnnounce(said ? `told:${String(tries)}` : null, said ?? "");

  // One field at a time. What was written for a question that no longer waits serves as a precision.
  const adder = answer.blank ? precision : answer;
  const kind =
    mayContest && (writing === "contest" || appeal.field.held)
      ? "contest"
      : !view?.mayAdd
        ? null
        : asked
          ? "answer"
          : writing === "add" || adder.field.held
            ? "add"
            : null;
  const { field, hush } = kind === "contest" ? appeal : kind === "add" ? adder : answer;
  useFocusOnClose(kind === "add", opener);
  useFocusOnClose(kind === "contest", contester);

  const close = () => {
    if (field.busy) return;
    setWriting(null);
    hush();
  };
  // Android's Back closes what's being added first; its words stay.
  const closes = kind !== null && kind !== "answer" && !field.held;
  useAndroidBack(closes ? close : null);
  const opens = (what: "add" | "contest") => () => {
    setTold(null);
    setWriting(what);
  };

  return (
    <ShopCasePage
      header={header}
      view={view}
      gone={gone}
      {...stops}
      told={gone ? null : said}
      answering={
        kind && { ...field, kind, photo: kind === "contest" ? null : field.photo, onCancel: closes ? close : null }
      }
      onAdd={opens("add")}
      openerRef={opener}
      onContest={mayContest ? opens("contest") : null}
      contesterRef={contester}
    />
  );
}

type NewCaseProps = { context: ProContextState; active: BranchAccess };

/** M19 / Nouveau dossier, from the restriction's page (Boutique). */
export function RestrictionCaseScreen() {
  const context = useProContext();
  const gate = useGate(context, "new-case-gate");
  if (gate) return gate;
  if (!context.active || !mayOpenCase(context.active.capabilities)) return <Denied context={context} what="cases" />;
  return (
    <NewCase
      key={context.active.branch.id}
      context={context}
      active={context.active}
      about={{ type: "restriction" }}
      view={newCaseOf(null)}
      isIt={aboutRestriction}
      path={CASE}
    />
  );
}

/** M19 / Nouveau dossier, from a sale of « Bloqué » (Ventes): it's found there, and stays named while it's written about. */
export function SaleCaseScreen() {
  const context = useProContext();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const gate = useGate(context, "new-case-gate");
  if (gate) return gate;
  if (!context.active || !readsMoney(context) || !mayOpenCase(context.active.capabilities))
    return <Denied context={context} what="cases" />;
  const saleId = typeof id === "string" ? id : "";
  return (
    <SaleCase key={`${context.active.branch.id}:${saleId}`} context={context} active={context.active} saleId={saleId} />
  );
}

function SaleCase({ context, active, saleId }: NewCaseProps & { saleId: string }) {
  const send = useApi();
  const branchId = active.branch.id;
  const query = useQuery({ queryKey: keys.branch(branchId, "blocked"), queryFn: blockedMoneyQuery(send, branchId) });
  const { read, stops } = useMoney("blocked", query, branchId, true);
  const found = read?.sales.find((one) => one.id === saleId) ?? null;
  const [seen, setSeen] = useState(found);
  if (found && !seen) setSeen(found);
  const sale = seen ?? found;
  return (
    <NewCase
      context={context}
      active={active}
      about={{ type: "sale", sale_id: saleId }}
      view={sale ? newCaseOf({ ...sale, simulated: read?.sums.simulated ?? false }) : null}
      isIt={(one) => one.sale !== null && one.sale.reference === sale?.reference && one.state !== "resolved"}
      path={SALE_CASE}
      stops={stops}
      gone={read !== undefined && read !== null && sale === null}
    />
  );
}

/** The first message of a case, then the case itself in its place, so that Back leads where it was opened. */
function NewCase({
  context,
  active,
  about,
  view,
  isIt,
  path,
  stops,
  gone = false,
}: NewCaseProps & {
  about: CaseAbout;
  view: NewCaseView | null;
  /** Whether an open case is about the same thing: one at a time (the contract's STATE_CONFLICT). */
  isIt: (one: ShopCaseSummary) => boolean;
  path: typeof CASE | typeof SALE_CASE;
  stops?: Omit<Stops, "header">;
  gone?: boolean;
}) {
  const header = useProHeader(context);
  const send = useApi();
  const client = useQueryClient();
  const router = useRouter();
  const branchId = active.branch.id;
  const landed = useLanding(branchId);
  const [moved, setMoved] = useState(false);
  /** The case that takes this page's place, once the person is on it: tabs stay open, and nothing pulls anyone out of
   * another one, nor from under a page opened over this one. */
  const [next, setNext] = useState<string | null>(null);
  const focused = useIsFocused();
  useEffect(() => {
    if (next !== null && focused) router.replace({ pathname: path, params: { id: next } });
  }, [next, focused, path, router]);
  const lead = (caseId: string, news: News) => {
    client.setQueryData<News>(newsKey(branchId, caseId), news);
    setNext(caseId);
  };
  const { field, tries } = useWriting({
    draftKey: keys.branch(branchId, "case-draft", `new:${about.type === "sale" ? about.sale_id : about.type}`),
    merchantId: active.branch.merchant_id,
    wordy: true,
    post: (key, written) => openShopCase(send, key, branchId, about, written),
    onTry: () => {
      setMoved(false);
    },
    onSent: async (answer, still) => {
      await landed(answer, still);
      if (still()) lead(answer.data.id, { what: "sent", decided: false });
    },
    onMoved: async (still, tried) => {
      const cases = await client
        .query({ queryKey: keys.branch(branchId, "cases"), queryFn: shopCasesQuery(send, branchId), staleTime: 0 })
        .catch(() => null);
      const open = still() ? cases?.data?.items.find(isIt) : undefined;
      // What was written goes with the person to the case that's open, as something to add there.
      const thereKey = precisionKey(branchId, open?.id ?? "");
      const words = open ? joined(client.getQueryData<Draft>(thereKey) ?? EMPTY, tried) : null;
      if (!open || !words) {
        setMoved(true);
        return true;
      }
      client.setQueryData<Draft>(thereKey, words);
      lead(open.id, { what: open.question?.waits ? "asked" : "already", decided: open.state === "appealed" });
      return false;
    },
  });
  const told = moved ? tp("cases.new.moved") : null;
  useAnnounce(told ? `moved:${String(tries)}` : null, told ?? "");
  return (
    <NewCasePage
      header={header}
      view={view}
      gone={gone}
      {...(stops ?? { stale: null, refreshing: null, failed: null })}
      told={told}
      answering={{ ...field, kind: "new", onCancel: null }}
    />
  );
}
