// M07 · Mes produits as a shop uses it, in the Produits tab (ADR-089; docs/plans/stage-6-app-listing.md; cat §5; T20, T52,
// T54, T65), in three pages, the third in src/pro/ProductPageFlow.tsx:
// - `ProductsHome`: the active branch's products (`listBranchProducts`, every page, kept for reading offline), each with
//   its price while buyers see it, by the server's time (T2), and how many are left; a long list is looked through by
//   its names, on the phone. A press opens a product's own page, for a role holding a catalog task (FQ41:
//   `CATALOG_TASKS`); anyone else at the branch reads the list, and the server decides again (T20).
// - `ProductsSearch`: the catalog looked through by the shop's words, or guided by them and by its voice (Stage 2A; T69),
//   a family never offered (FQ53). A press opens the product's page: nothing is ticked, and nothing is chosen for the
//   shop (cat §5.1).
// - `ProductsChange` (F10): pause, resume or take away one product, with the version read, under one key, what stops and
//   what stays said first (cat §5.3).
// Every command names the branch in its path; a branch chosen meanwhile closes the screen's work for the old one. Offline,
// Mes produits reads from the phone with the time of its last answer, and nothing is sent: no command is queued (T52).
import { useInfiniteQuery, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Redirect, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import type { Failure } from "../api/failures.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import {
  changeProduct,
  entriesQuery,
  productsQuery,
  type Change,
  type OwnCard,
  type OwnProduct,
  type OwnProducts,
} from "../api/products.ts";
import { categoriesQuery } from "../api/profile.ts";
import { branchProposalsQuery, type OwnProposal } from "../api/proposals.ts";
import { changeKept, FailureError } from "../api/query.ts";
import { categorySchemaQuery } from "../api/requests.ts";
import { selectionVoice } from "../api/selection.ts";
import { tp } from "../copy/index.ts";
import { matches } from "../prefs/search.ts";
import { useServerNow } from "../requests/CompareFlow.tsx";
import { MOST_WORDS } from "../requests/draft.ts";
import { useVoice } from "../requests/dictation.ts";
import { FindProduct, MyProducts } from "../screens/MyProducts.tsx";
import { ProGuidedSearch, proVoiceFrame, type ProGuidedStatus } from "../screens/ProGuided.tsx";
import { ProWaiting, type ProStale } from "../screens/Pro.tsx";
import { LONG, ProductChange, type CardView, type ChangeAction } from "../screens/Products.tsx";
import { waitText } from "../screens/failures.ts";
import type { Stopped } from "../screens/Register.tsx";
import { FindVoice, proVoice, type VoiceSlot } from "../screens/Voice.tsx";
import { useProContext, type BranchAccess, type ProContextState } from "./context.tsx";
import { useReadOnReturn } from "./fresh.ts";
import { useSelectionGuide } from "./guide.ts";
import {
  productsOf,
  selectionCategoryOf,
  selectionNeedsOf,
  selectionStepOf,
  type ProStep,
  unconfirmedOf,
} from "./guided.ts";
import { useProHeader } from "./header.tsx";
import { shopPlace } from "./place.ts";
import { cardLine, conditionWord } from "./productWords.ts";
import { pendingOf } from "./proposalWords.ts";
import { foundLine, shelfLine } from "./shelfWords.ts";
import { CATALOG_TASKS, hasCapability, mayConfirmPrices } from "./words.ts";

/** How long the typing rests before the search is sent. */
const SETTLE_MS = 350;

export const HOME = "/pro/produits";
/** The catalog's search, and a product's own page (src/pro/ProductPageFlow.tsx). */
export const FIND = "/pro/produits/recherche";
export const PRODUCT = "/pro/produits/produit";
/** M08 · Confirmer mes prix (src/pro/PricesFlow.tsx). */
export const PRICES = "/pro/produits/prix";
/** F12, and a proposal's screens (src/pro/ProposalsFlow.tsx). */
export const PROPOSE = "/pro/produits/proposer";
export const PROPOSAL = "/pro/produits/proposition";

