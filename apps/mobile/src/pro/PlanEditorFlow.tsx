// M13 as a shop goes through it (Stage 6, slice 7; ux §16; spec §10, §18; T1, T20, T22, T23, T31, T44, T52, T54;
// docs/plans/stage-6-app-editor.md):
// - `PlanProductFlow`, which product, from Produits; `PlanPiecesFlow` (the pieces, the prices and what's paid now) and
//   `PlanPublishFlow` (the end, the days to collect, the warranty, what the buyer will see), the two pages
//   (`?produit=` a registration of the branch), from there or from the product in Mes produits. Each tab keeps its
//   own way through them, and Back goes to the page before.
// - The pages share one draft (src/pro/planDrafts.ts). While one is in front, the server checks the terms once the
//   typing rests; « Continuer » and « Publier » wait for its answer about what is typed now. A page says what's wrong on
//   it once it was left once; the last page says at once what a choice of day made wrong.
// - « Publier » sends the terms and the hash of what the page shows. Its key goes on the phone first: until an answer
//   comes, only the same command goes again (T54). What moved meanwhile is said, and nothing is published. An answer that
//   finds its page gone, or another branch's in front, leaves the plan as sent: the next press gets it again, and says it.
// - One begun from a Plan d'achat (Stage 7, slice 6; M23; docs/plans/stage-7-app-answer.md) says which on both pages, and
//   answers it as it's published, in the same command. « Publier sans y répondre » frees it. Once the
//   shop can't answer that one any more the pages say so, and the plan can be published without it; refused for it at « Publier », nothing is published, and it's said.
// - Who may is the role's (`publish_offers`, T20) and the shop's own standing, by the server's word. Another branch
//   chosen meanwhile closes the pages.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, Stack, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { branchWantedQuery, wantedMoved } from "../api/branchWanted.ts";
import { checkPlan, publishPlan, readinessQuery, type PlanCheck, type PublishedPlan } from "../api/branchPlans.ts";
import { lineQuery } from "../api/catalog.ts";
import { keepsKey, newCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { accountQuery } from "../api/payoutAccount.ts";
import { branchQuery } from "../api/pro.ts";
import { retryable } from "../api/query.ts";
import { tp } from "../copy/index.ts";
import { useAndroidBack } from "../nav/back.ts";
import {
  PlanPieces,
  PlanProducts,
  PlanPublish,
  PlanPublished,
  PlanWaits,
  type PlanDays,
  type PlanWaitsProps,
} from "../screens/PlanEditor.tsx";
import { PlanDescribe } from "../screens/PlanDescribe.tsx";
import { ProWaiting } from "../screens/Pro.tsx";
import type { Stopped } from "../screens/Register.tsx";
import { AllocationRefused } from "../screens/Stock.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { ACCOUNT } from "./AccountFlow.tsx";
import { grouped } from "./catalogWords.ts";
import { useProContext } from "./context.tsx";
import { Denied } from "./DeniedFlow.tsx";
import { useProHeader } from "./header.tsx";
import { francsOf, warrantyChoices } from "./offerWords.ts";
import {
  answerNone,
  beginAlone,
  changePlan,
  dropPlan,
  fillPlan,
  holdSent,
  pastSaid,
  planDraft,
  releaseSent,
  restorePlans,
  usePlanAnswers,
  usePlanDraft,
  usePlanSaid,
  usePlansFull,
  usePlansUnread,
  usePlansWritten,
} from "./planDrafts.ts";
import { editionView, heldView, publishedView, sum } from "./planEdition.ts";
import {
  depositWords,
  collectWords,
  endDays,
  errorsOf,
  firstDays,
  hasErrors,
  lastDays,
  pageOf,
  pickupOf,
  sameTerms,
  standing,
  termsOf,
  type PlanFields,
  type PlanPage,
} from "./planForm.ts";
import { usePlanGuide } from "./planGuide.ts";
import { OFFERS, PLAN_PIECES, PLAN_PUBLISH, SHOP_PLAN } from "./planRoutes.ts";
import { fillOf, saidOn } from "./planSaid.ts";
import { conditionWord } from "./productWords.ts";
import {
  cardOf,
  failureOf,
  HOME as PRODUCTS,
  placeOf,
  stopKind,
  stopOf,
  tooManyPro,
  useGate,
  useLost,
  useOpenedFor,
  useProducts,
} from "./ProductsFlow.tsx";
import { ToHome } from "./ToHome.tsx";
import { answeringOf } from "./wantedWords.ts";
import { hasCapability } from "./words.ts";

/** How long the typing rests before the terms are checked. */
const CHECK_MS = 600;

/** Whether the person may publish at the active branch, and whether the shop may (spec §18). */
function useMayPublish() {
  const context = useProContext();
  const header = useProHeader(context);
  const send = useApi();
  const active = context.active;
  const branchId = active?.branch.id ?? "";
  const allowed = active !== null && hasCapability(active.capabilities, "publish_offers");
  const readiness = useQuery({
    queryKey: keys.branch(branchId, "plan-readiness"),
    queryFn: readinessQuery(send, branchId),
    enabled: allowed,
  });
  useLost(readiness.error);
  return { context, header, active, branchId, allowed, readiness };
}

/** Why there's no plan to create, with the way out of it that this person has. */
function Waits({ mine, why }: { mine: ReturnType<typeof useMayPublish>; why: PlanWaitsProps["why"] }) {
  const router = useRouter();
  const { active, header, readiness } = mine;
  return (
    <PlanWaits
      header={header}
      why={why}
      missing={readiness.data?.data.missing ?? []}
      zone={active?.branch.zone.name ?? ""}
      onAccount={
        active !== null && hasCapability(active.capabilities, "view_settlements")
          ? () => {
              router.push(ACCOUNT, { withAnchor: true });
            }
          : null
      }
      onProducts={
        why === "sold"
          ? () => {
              router.dismissTo(PRODUCTS);
            }
          : null
      }
      onPlans={
        why === "planned"
          ? () => {
              router.dismissTo(OFFERS);
            }
          : null
      }
    />
  );
}

/** Why no plan can sell the product now (the contract's problems on `product`). */
const PRODUCT_WAITS: Record<string, PlanWaitsProps["why"]> = { no_photo: "photo", already_planned: "planned" };

/** Until the phone's own note of the plans is read, no plan is written: it may hold one already sent (T54). */
function useUnread(header: ReactNode): ReactNode {
  const { cacheTag } = useSession();
  const unread = usePlansUnread(cacheTag);
  if (!unread || cacheTag === null) return null;
  const retry = () => void restorePlans(cacheTag).catch(() => undefined);
  return <ProWaiting header={header} testID="plan-waiting" stopped={{ kind: "unavailable", retry }} />;
}

/** Produits' « Créer un Plan d'offre »: which product. */
export function PlanProductFlow() {
  const mine = useMayPublish();
  const { context, header, active, branchId, allowed, readiness } = mine;
  const router = useRouter();
  const online = useOnline();
  const products = useProducts(branchId);
  useLost(products.error);
  const begun = usePlansWritten(branchId);
  const unread = useUnread(header);
  const gate = useGate(context, "plan-waiting");
  if (gate || !active) return gate;
  if (!allowed) return <Denied context={context} what="offers" />;
  if (unread) return unread;
  const read = products.data?.data.items;
  if (!read || !readiness.data) {
    const stopped =
      stopOf(products, () => void products.refetch()) ?? stopOf(readiness, () => void readiness.refetch());
    return <ProWaiting header={header} testID="plan-waiting" stopped={stopped} />;
  }
  // One whose publication's fate isn't known stays within reach, whatever the shop may do now.
  if (readiness.data.data.waits && ![...begun.values()].includes("sent"))
    return <Waits mine={mine} why={readiness.data.data.waits} />;
  return (
    <PlanProducts
      header={header}
      items={read
        // One begun stays within reach: its publication may still have to be settled.
        .filter((one) => (one.state === "active" && !one.archived) || begun.has(one.id))
        .map((one) => {
          const card = cardOf(one.variant);
          return {
            registration: one.id,
            title: card.title,
            line: [card.line, conditionWord(one.condition)].filter(Boolean).join(" · "),
            begun: begun.get(one.id) ?? null,
          };
        })}
      onPick={(produit) => {
        beginAlone(branchId, produit);
        router.push({ pathname: PLAN_PIECES, params: { produit } });
      }}
      onProducts={() => {
        router.dismissTo(PRODUCTS);
      }}
      offline={!online}
    />
  );
}

/** What the two pages share: the draft, its check, and what stands in their place. `over`: it's published. */
function useEditor(page: PlanPage, over = false) {
  const mine = useMayPublish();
  const { context, header, active, branchId, allowed, readiness } = mine;
  const { produit = "", revoir } = useLocalSearchParams<{ produit?: string; revoir?: string }>();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const focused = useIsFocused();
  const { cacheTag } = useSession();
  const opened = useOpenedFor(branchId);
  const here = allowed && opened === branchId && produit !== "";
  const { fields, sent } = usePlanDraft(branchId, produit);
  const said = saidOn(usePlanSaid(branchId, produit), page);
  const unread = useUnread(header);
  const branch = useQuery({
    queryKey: keys.branch(branchId),
    queryFn: branchQuery(send, branchId),
    enabled: here && page === "publish",
  });
  const hours = branch.data?.data.hours ?? null;
  const limits = readiness.data?.data.limits ?? null;
  const pickup = limits ? pickupOf(fields, limits, hours) : { from: "", until: "" };
  const terms = termsOf(fields, pickup);
  const typed = JSON.stringify(terms);
  const queryOf = (what: typeof terms) => ({
    queryKey: keys.branch(branchId, "plan-check", produit, JSON.stringify(what)),
    queryFn: () => checkPlan(send, branchId, produit, what),
    gcTime: 60_000,
  });
  // The terms asked about: those typed once they've rested, or at once when a button waits for them.
  const [asked, setAsked] = useState(typed);
  const [pressed, setPressed] = useState(false);
  // The refused presses, and being sent back here to correct something: each puts the focus once on the first field to
  // correct, when the answer that says which is drawn.
  const [refused, setRefused] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const tried = pressed || revoir !== undefined;
  useEffect(() => {
    if (asked === typed) return undefined;
    const timer = setTimeout(() => {
      setAsked(typed);
    }, CHECK_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [asked, typed]);
  const check = useQuery({
    ...queryOf(JSON.parse(asked) as typeof terms),
    enabled: here && focused && limits !== null && sent === null && !over,
  });
  useLost(check.error);
  // What the last answer said stays while the next one comes, and if it doesn't: the product, what's free, what's wrong.
  const [last, setLast] = useState<PlanCheck | null>(null);
  if (check.data && check.data.data !== last) setLast(check.data.data);
  const answer = check.data?.data ?? last;
  // Only an answer about what is typed now is one to publish from: a refusal forgets those before it.
  const current = check.data && sameTerms(check.data.data.terms, terms) ? check.data.data : null;
  const problems = answer ? standing(answer, terms) : [];
  const now = answer?.serverTime ?? readiness.data?.data.serverTime ?? new Date(0).toISOString();
  // The Plan d'achat it answers, as long as that takes its answer.
  const answers = usePlanAnswers(branchId, produit);
  const wanted = useQuery({
    queryKey: keys.branch(branchId, "wanted", answers ?? ""),
    queryFn: branchWantedQuery(send, branchId, answers ?? ""),
    enabled: here && focused && answers !== null && sent === null && !over,
  });
  const answering =
    answers === null
      ? null
      : // One already sent goes as it went, whatever became of the Plan d'achat since.
        sent
        ? { text: tp("wanted.editor.answersUnread"), over: false }
        : answeringOf(
            wanted.data?.data ?? null,
            wanted.error !== null && failureOf(wanted.error).kind === "missing",
            produit,
            now,
          );
  const all = errorsOf(
    // What's only missing is said once the page was left once.
    problems.filter((one) => pageOf(one) === page && (tried || (page === "publish" && one.problem !== "missing"))),
    {
      fields,
      zone: active?.branch.zone.name ?? "",
      deposit: answer?.deposit ?? null,
      maxEach: limits?.maxEach ?? null,
      now,
    },
  );
  const due = `${revoir ?? ""} ${String(refused)}`;
  const [seen, setSeen] = useState(" 0");
  if (due !== seen && focused && hasErrors(all)) {
    setSeen(due);
    setAttempt(attempt + 1);
  }

  const gate = useGate(context, "plan-waiting");
  const waiting = (stopped?: Stopped | null) => <ProWaiting header={header} testID="plan-waiting" stopped={stopped} />;
  const instead = (): ReactNode => {
    if (gate || !active) return gate;
    if (context.reading) return waiting();
    if (!allowed) return <Denied context={context} what="offers" />;
    if (!here) return <Redirect href={OFFERS} />;
    if (unread) return unread;
    // A publication whose fate isn't known is settled first, on the page that sent it. Back from there, to a page that led
    // there, leaves the plan.
    if (sent && page !== "publish")
      return pressed ? <ToHome home={OFFERS} /> : <Redirect href={{ pathname: PLAN_PUBLISH, params: { produit } }} />;
    if (sent) return null;
    const ready = readiness.data?.data;
    if (!ready) return waiting(stopOf(readiness, () => void readiness.refetch()));
    if (ready.waits) return <Waits mine={mine} why={ready.waits} />;
    // Not one of the branch's products, or no longer.
    const refused = check.error ? failureOf(check.error) : null;
    if (refused?.kind === "invalid" && refused.param === "registration_id") return <Waits mine={mine} why="sold" />;
    if (!answer) return waiting(stopOf(check, () => void check.refetch()));
    const product = problems.find((one) => one.field === "product");
    if (product) return <Waits mine={mine} why={PRODUCT_WAITS[product.problem] ?? "sold"} />;
    return null;
  };

  return {
    ...mine,
    produit,
    focused,
    cacheTag,
    typed,
    client,
    fields,
    sent,
    limits,
    hours,
    pickup,
    terms,
    check,
    answer,
    current,
    problems,
    now,
    /** The Plan d'achat published for, by its id; null once it takes no answer. */
    answers: answering?.over ? null : answers,
    instead,
    /** A press: what's typed now is asked at once, and what's missing on the page is said. */
    press: () => {
      setPressed(true);
      setAsked(typed);
    },
    /** The press is refused: the first field to correct takes the focus. */
    refuse: () => {
      setRefused((was) => was + 1);
    },
    ask: () => client.query({ ...queryOf(terms), staleTime: 5_000 }),
    page: {
      header,
      fields,
      onChange: (patch: Partial<PlanFields>) => {
        // Typing on: the focus stays where it is.
        setSeen(due);
        changePlan(cacheTag, branchId, produit, patch);
      },
      errors: all,
      attempt,
      offline: !online,
      said,
      answering,
      onAlone: () => {
        answerNone(branchId, produit);
      },
    },
  };
}
type Editor = ReturnType<typeof useEditor>;

/** « Continuer »: the last page once the server finds nothing wrong on the first. */
function useNext(editor: Editor) {
  const router = useRouter();
  const inFront = useInFront(editor.focused);
  const flying = useRef(false);
  const [busy, setBusy] = useState(false);
  // Why the last press went nowhere, and what was typed then: it goes as the page changes.
  const [halted, setHalted] = useState<{ typed: string; kind: Stopped["kind"] | null; words?: string } | null>(null);
  async function next() {
    if (flying.current) return;
    flying.current = true;
    setBusy(true);
    setHalted(null);
    editor.press();
    try {
      const { data } = await editor.ask();
      if (data.problems.some((one) => pageOf(one) === "pieces")) editor.refuse();
      else if (inFront()) {
        pastSaid(editor.branchId, editor.produit, "pieces");
        router.push({ pathname: PLAN_PUBLISH, params: { produit: editor.produit } });
      }
    } catch (error) {
      const failure = failureOf(error);
      const { typed } = editor;
      if (retryable(error)) setHalted({ typed, kind: stopKind(error) });
      else {
        const words = failure.kind === "rateLimited" ? tooManyPro(failure.waitSeconds) : tp("plans.failed");
        setHalted({ typed, kind: null, words });
      }
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }
  const now = halted?.typed === editor.typed ? halted : null;
  return {
    next: () => void next(),
    busy,
    // Drawn afresh each time, the retry sends what is typed when it's pressed.
    stopped: now?.kind ? { kind: now.kind, retry: () => void next() } : null,
    refusal: now?.words,
  };
}

/** Whether the page is the one looked at, when an answer comes: one that isn't takes nobody anywhere. */
function useInFront(focused: boolean): () => boolean {
  const front = useRef(focused);
  useEffect(() => {
    front.current = focused;
    return () => {
      front.current = false;
    };
  }, [focused]);
  return useCallback(() => front.current, []);
}

/** M13 / Pièces et prix. */
export function PlanPiecesFlow() {
  const editor = useEditor("pieces");
  const full = usePlansFull(editor.branchId, editor.produit);
  const { next, ...sending } = useNext(editor);
  const { answer, fields, limits, branchId, produit, cacheTag, client } = editor;
  // Its terms in the shop's own words (docs/plans/stage-6-app-guided-terms.md): they fill the two pages, which it checks.
  const [words, setWords] = useState("");
  const guide = usePlanGuide({
    send: useApi(),
    branchId,
    inFront: useInFront(editor.focused),
    onHeard: (session) => {
      const fill = fillOf(session, planDraft(branchId, produit).fields);
      if (fill.said.filled.length + fill.said.left.length === 0 && !fill.said.minimum) return false;
      fillPlan(cacheTag, branchId, produit, fill);
      setWords("");
      return true;
    },
    onAccess: () => void client.invalidateQueries({ queryKey: keys.pro(), exact: true }),
  });
  const { view } = guide;
  const describing = view.kind === "describe";
  useAndroidBack(describing ? guide.close : null);
  const instead = editor.instead();
  if (instead) return instead;
  if (!answer || !limits) return null;
  const card = cardOf(answer.card);
  // The deposits a lowest price allows, while that's the lowest price typed.
  const priced = JSON.stringify(answer.terms.tiers) === JSON.stringify(editor.terms.tiers);
  const highest = francsOf(fields.rows[0]?.price ?? "");
  // Back from the words is back to the page: no swipe off it on an iPhone.
  const gesture = <Stack.Screen options={{ gestureEnabled: !describing }} />;
  if (describing)
    return (
      <>
        {gesture}
        <PlanDescribe
          header={editor.page.header}
          title={card.title}
          words={words}
          onWords={setWords}
          busy={view.busy}
          line={view.line}
          limited={view.line?.kind === "limited" ? tooManyPro(view.line.wait) : undefined}
          onFill={() => {
            guide.describe(words);
          }}
          onClose={guide.close}
          offline={editor.page.offline}
        />
      </>
    );
  return (
    <>
      {gesture}
      <PlanPieces
        {...editor.page}
        {...sending}
        said={view.note ? tp(`plans.say.${view.note}`) : editor.page.said}
        onSay={guide.begin}
        focused={editor.focused}
        full={full}
        card={card}
        condition={conditionWord(answer.condition)}
        free={tp(answer.free < 2 ? "plans.freeOne" : "plans.free", { count: grouped(answer.free) })}
        simulated={answer.simulated}
        canAdd={fields.rows.length < limits.tiersMax}
        canRemove={fields.rows.length > limits.tiersMin}
        highest={highest ? sum(highest) : null}
        depositHint={priced && answer.deposit ? depositWords(answer.deposit) : null}
        onNext={() => {
          // Read, and the page is being filled by hand: it isn't said again.
          if (view.note) guide.close();
          next();
        }}
      />
    </>
  );
}

/** The last pieces went between the check and « Publier » (A09): M11's own page says it. */
type Short = { asked: number; counts: { on_hand: number; free: number; reserved: number; pooled: number }; at: string };

/** What came of « Publier »: the plan as the server says it, or only that it was published before (`plan` null). */
type Done = { branchId: string; key: string; plan: PublishedPlan | null; answers: boolean };

/** Refusals that come before the server looks for what the key did: after a try without an answer, they say nothing of
 * it (T54). */
const SAYS_NOTHING = ["forbidden", "missing"];

/** The Plan d'achat it answered takes no answer, whatever the reason (T7): judged once the key was looked for, so nothing
 * was published under it. */
function refusesAnswer(error: unknown): boolean {
  const failure = failureOf(error);
  return (failure.kind === "missing" || failure.kind === "stateConflict") && failure.param === "buying_plan_id";
}

/** M13 / Conditions et aperçu, and M13 / Publié. */
export function PlanPublishFlow() {
  const [done, setDone] = useState<Done | null>(null);
  const editor = useEditor("publish", done !== null);
  const { active, branchId, produit, client, cacheTag, fields, sent, limits, hours, pickup } = editor;
  const { answer, current, problems, now } = editor;
  const router = useRouter();
  const send = useApi();
  const flying = useRef(false);
  const inFront = useInFront(editor.focused);
  const [open, setOpen] = useState<PlanDays | null>(null);
  const [busy, setBusy] = useState(false);
  // A try ended without an answer, here or before the app was closed.
  const [lost, setLost] = useState(false);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  const [short, setShort] = useState<Short | null>(null);
  const reads = active !== null && hasCapability(active.capabilities, "view_settlements");
  const account = useQuery({
    queryKey: keys.branch(branchId, "account"),
    queryFn: accountQuery(send, active?.branch.merchant_id ?? ""),
    enabled: reads && done === null && sent === null,
  });
  // The name of a plan sent before the app was closed: nothing is checked again for it.
  const products = useProducts(branchId);
  const named = products.data?.data.items.find((one) => one.id === produit);
  const title = answer?.card.title ?? (named ? cardOf(named.variant).title : "");
  const over = done !== null && done.branchId === branchId;
  // The phone keeps the plan as sent until « publié » is under someone's eyes, for its own branch (T20): anywhere else,
  // « Publication à vérifier » says it, with the same key.
  const read = over && editor.focused ? done.key : null;
  useEffect(() => {
    if (read !== null) void dropPlan(branchId, produit, read).catch(() => undefined);
  }, [read, branchId, produit]);

  const toPieces = () => {
    // Its own word each time, so the page reads it as a new visit; it says nothing and is kept nowhere.
    router.dismissTo({ pathname: PLAN_PIECES, params: { produit, revoir: newCommand().key } });
  };
  const leave = () => {
    router.dismissTo(OFFERS);
  };
  // On its way, the page waits for its answer; published, there's no way back through the pages.
  useAndroidBack(over ? leave : busy ? () => undefined : null);

  /** Refused on its merits: nothing is published, and the draft is there to correct. */
  async function refused(error: unknown, asked: number) {
    const failure = failureOf(error);
    if (refusesAnswer(error)) {
      wantedMoved(client, branchId);
      setRefusal(tp("wanted.editor.refused"));
      return;
    }
    // What was read of the plan isn't true any more, nor what it was checked against.
    void client.resetQueries({ queryKey: keys.branch(branchId, "plan-check") });
    void client.invalidateQueries({ queryKey: keys.branch(branchId), exact: true });
    if (failure.kind === "stockConflict") {
      void client.invalidateQueries({ queryKey: keys.branch(branchId, "stock") });
      const line = answer
        ? await client
            .query({
              queryKey: keys.branch(branchId, "stock", answer.card.id, answer.condition),
              queryFn: lineQuery(send, branchId, answer.card.id, answer.condition),
              staleTime: 0,
              retry: false,
            })
            .catch(() => null)
        : null;
      if (line?.data) setShort({ asked, counts: line.data.counts, at: line.at ?? now });
      else if (inFront()) toPieces();
      return;
    }
    if (failure.kind === "stateConflict")
      void client.invalidateQueries({ queryKey: keys.branch(branchId, "plan-readiness"), exact: true });
    setRefusal(
      tp(
        failure.kind === "rule" && failure.code === "PREVIEW_STALE"
          ? "plans.publish.changed"
          : failure.kind === "forbidden"
            ? "plans.publish.forbidden"
            : "plans.publish.refused",
      ),
    );
  }

  function published(plan: PublishedPlan | null, key: string, answers: boolean) {
    wantedMoved(client, branchId);
    void client.invalidateQueries({ queryKey: keys.branch(branchId, "stock") });
    // The product has its plan: what was said of another isn't true any more.
    client.removeQueries({ queryKey: keys.branch(branchId, "plan-check", produit) });
    setDone({ branchId, key, plan, answers });
  }

  async function publish() {
    if (flying.current) return;
    // As the phone holds it now, whatever this page was drawn from: one sent before is the only one to go (T54).
    const held = planDraft(branchId, produit);
    const hash = current?.edition?.hash;
    if (!held.sent && hash === undefined) {
      // Something is missing or wrong: it's said on its field.
      editor.press();
      editor.refuse();
      return;
    }
    flying.current = true;
    const before = held.sent !== null;
    setBusy(true);
    setLost(before);
    setRefusal(undefined);
    setOpen(null);
    const going = before ? held.fields : { ...fields, pickupFrom: pickup.from, pickupUntil: pickup.until };
    const terms = termsOf(going, { from: going.pickupFrom, until: going.pickupUntil });
    const command = held.sent ?? { key: newCommand().key, hash: hash ?? "" };
    const answers = before ? held.answers : editor.answers;
    try {
      if (!before) await holdSent(cacheTag, branchId, produit, going, command, answers);
    } catch {
      flying.current = false;
      setBusy(false);
      setRefusal(tp("plans.publish.unready"));
      return;
    }
    try {
      const body = {
        registration_id: produit,
        terms,
        terms_hash: command.hash,
        ...(answers === null ? {} : { buying_plan_id: answers }),
      };
      published((await publishPlan(send, command.key, branchId, body)).data, command.key, answers !== null);
    } catch (error) {
      const failure = failureOf(error);
      const answerRefused = answers !== null && refusesAnswer(error);
      if ((failure.kind === "forbidden" || failure.kind === "missing") && !answerRefused)
        void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      if (keepsKey(error) || (before && SAYS_NOTHING.includes(failure.kind) && !answerRefused)) {
        // Nobody knows, or nothing was judged: the same command stays the only one to go.
        if (failure.kind === "rateLimited") setRefusal(tooManyPro(failure.waitSeconds));
        else if (failure.kind === "forbidden") setRefusal(tp("plans.publish.forbidden"));
      } else if (failure.kind === "idempotencyMismatch") {
        // Only a plan that was published leaves its key taken: this one was, in words of the app before its update.
        published(null, command.key, answers !== null);
      } else {
        const { pickupFrom, pickupUntil } = fields;
        await releaseSent(
          branchId,
          produit,
          command.key,
          before ? {} : { pickupFrom, pickupUntil },
          answerRefused,
        ).catch(() => undefined);
        await refused(error, terms.places ?? 0);
      }
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }

  const gesture = <Stack.Screen options={{ gestureEnabled: !over && !busy }} />;
  if (over)
    return (
      <>
        {gesture}
        <PlanPublished
          header={editor.header}
          view={done.plan && publishedView(done.plan)}
          title={title}
          answers={done.answers}
          onSee={
            done.plan &&
            (() => {
              const id = done.plan?.id ?? "";
              leave();
              router.push({ pathname: SHOP_PLAN, params: { id } }, { withAnchor: true });
            })
          }
          onDone={leave}
        />
      </>
    );
  const instead = editor.instead();
  if (instead) return instead;
  if (short)
    return (
      <AllocationRefused
        header={editor.header}
        label={answer?.card.title ?? ""}
        counts={short.counts}
        asked={short.asked}
        checkedAt={short.at}
        now={short.at}
        onChange={() => {
          setShort(null);
          toPieces();
        }}
        onSee={() => {
          router.push(
            {
              pathname: "/pro/produits/article",
              params: { variant: answer?.card.id ?? "", condition: answer?.condition ?? "new" },
            },
            { withAnchor: true },
          );
        }}
      />
    );
  const held = sent !== null && (lost || !busy);
  const wrong = !held && problems.some((one) => pageOf(one) === "pieces");
  const { from, until } = pickup;
  const paid = account.data?.data.account;
  const { check } = editor;
  return (
    <>
      {gesture}
      <PlanPublish
        {...editor.page}
        place={active ? placeOf(editor.context, active) : ""}
        busy={busy}
        stopped={held || !check.error ? null : stopOf(check, () => void check.refetch(), true)}
        refusal={refusal}
        simulated={answer?.simulated ?? false}
        warranties={warrantyChoices(false, fields.warranty)}
        open={open}
        onOpen={setOpen}
        endDays={limits ? endDays(limits, now, fields.endDay) : []}
        collects={
          limits && fields.endDay !== ""
            ? {
                from,
                until,
                said: collectWords(from, until, now),
                firstDays: firstDays(limits, fields.endDay, now, from),
                lastDays: lastDays(limits, from, now, until, hours),
              }
            : null
        }
        edition={
          current?.edition
            ? editionView(current.edition, {
                card: current.card,
                condition: current.condition,
                account: paid
                  ? {
                      text: tp("account.line", { network: paid.network, suffix: paid.suffix }),
                      spoken: tp("account.lineSpoken", { network: paid.network, suffix: paid.suffix }),
                    }
                  : null,
                now,
              })
            : null
        }
        checking={!held && current === null && !check.error}
        read={current !== null}
        onFix={wrong ? toPieces : null}
        held={held ? heldView(fields, title, now) : null}
        onPublish={() => void publish()}
      />
    </>
  );
}