export const failureOf = (error: unknown): Failure =>
  error instanceof FailureError ? error.failure : { kind: "unavailable" };
/** Too many tries, in Espace Pro's words: the server's wait as it gave it, or "plus tard"; the app
 * never invents one. */
export const tooManyPro = (wait: number | null) =>
  wait === null ? tp("products.errors.rateLimitedLater") : tp("products.errors.rateLimited", { time: waitText(wait) });

/** Why the server wouldn't save a product or change it: the person's right, the shop, or what was sent. */
export const refusedPro = (kind: Failure["kind"]) =>
  tp(
    kind === "forbidden"
      ? "products.errors.forbidden"
      : kind === "missing"
        ? "products.errors.gone"
        : "products.errors.invalid",
  );

export const stopKind = (error: unknown) => (failureOf(error).kind === "offline" ? "offline" : "unavailable");

/** Why a read isn't there yet, if it has stopped: its failure, or the phone offline. Its panel says that
 * what's typed is kept only on a page where something is: `typed`. */
export function stopOf(
  query: { error: unknown; fetchStatus: string },
  retry: () => void,
  typed = false,
): Stopped | null {
  if (query.error) return { kind: stopKind(query.error), retry, nothingKept: !typed };
  if (query.fetchStatus === "paused") return { kind: "offline", retry, nothingKept: !typed };
  return null;
}

/** What stands over a page shown as last read: the phone is offline, or the connection is there and the
 * server didn't answer. Null while its reads are fine (T52). */
export function staleOf(
  refreshedAt: string | null,
  online: boolean,
  reads: readonly { error: unknown }[],
  onRetry: () => void,
): ProStale | null {
  const errors = reads.flatMap((read) => (read.error ? [read.error] : []));
  if (online && errors.length === 0) return null;
  return { refreshedAt, onRetry, failed: online && errors.every((error) => stopKind(error) === "unavailable") };
}

/** The earliest of the times several reads were answered: what's shown is at least that recent. */
export const earliest = (...times: (string | null | undefined)[]): string | null =>
  times
    .filter((one): one is string => typeof one === "string")
    .sort()
    .at(0) ?? null;

/** The value once it has stopped changing for `ms`; at once when `ms` is 0. */
export function useSettled(value: string, ms: number): string {
  const [settled, setSettled] = useState(value);
  // No wait: the value as it is, kept as settled for when a wait starts.
  if (ms === 0 && settled !== value) setSettled(value);
  useEffect(() => {
    if (ms === 0) return undefined;
    const timer = setTimeout(() => {
      setSettled(value);
    }, ms);
    return () => {
      clearTimeout(timer);
    };
  }, [value, ms]);
  return ms === 0 ? value : settled;
}

/** Whether the role at the branch holds a catalog task (FQ41; the server's `catalog.propose`). */
export const mayRegister = (access: BranchAccess | null) =>
  access !== null && CATALOG_TASKS.some((task) => hasCapability(access.capabilities, task));

/** « Maison Awa · Gounghin » (place.ts). */
export const placeOf = (context: ProContextState, active: BranchAccess) =>
  tp("scope", {
    business: context.merchant?.business_name ?? active.branch.name,
    branch: shopPlace(active.branch, context.pro),
  });

export function cardOf(card: OwnCard): CardView {
  const line = cardLine(card);
  return {
    id: card.id,
    title: card.title,
    line,
    named: line === "" ? card.title : tp("products.named", { title: card.title, line }),
    photo: card.image ?? null,
  };
}

/** The active branch's registrations, read for anyone at the branch (and kept for offline); M11's stock
 * reads them too. */
export function useProducts(branchId: string, enabled = true) {
  const send = useApi();
  return useQuery({
    queryKey: keys.branch(branchId, "products"),
    queryFn: productsQuery(send, branchId),
    enabled: enabled && branchId !== "",
  });
}

/** The server's order: by the variant's title, then condition, then id. */
const byTitle = (a: OwnProduct, b: OwnProduct) =>
  a.variant.title.localeCompare(b.variant.title, "fr") ||
  a.condition.localeCompare(b.condition) ||
  a.id.localeCompare(b.id);

/** Folds a product as the server answers it into the branch's list at once, then has read again what it changes there:
 * the list, its price list, its stock and Accueil's counts. The product, its price and its count each take the place of
 * the same version or an older one only, so a receipt replayed for a retry never undoes a later change; a list never read
 * isn't made up from it. The list keeps the time it was read at: its other prices still end when they do (T1, T2). */
export function applyProduct(client: QueryClient, branchId: string, product: OwnProduct): void {
  const key = keys.branch(branchId, "products");
  changeKept<OwnProducts>(client, key, (old) => {
    const held = old.data.items.find((one) => one.id === product.id);
    if (held && product.version < held.version) return old;
    const { price, stock } = held ?? {};
    const next = {
      ...held,
      ...product,
      ...(price && product.price && product.price.version < price.version ? { price } : {}),
      ...(stock && product.stock && product.stock.version < stock.version ? { stock } : {}),
    };
    const items = [...old.data.items.filter((one) => one.id !== product.id), next].sort(byTitle);
    return { ...old, data: { ...old.data, items } };
  });
  for (const what of ["products", "product", "prices", "stock", "movements", "dashboard"])
    void client.invalidateQueries({ queryKey: keys.branch(branchId, what) });
}

/** Back to Mes produits once a save or a change is done, from the page it was sent from and no other: one left meanwhile
 * takes nobody away from where they are, and goes when they come back to it. */
export function useLeaving(): [done: boolean, setDone: (done: true) => void] {
  const router = useRouter();
  const focused = useIsFocused();
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (done && focused) router.dismissTo(HOME);
  }, [done, focused, router]);
  return [done, setDone];
}

// What a save or a change did, said on Mes produits once the person is back there; `unsure`: its page was left before the
// save was known to be done.
type Said = { branchId: string; text: string; unsure?: boolean };
let said: Said | null = null;
const hearers = new Set<() => void>();
export function say(next: Said | null) {
  said = next;
  for (const hear of hearers) hear();
}
function useSaid(branchId: string): Said | null {
  const now = useSyncExternalStore(
    (hear) => {
      hearers.add(hear);
      return () => {
        hearers.delete(hear);
      };
    },
    () => said,
    () => null,
  );
  return now?.branchId === branchId ? now : null;
}

/** The branch a screen opened for, once known: another chosen since closes its work (T20). */
export function useOpenedFor(branchId: string): string {
  const [opened, setOpened] = useState("");
  if (opened === "" && branchId !== "") setOpened(branchId);
  return opened || branchId;
}

/** What every M07 screen shows before its own: the wait for the context, or no branch. */
export function useGate(context: ProContextState, testID: string): ReactNode | null {
  const header = useProHeader(context);
  if (context.pro && !context.reading && !context.active) return <Redirect href="/pro/boutique" />;
  if (!context.active)
    return (
      <ProWaiting
        header={header}
        testID={testID}
        stopped={context.failed ? { kind: stopKind(context.failed), retry: context.retry } : null}
      />
    );
  return null;
}

/** A read refused because the right or the branch is gone: Espace Pro's context is read again. */
export function useLost(error: unknown) {
  const client = useQueryClient();
  const kind = error ? failureOf(error).kind : null;
  const lost = kind === "forbidden" || kind === "missing";
  useEffect(() => {
    if (lost) void client.invalidateQueries({ queryKey: keys.pro(), exact: true }, { cancelRefetch: false });
  }, [lost, client]);
}

/** Produits' « En boutique » (F02, F03 of handoff 3's part 2, redrawn). `views`: the way to its Plans d'offre
 * (src/pro/ShelfFlow.tsx). */
export function ProductsHome({ views }: { views: ReactNode }) {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const online = useOnline();
  const branchId = context.active?.branch.id ?? "";
  const merchantId = context.active?.branch.merchant_id ?? "";
  // Under a page a link opened, it waits to be seen before it reads.
  const focused = useIsFocused();
  const [seen, setSeen] = useState(focused);
  if (focused && !seen) setSeen(true);
  const products = useProducts(branchId, seen);
  useLost(products.error);
  // Prices and counts change from other pages too, and a price ends by itself: read at every visit.
  useReadOnReturn(branchId, "products", true, true);
  // The branch's proposals, waiting or answered (cat §5.1): read for anyone at the branch, kept for offline.
  const proposals = useQuery({
    queryKey: keys.branch(branchId, "proposals"),
    queryFn: branchProposalsQuery(send, merchantId, branchId),
    enabled: seen && branchId !== "" && merchantId !== "",
  });
  const read = products.data;
  // Those it took away are gone from the shop: the server keeps them, Mes produits doesn't show them.
  const all = (read?.data.items ?? []).filter((one) => one.state !== "removed");
  const now = useServerNow(
    read?.data.serverTime ?? read?.at ?? undefined,
    products.dataUpdatedAt,
    all.flatMap((one) => (one.price?.last ? [one.price.last.expiresAt] : [])),
  );
  const [words, setWords] = useState("");
  const notice = useSaid(branchId);
  // Another branch: its own list, looked through afresh.
  const [shownFor, setShownFor] = useState(branchId);
  if (shownFor !== branchId) {
    setShownFor(branchId);
    setWords("");
  }
  // What a change said is for the visit it followed: leaving or another branch forgets it.
  useEffect(
    () => () => {
      say(null);
    },
    [branchId],
  );

  const gate = useGate(context, "products-waiting");
  if (gate || !context.active) return gate;
  if (!read)
    return (
      <ProWaiting header={header} testID="products-waiting" stopped={stopOf(products, () => void products.refetch())} />
    );
  const editable = mayRegister(context.active);
  const counts = hasCapability(context.active.capabilities, "adjust_stock");
  const long = all.length > LONG;
  return (
    <MyProducts
      header={header}
      views={views}
      onPrices={
        mayConfirmPrices(context.active)
          ? () => {
              router.push(PRICES);
            }
          : null
      }
      items={(long ? all.filter((one) => matches(one.variant.title, words)) : all).map((one) =>
        // With no time of the server's, nothing says a price still counts.
        shelfLine(one, now, read.data.hidden !== undefined || now === 0, counts),
      )}
      none={all.length === 0}
      stale={staleOf(read.at, online, [products], () => void products.refetch())}
      find={long ? { value: words, onChange: setWords } : null}
      notice={notice}
      onOpen={
        editable
          ? (registration) => {
              const product = all.find((one) => one.id === registration);
              if (!product) return;
              say(null);
              router.push({ pathname: PRODUCT, params: { id: product.variant.id, etat: product.condition } });
            }
          : null
      }
      onAdd={
        editable
          ? () => {
              say(null);
              // Pressed twice, it opens once.
              router.navigate(FIND);
            }
          : null
      }
      pending={proposals.data?.data.items.filter((one) => !isHeld(one, all)).map(pendingOf)}
      onFollow={(id) => {
        say(null);
        router.push({ pathname: PROPOSAL, params: { id } });
      }}
      offline={!online}
    />
  );
}

/** One approved, then added by the shop itself, is among its products now: in the condition it was
 * proposed in, or in the only one the catalog takes. */
function isHeld({ variant, condition, registration }: OwnProposal, products: readonly OwnProduct[]): boolean {
  const elsewhere = registration?.outcome === "not_registered" && registration.reason === "condition_not_allowed";
  return products.some(
    (held) => held.variant.id === variant?.id && (condition === undefined || held.condition === condition || elsewhere),
  );
}

/** What the guidance asks that M07 can't draw. */
const MANUAL: ProStep = { kind: "manual" };

/** « Quel produit vendez-vous ? » (F05, F11 of handoff 3's part 2, redrawn): the catalogue and its search at once, by the
 * words as they're typed (the founder's words of 31 December 2026, ADR-103). What's said to the microphone, where voice is
 * on, is guided by Mon Bro (M07 / Recherche guidée, F21 to F25 of handoff 4's part 1), as a buyer's is (ADR-097), with the
 * catalogue's search whenever the guidance can't serve (T69). */
export function ProductsSearch() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const online = useOnline();
  const branchId = context.active?.branch.id ?? "";
  const products = useProducts(branchId);
  const [words, setWords] = useState("");
  const opened = useOpenedFor(branchId);
  const allowed = context.active ? mayRegister(context.active) : false;
  const guided = useSelectionGuide({ send, branchId, enabled: opened === branchId && allowed, online });
  const guideView = guided.guide.view;
  // The catalogue's search, until something is said, and whenever the guidance can't serve what was (T69).
  const [said, setSaid] = useState(false);
  // The microphone was pressed: what stops it from then on is told here, and the keyboard waits for a touch.
  const [spoke, setSpoke] = useState(false);
  // A recording's session ended before its words came back: they're to be said again, or typed.
  const [lost, setLost] = useState(false);
  const catalog = opened !== branchId || !allowed || !said || guideView.kind === "catalog";
  // Words the guidance carried over are cut to what the catalog's search takes, and searched at once
  // when the guidance stops: while it serves, they settle with no wait.
  const settledWords = useSettled(words.trim().slice(0, MOST_WORDS).trim(), catalog ? SETTLE_MS : 0);
  const held = catalog ? null : guided.guide.session;
  const needs = held ? selectionNeedsOf(held) : null;
  const categoryId = held ? selectionCategoryOf(held) : null;
  const schema = useQuery({
    queryKey: keys.categorySchema(categoryId ?? ""),
    queryFn: categorySchemaQuery(send, categoryId ?? ""),
    enabled: needs === "schema" && categoryId !== null,
  });
  const categories = useQuery({
    queryKey: keys.categories(),
    queryFn: categoriesQuery(send),
    enabled: held !== null,
  });

  const found = useInfiniteQuery({
    queryKey: keys.entries(settledWords),
    queryFn: ({ pageParam }) => entriesQuery(send, settledWords, pageParam)(),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.data.next,
    enabled: branchId !== "" && catalog,
  });

  // The step, drawn only through the app's components (T67): its schema's labels and choices, or the
  // catalog's categories, read first when it asks by them.
  const unread = (query: { error: unknown; fetchStatus: string }) =>
    query.error !== null && query.fetchStatus !== "fetching";
  const readStopped =
    needs === "schema" && categoryId !== null && unread(schema)
      ? schema
      : needs === "categories" && unread(categories)
        ? categories
        : null;
  const step: ProStep | null =
    held && guideView.kind === "ready"
      ? needs === "schema" && categoryId === null
        ? MANUAL
        : selectionStepOf(held, { categories: categories.data?.data.items, schema: schema.data?.data })
      : null;
  const manual = step?.kind === "manual";
  const toManual = guided.unusable;
  useEffect(() => {
    if (manual) toManual();
  }, [manual, toManual]);

  // M07's voice (slice 4's, in vous): its transcript, once the shop continues, goes to the session, which guides from
  // there on.
  const voice = useVoice({
    send,
    online,
    session: guideView.kind === "ready" ? guided.guide.session : null,
    place: selectionVoice(branchId),
    say: (key) => tp(`voice.${key}`),
    onHeard: (text, from) => {
      setWords(text);
      setSaid(true);
      guided.say(text, from);
    },
    onExpired: () => {
      setLost(true);
      guided.expired();
    },
  });
  const voiceSlot: VoiceSlot = {
    mic: voice.mic,
    refused: voice.view.kind === "refused",
    onMic: () => {
      setSpoke(true);
      setLost(false);
      voice.start();
    },
    onSettings: voice.openSettings,
  };

  const gate = useGate(context, "products-waiting");
  if (gate || !context.active) return gate;
  if (opened !== branchId || !mayRegister(context.active)) return <Redirect href={HOME} />;
  const sold = new Set(
    (products.data?.data.items ?? []).filter((one) => one.state !== "removed").map((one) => one.variant.id),
  );
  const resultOf = (card: OwnCard) => foundLine(card, sold.has(card.id));
  const onOpen = (id: string) => {
    router.push({ pathname: PRODUCT, params: { id } });
  };
  const onNotListed = () => {
    // F12, with the search's words carried in.
    router.push({ pathname: PROPOSE, params: { nom: words.trim().slice(0, MOST_WORDS).trim() } });
  };

  // A voice step, over the search: the consent, the recording, its transcription and their stops.
  if (voice.view.kind !== "idle" && voice.view.kind !== "refused")
    return (
      <FindVoice
        view={voice.view}
        words={words}
        onWords={setWords}
        onSearch={() => {
          // Typed before anything was said, words are the catalogue's to search (ADR-103).
          if (said) guided.say(words);
          else voice.write();
        }}
        voice={voiceSlot}
        onAccept={voice.accept}
        onStop={voice.stop}
        onWrite={voice.write}
        onRetry={voice.retry}
        onAgain={voice.start}
        onEdit={voice.edit}
        onGo={voice.go}
        w={proVoice}
        frame={proVoiceFrame(header)}
        label={tp("products.guide.field")}
        backLabel={tp("voice.writeBack")}
      />
    );
  // A step M07 can't draw is the catalog's search from this render on, never one frame of its products.
  if (!catalog && !manual) {
    const status: ProGuidedStatus = readStopped
      ? { kind: "interrupted", offline: failureOf(readStopped.error).kind === "offline", tap: false }
      : guideView.kind === "opening"
        ? { kind: "opening" }
        : guideView.kind === "waiting"
          ? { kind: "waiting" }
          : guideView.kind === "interrupted"
            ? { kind: "interrupted", offline: guideView.offline, tap: guideView.tap }
            : guideView.kind === "limited"
              ? { kind: "limited", title: tooManyPro(guideView.wait) }
              : step?.kind === "describe"
                ? { kind: "describe" }
                : { kind: "ready" };
    const results = held ? productsOf(held).map(resultOf) : [];
    return (
      <ProGuidedSearch
        header={header}
        words={words}
        onWords={setWords}
        onSearch={() => {
          guided.say(words);
        }}
        voice={voiceSlot}
        status={status}
        question={step?.kind === "question" ? step.question : null}
        pending={held && step ? unconfirmedOf(held) : []}
        turn={held?.version ?? 0}
        results={results}
        none={step?.kind === "none" || (step?.kind === "products" && results.length === 0)}
        onCancel={guided.cancel}
        onRetry={
          readStopped
            ? () => {
                void readStopped.refetch();
              }
            : guided.retry
        }
        onAnswer={guided.answer}
        onOpen={onOpen}
        onNotListed={onNotListed}
        onBrowse={guided.browse}
      />
    );
  }
  return (
    <FindProduct
      header={header}
      words={words}
      onWords={setWords}
      // No microphone that can't be used, unless it stopped under the person's hand: its line says why.
      voice={voice.mic && (voice.mic.kind === "ready" || spoke) ? voiceSlot : null}
      // With words there already, their products are what's looked at: the keyboard would cover them.
      autoFocus={words === "" && !spoke}
      note={
        lost && !said ? "lost" : said && (guideView.kind === "catalog" ? guideView.note : manual) ? "unguided" : null
      }
      results={found.data ? found.data.pages.flatMap((page) => page.data.items).map(resultOf) : null}
      stopped={
        found.fetchStatus === "fetching"
          ? null
          : stopOf(found, () => void (found.data ? found.fetchNextPage() : found.refetch()), true)
      }
      onOpen={onOpen}
      onMore={found.hasNextPage ? () => void found.fetchNextPage() : null}
      reading={found.isFetchingNextPage}
      onNotListed={onNotListed}
    />
  );
}

/** Its name, with its condition: a variant may be sold new and used. */
const nameOf = (product: OwnProduct) =>
  tp("products.withCondition", { title: product.variant.title, condition: conditionWord(product.condition) });

/** Mettre en pause, reprendre ou retirer (F10 of handoff 3's part 2), one product at a time. */
export function ProductsChange() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const command = useCommand();
  const { id = "" } = useLocalSearchParams<{ id?: string }>();
  const branchId = context.active?.branch.id ?? "";
  const products = useProducts(branchId);
  const [action, setAction] = useState<ChangeAction | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [stopped, setStopped] = useState<Stopped["kind"] | null>(null);
  const [done, setDone] = useLeaving();
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  /** The change sent whose answer was lost: a retry sends exactly this one, under the same key, even if the list read
   * since shows it done (the server then replays its first answer). */
  const [unanswered, setUnanswered] = useState<Change | null>(null);
  const flying = useRef(false);
  const opened = useOpenedFor(branchId);

  const gate = useGate(context, "products-waiting");
  if (gate || !context.active) return gate;
  if (opened !== branchId || !mayRegister(context.active)) return <Redirect href={HOME} />;
  const product = products.data?.data.items.find((one) => one.id === id && one.state !== "removed");
  // Taken away just now, it leaves by itself, with what it did said there.
  if (products.data && !product && !done) return <Redirect href={HOME} />;
  // One Studio took out of the catalog can only leave the shop.
  const actions: ChangeAction[] = !product
    ? []
    : product.archived
      ? ["remove"]
      : [product.state === "paused" ? "resume" : "pause", "remove"];

  async function go(chosen: OwnProduct) {
    if (action === null) {
      setError(tp("products.change.choose"));
      return;
    }
    if (flying.current) return;
    flying.current = true;
    const change = unanswered ?? { action, registration_id: chosen.id, expected_version: chosen.version };
    setBusy(true);
    setStopped(null);
    setRefusal(undefined);
    try {
      const answer = await changeProduct(send, branchId, command.key(JSON.stringify({ branchId, change })), change);
      command.settle();
      setUnanswered(null);
      if (answer.data) applyProduct(client, branchId, answer.data);
      else void products.refetch();
      say({
        branchId,
        text: answer.data
          ? tp(`products.change.done.${action}`, { title: chosen.variant.title })
          : tp("products.change.conflict"),
      });
      setDone(true);
    } catch (failed) {
      command.settle(failed);
      const failure = failureOf(failed);
      if (failure.kind === "offline" || failure.kind === "unavailable") {
        setStopped(failure.kind);
        setUnanswered(change);
      } else if (failure.kind === "rateLimited" || failure.kind === "signedOut") {
        // Nothing judged (T54): a try with no answer stays so, under its key (`useCommand` keeps it).
        if (failure.kind === "rateLimited") setRefusal(tooManyPro(failure.waitSeconds));
      } else {
        setUnanswered(null);
        setRefusal(refusedPro(failure.kind));
        if (failure.kind === "forbidden" || failure.kind === "missing")
          void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      }
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }
  const onGo = () => {
    if (product) void go(product);
  };

  return (
    <ProductChange
      header={header}
      name={product ? nameOf(product) : null}
      actions={actions}
      action={action}
      onAction={(next) => {
        // Another action is another command; one whose answer was lost stays said until then.
        if (next !== action) {
          setUnanswered(null);
          setStopped(null);
        }
        setAction(next);
        setError(undefined);
      }}
      error={error}
      onGo={onGo}
      onCancel={() => {
        router.back();
      }}
      busy={busy}
      refusal={refusal}
      stopped={stopped ? { kind: stopped, retry: onGo } : null}
      offline={!online}
    />
  );
}
