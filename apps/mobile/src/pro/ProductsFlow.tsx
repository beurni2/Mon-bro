// M07 · Mes produits as a person uses it, in the Boutique tab (cat §5, §12.1; T20, T52, T54, T65;
// docs/plans/stage-2-app-mes-produits.md):
// - `ProductsHome`: the active branch's registrations (`listBranchProducts`, every page, kept for
//   reading offline), filtered on the phone by state and availability (removed ones only when asked
//   for); for a role holding a catalog task (FQ41: `CATALOG_TASKS`), each one's availability, sent
//   as one change under its own key and shown only as the server answers it, "Gérer" for one or
//   several, and "Ajouter des produits". Anyone else at the branch reads the list, and the server
//   decides again (T20).
// - `ProductsTypes` (F04), `ProductsSearch` (F05, F11) and `ProductsVariant` (F06): the catalog
//   browsed for registration, with its brands and its count of pages, every choice kept on the
//   phone for the branch at once with its condition and availability (src/pro/selection.ts), a
//   family never offered (FQ53), nothing preselected but "Inconnue" (cat §5.1, §5.2).
// - `ProductsReview`: F07, then the registration under the key the note holds (T54), and F09 with
//   the server's answer row by row, or F08 when no answer came: the selection and its key kept, a
//   row said registered only once a fresh list shows it active.
// - `ProductsChange` (F10): pause, resume, removal or re-confirm of the chosen registrations, each
//   with the version read, under one key, what stops and what stays said first (cat §5.3).
// Every command names the branch in its path; a branch chosen meanwhile closes the screen's work for
// the old one (each branch keeps its own selection). Offline, Mes produits reads from the phone with
// the time of its last answer, and nothing is sent: no command is queued (T52).
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import type { Failure } from "../api/failures.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import {
  brandsQuery,
  changeProducts,
  entriesQuery,
  pagesOf,
  productsQuery,
  sameBrand,
  registerProducts,
  shopTypesQuery,
  variantEntryQuery,
  type Availability,
  type Change,
  type EntryFilters,
  type OwnBatch,
  type OwnCard,
  type OwnProduct,
} from "../api/products.ts";
import { categoriesQuery } from "../api/profile.ts";
import { branchProposalsQuery, type OwnProposal } from "../api/proposals.ts";
import { FailureError, type Fetched } from "../api/query.ts";
import { categorySchemaQuery } from "../api/requests.ts";
import { selectionVoice } from "../api/selection.ts";
import { tp } from "../copy/index.ts";
import { MOST_WORDS } from "../requests/draft.ts";
import { useVoice } from "../requests/dictation.ts";
import { ProGuidedSearch, proVoiceFrame, type ProGuidedStatus } from "../screens/ProGuided.tsx";
import { ProWaiting, type ProStale } from "../screens/Pro.tsx";
import {
  LONG,
  ProductChanges,
  Products,
  ProductSearch,
  RegistrationDone,
  RegistrationResume,
  SelectionReview,
  ShopTypes,
  VariantCheck,
  type CardView,
  type ChangeAction,
  type ProductView,
  type RowView,
  type ProductFilter,
} from "../screens/Products.tsx";
import { waitText } from "../screens/failures.ts";
import type { Stopped } from "../screens/Register.tsx";
import { FindVoice, proVoice, type VoiceSlot } from "../screens/Voice.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { useProContext, type BranchAccess, type ProContextState } from "./context.tsx";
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
import { availabilityWord, cardLine, conditionWord, counted, exactLine } from "./productWords.ts";
import { pendingOf } from "./proposalWords.ts";
import {
  chooseTypes,
  dropInFlight,
  holdRegistration,
  keepBranches,
  MOST_SELECTED,
  pick,
  restoreInFlight,
  selectionsOf,
  settleRegistration,
  unpick,
  useSelection,
  type InFlight,
  type Picked,
} from "./selection.ts";
import { CATALOG_TASKS, hasCapability } from "./words.ts";

/** How long the typing rests before the search is sent. */
const SETTLE_MS = 350;

export const HOME = "/pro/boutique/produits";
/** F12, and a proposal's screens (src/pro/ProposalsFlow.tsx). */
export const PROPOSE = "/pro/boutique/produits/proposer";
export const PROPOSAL = "/pro/boutique/produits/proposition";

export const failureOf = (error: unknown): Failure =>
  error instanceof FailureError ? error.failure : { kind: "unavailable" };
/** Too many tries, in Espace Pro's words: the server's wait as it gave it, or "plus tard"; the app
 * never invents one. */
export const tooManyPro = (wait: number | null) =>
  wait === null ? tp("products.review.rateLimitedLater") : tp("products.review.rateLimited", { time: waitText(wait) });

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

const productOf = (product: OwnProduct): ProductView => ({
  ...cardOf(product.variant),
  registration: product.id,
  state: product.state,
  condition: conditionWord(product.condition),
  availability: product.availability,
  archived: product.archived,
});

type ProductList = Fetched<{ items: OwnProduct[] }>;

/** The active branch's registrations, read for anyone at the branch (and kept for offline); M11's stock
 * reads them too. */
export function useProducts(branchId: string) {
  const send = useApi();
  return useQuery({
    queryKey: keys.branch(branchId, "products"),
    queryFn: productsQuery(send, branchId),
    enabled: branchId !== "",
  });
}

/** The server's order: by the variant's title, then condition, then id. */
const byTitle = (a: OwnProduct, b: OwnProduct) =>
  a.variant.title.localeCompare(b.variant.title, "fr") ||
  a.condition.localeCompare(b.condition) ||
  a.id.localeCompare(b.id);

/** Folds a batch's answer into the branch's list at once, then reads the list again. A row is
 * replaced only by the same version or a newer one, so a receipt replayed for a retry never undoes
 * a later change; a list never read isn't made up from the batch alone. Says how many are active
 * after it when the list was known (otherwise null: F09 then leaves its count out). */
function applyBatch(client: QueryClient, branchId: string, batch: OwnBatch): number | null {
  const key = keys.branch(branchId, "products");
  const old = client.getQueryData<ProductList>(key);
  let active: number | null = null;
  if (old) {
    const byId = new Map(old.data.items.map((one) => [one.id, one]));
    for (const result of batch.results) {
      if (result.outcome === "rejected") continue;
      const held = byId.get(result.product.id);
      if (!held || result.product.version >= held.version) byId.set(result.product.id, result.product);
    }
    const items = [...byId.values()].sort(byTitle);
    client.setQueryData<ProductList>(key, { data: { items }, at: old.at });
    active = items.filter((one) => one.state === "active").length;
  }
  void client.invalidateQueries({ queryKey: key, exact: true });
  return active;
}

// What a change did, said on Mes produits once the person is back there (F10's answer).
let said: { branchId: string; text: string } | null = null;
const hearers = new Set<() => void>();
function say(next: { branchId: string; text: string } | null) {
  said = next;
  for (const hear of hearers) hear();
}
function useSaid(branchId: string): string | null {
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
  return now?.branchId === branchId ? now.text : null;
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

const shown = (product: OwnProduct, filter: ProductFilter) => {
  if (filter === "all") return product.state !== "removed";
  if (filter === "paused" || filter === "removed") return product.state === filter;
  return product.state === "active" && product.availability === filter;
};

/** F02 · Mes produits and F03 · Aucun produit. */
export function ProductsHome() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const command = useCommand();
  const branchId = context.active?.branch.id ?? "";
  const merchantId = context.active?.branch.merchant_id ?? "";
  const products = useProducts(branchId);
  useLost(products.error);
  // The branch's proposals, waiting or answered (cat §5.1): read for anyone at the branch, kept for offline.
  const proposals = useQuery({
    queryKey: keys.branch(branchId, "proposals"),
    queryFn: branchProposalsQuery(send, merchantId, branchId),
    enabled: branchId !== "" && merchantId !== "",
  });
  const [filter, setFilter] = useState<ProductFilter>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ registration: string; text: string } | null>(null);
  // Under a product's line, while the focus goes back to its button: said as it appears (ux §22).
  useAnnounce(error ? `${error.registration}:${error.text}` : null, error?.text);
  const notice = useSaid(branchId);
  const listed = context.pro?.branches.map((one) => one.branch.id).join(",");

  // A branch Espace Pro no longer lists loses its selection on the phone.
  useEffect(() => {
    if (listed !== undefined) void keepBranches(listed.split(",").filter(Boolean)).catch(() => undefined);
  }, [listed]);
  // Another branch: its own list, nothing chosen, nothing open.
  const [shownFor, setShownFor] = useState(branchId);
  if (shownFor !== branchId) {
    setShownFor(branchId);
    setSelected(null);
    setOpen(null);
    setError(null);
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
  const active = context.active;
  const editable = mayRegister(active);
  const read = products.data;
  if (!read)
    return (
      <ProWaiting header={header} testID="products-waiting" stopped={stopOf(products, () => void products.refetch())} />
    );
  const all = read.data.items;

  async function setAvailability(registration: string, availability: Availability) {
    setOpen(null);
    const product = all.find((one) => one.id === registration);
    if (busy !== null || !product) return;
    if (product.availability === availability) {
      // Already what the server holds (a list read again after a lost answer shows it): nothing to send.
      if (error?.registration === registration) setError(null);
      return;
    }
    const change: Change = {
      action: "set_availability",
      registration_id: registration,
      expected_version: product.version,
      availability,
    };
    setBusy(registration);
    setError(null);
    try {
      const answer = await changeProducts(send, branchId, command.key(JSON.stringify({ branchId, change })), [change]);
      command.settle();
      applyBatch(client, branchId, answer.data);
      if (answer.data.results.some((one) => one.outcome === "rejected")) {
        setError({ registration, text: counted("products.conflictOne", "products.conflictMany", 1) });
        void products.refetch();
      }
    } catch (failed) {
      command.settle(failed);
      const failure = failureOf(failed);
      const kind = failure.kind;
      // A lost answer says nobody knows yet, and the list is read again to show what the server holds;
      // too many tries say the server's wait (the command keeps its key, T54).
      const unknown = kind === "offline" || kind === "unavailable";
      setError({
        registration,
        text:
          failure.kind === "rateLimited"
            ? tooManyPro(failure.waitSeconds)
            : tp(unknown ? "products.availabilityUnknown" : "products.availabilityFailed"),
      });
      if (unknown) void products.refetch();
      if (kind === "forbidden" || kind === "missing")
        void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
    } finally {
      setBusy(null);
    }
  }

  // A short list has no filter, and forgets the one chosen while it was long: nothing stays hidden
  // when it grows again.
  const long = all.filter((one) => one.state !== "removed").length > LONG;
  if (!long && filter !== "all") setFilter("all");
  const items = all.filter((one) => shown(one, long ? filter : "all")).map(productOf);
  return (
    <Products
      header={header}
      items={items}
      none={all.every((one) => one.state === "removed")}
      stale={staleOf(read.at, online, [products], () => void products.refetch())}
      filter={
        long
          ? {
              value: filter,
              onChoose: (value) => {
                setFilter(value);
                setOpen(null);
                say(null);
              },
            }
          : null
      }
      open={open}
      onOpen={setOpen}
      editable={editable}
      onAvailability={(registration, value) => {
        void setAvailability(registration, value);
      }}
      busy={busy}
      error={error}
      selected={selected}
      onSelecting={(on) => {
        setSelected(on ? [] : null);
      }}
      onToggle={(registration) => {
        setSelected((now) =>
          now === null
            ? now
            : now.includes(registration)
              ? now.filter((one) => one !== registration)
              : [...now, registration],
        );
      }}
      onManage={(registrations) => {
        say(null);
        router.push({ pathname: "/pro/boutique/produits/gerer", params: { ids: registrations.join(",") } });
        setSelected(null);
      }}
      onPlan={
        hasCapability(active.capabilities, "publish_offers")
          ? (produit) => {
              say(null);
              router.push({ pathname: "/pro/boutique/produits/creer/pieces", params: { produit } });
            }
          : null
      }
      notice={notice}
      onAdd={() => {
        say(null);
        router.push("/pro/boutique/produits/types");
      }}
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
    (held) =>
      held.state !== "removed" &&
      held.variant.id === variant?.id &&
      (condition === undefined || held.condition === condition || elsewhere),
  );
}

/** F04 · Type de boutique. */
export function ProductsTypes() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const branchId = context.active?.branch.id ?? "";
  const selection = useSelection(branchId || null);
  const types = useQuery({ queryKey: keys.shopTypes(), queryFn: shopTypesQuery(send) });
  const opened = useOpenedFor(branchId);
  const gate = useGate(context, "products-waiting");
  if (gate || !context.active) return gate;
  if (opened !== branchId || !mayRegister(context.active)) return <Redirect href={HOME} />;
  const chosen = selection.types;
  return (
    <ShopTypes
      header={header}
      types={types.data?.data.items ?? null}
      chosen={chosen}
      onToggle={(id) => {
        void chooseTypes(branchId, chosen.includes(id) ? chosen.filter((one) => one !== id) : [...chosen, id]).catch(
          () => undefined,
        );
      }}
      stopped={types.data ? null : stopOf(types, () => void types.refetch())}
      onGo={() => {
        router.push("/pro/boutique/produits/recherche");
      }}
    />
  );
}

/** The conditions each variant is registered in at the branch, active or paused. */
function registeredOf(items: readonly OwnProduct[] | undefined): Map<string, string[]> {
  const registered = new Map<string, string[]>();
  for (const one of items ?? [])
    if (one.state !== "removed")
      registered.set(one.variant.id, [...(registered.get(one.variant.id) ?? []), conditionWord(one.condition)]);
  return registered;
}

/** M07 / Recherche guidée's step and products, or null while it isn't drawn (Stage 2A slice 5). */
const MANUAL: ProStep = { kind: "manual" };

/** F05 · Recherche and F11 · Aucun résultat; guided by the shop's words and voice since Stage 2A
 * (M07 / Recherche guidée, F21 to F25 of handoff 4's part 1), with today's search whenever the
 * guidance can't serve (T69). */
export function ProductsSearch() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const online = useOnline();
  const branchId = context.active?.branch.id ?? "";
  const selection = useSelection(branchId || null);
  const products = useProducts(branchId);
  const types = useQuery({ queryKey: keys.shopTypes(), queryFn: shopTypesQuery(send) });
  const categories = useQuery({ queryKey: keys.categories(), queryFn: categoriesQuery(send) });
  const [words, setWords] = useState("");
  const [brand, setBrand] = useState<string | null>(null);
  const [subcategory, setSubcategory] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  // Whether the last results read ran past one page: kept while other words are read, so the filters
  // don't come and go at each letter.
  const [many, setMany] = useState(false);
  /** The cursors of the pages reached for the search's words and filters: the first page has none. */
  const [paging, setPaging] = useState<{ key: string; cursors: (string | null)[] }>({ key: "", cursors: [null] });
  const opened = useOpenedFor(branchId);
  const allowed = context.active ? mayRegister(context.active) : false;
  const guided = useSelectionGuide({ send, branchId, enabled: opened === branchId && allowed, online });
  const guideView = guided.guide.view;
  // Today's search: the guidance off for this person, offline at the opening, or unavailable (T69).
  const catalog = opened !== branchId || !allowed || guideView.kind === "catalog";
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

  const chosenTypes = selection.types;
  const typeCategories = new Set(
    (types.data?.data.items ?? []).filter((one) => chosenTypes.includes(one.id)).flatMap((one) => one.category_ids),
  );
  const allCategories = categories.data?.data.items ?? [];
  const subcategories =
    typeCategories.size === 0
      ? allCategories
      : allCategories.filter(
          (one) => typeCategories.has(one.id) || (one.parent_id !== undefined && typeCategories.has(one.parent_id)),
        );
  const brandFilters: Omit<EntryFilters, "brand"> = {
    q: settledWords || undefined,
    category_id: subcategory ?? undefined,
    shop_type_id: subcategory === null && chosenTypes.length === 1 ? chosenTypes[0] : undefined,
  };
  const filters: EntryFilters = { ...brandFilters, brand: brand ?? undefined };
  const filterKey = JSON.stringify(filters);
  // Settled words or filters that change start again from the first page, and forget the pages
  // reached, so coming back to earlier filters starts from their first page too.
  if (paging.key !== filterKey) setPaging({ key: filterKey, cursors: [null] });
  const cursors = paging.key === filterKey ? paging.cursors : [null];
  const setCursors = (change: (now: (string | null)[]) => (string | null)[]) => {
    setPaging({ key: filterKey, cursors: change(cursors) });
  };
  // The brands are read when "Marque" opens, and while one is chosen, to check it still leaves a
  // result: a brand the other filters exclude is dropped once their whole list says so, so the
  // search never reads "Aucun produit trouvé" for a filter F11 doesn't show.
  const brands = useQuery({
    queryKey: keys.brands(JSON.stringify(brandFilters)),
    queryFn: brandsQuery(send, brandFilters),
    enabled: branchId !== "" && catalog && (open === "brand" || brand !== null),
  });
  const listed = brands.data?.data;
  if (brand !== null && listed?.complete && !listed.items.some((one) => sameBrand(one, brand))) setBrand(null);
  const checking = brand !== null && listed === undefined && brands.fetchStatus === "fetching";
  const cursor = cursors.at(-1) ?? null;
  const page = useQuery({
    queryKey: keys.entries(filterKey, cursor ?? ""),
    queryFn: entriesQuery(send, filters, cursor),
    enabled: branchId !== "" && !checking && catalog,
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

  // M07's voice (slice 4's, in vous): beside the words while the guidance draws a step; its
  // transcript, once the shop continues, goes to the session as typed words do.
  const voice = useVoice({
    send,
    online,
    session: guideView.kind === "ready" ? held : null,
    place: selectionVoice(branchId),
    say: (key) => tp(`voice.${key}`),
    onHeard: (text, from) => {
      setWords(text);
      guided.say(text, from);
    },
    onExpired: guided.expired,
  });
  const voiceSlot: VoiceSlot = {
    mic: voice.mic,
    refused: voice.view.kind === "refused",
    onMic: voice.start,
    onSettings: voice.openSettings,
  };

  const gate = useGate(context, "products-waiting");
  if (gate || !context.active) return gate;
  if (opened !== branchId || !mayRegister(context.active)) return <Redirect href={HOME} />;
  const picked = new Set(selection.items.map((one) => one.card.id));
  const registered = registeredOf(products.data?.data.items);
  const next = page.data?.data.next ?? null;
  const onTick = (id: string) => {
    if (picked.has(id)) void unpick(branchId, id).catch(() => undefined);
    else router.push({ pathname: "/pro/boutique/produits/variante", params: { id } });
  };
  const onNotListed = () => {
    // F12, with the search's words and subcategory carried in.
    router.push({
      pathname: PROPOSE,
      params: { nom: words.trim().slice(0, MOST_WORDS).trim(), categorie: subcategory ?? "" },
    });
  };
  const onReview = () => {
    router.push("/pro/boutique/produits/verifier");
  };
  const resultOf = (card: OwnCard) => ({
    ...cardOf(card),
    picked: picked.has(card.id),
    registered: registered.get(card.id) ?? [],
  });

  // A step M07 can't draw is the catalog's search from this render on, never one frame of its products.
  if (!catalog && !manual) {
    // A voice step, over M07: the consent, the recording, its transcription and their stops.
    if (voice.view.kind !== "idle" && voice.view.kind !== "refused")
      return (
        <FindVoice
          view={voice.view}
          words={words}
          onWords={setWords}
          onSearch={() => {
            guided.say(words);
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
        onTick={onTick}
        selected={selection.items.length}
        full={selection.items.length >= MOST_SELECTED}
        onReview={onReview}
        onNotListed={onNotListed}
        onBrowse={guided.browse}
      />
    );
  }
  const pages = pagesOf(page.data?.data.total ?? 0, cursors.length, next !== null);
  if (page.data && many !== pages > 1) setMany(pages > 1);
  return (
    <ProductSearch
      guideNote={guideView.kind === "catalog" ? guideView.note : manual}
      header={header}
      words={words}
      onWords={setWords}
      subcategories={subcategories}
      subcategory={subcategory}
      onSubcategory={(id) => {
        setSubcategory(id);
        setOpen(null);
      }}
      brands={listed?.items ?? null}
      brandsState={
        listed
          ? null
          : brands.fetchStatus === "paused"
            ? "offline"
            : brands.error && brands.fetchStatus !== "fetching"
              ? "failed"
              : "loading"
      }
      onBrandsRetry={() => void brands.refetch()}
      brand={brand}
      onBrand={(name) => {
        setBrand(name);
        setOpen(null);
      }}
      open={open}
      onOpen={setOpen}
      results={page.data ? page.data.data.items.map(resultOf) : null}
      stopped={page.data ? null : stopOf(page, () => void page.refetch(), true)}
      onTick={onTick}
      page={cursors.length}
      pages={pages}
      filters={many || subcategory !== null || brand !== null}
      onPrevious={
        cursors.length > 1
          ? () => {
              setCursors((now) => now.slice(0, -1));
            }
          : undefined
      }
      onNext={
        next
          ? () => {
              setCursors((now) => [...now, next]);
            }
          : undefined
      }
      selected={selection.items.length}
      full={selection.items.length >= MOST_SELECTED}
      onReview={onReview}
      onNotListed={onNotListed}
      onChangeSearch={() => {
        setWords("");
        setBrand(null);
        setSubcategory(null);
      }}
    />
  );
}

/** F06 · Variante et état. */
export function ProductsVariant() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const { id = "", depuis } = useLocalSearchParams<{ id?: string; depuis?: string }>();
  const branchId = context.active?.branch.id ?? "";
  const selection = useSelection(branchId || null);
  const products = useProducts(branchId);
  const entry = useQuery({ queryKey: keys.entry(id), queryFn: variantEntryQuery(send, id), enabled: id !== "" });
  const inSelection = selection.items.find((one) => one.card.id === id);
  const [chosen, setCondition] = useState<"new" | "used" | null>(inSelection?.condition ?? null);
  const [availability, setAvailability] = useState<Availability>(inSelection?.availability ?? "unknown");
  const [error, setError] = useState<string | undefined>(undefined);
  const conditions = entry.data?.data.conditions;
  // A variant sold in one condition only has it chosen already; with two, nothing is (cat §5.2). One
  // chosen before the catalog stopped taking it no longer counts.
  const condition =
    chosen !== null && conditions?.includes(chosen) !== false
      ? chosen
      : conditions?.length === 1
        ? (conditions[0] ?? null)
        : null;

  const opened = useOpenedFor(branchId);
  const gate = useGate(context, "products-waiting");
  if (gate || !context.active) return gate;
  if (opened !== branchId || !mayRegister(context.active)) return <Redirect href={HOME} />;
  const variant = entry.data?.data ?? null;
  const registeredIn = new Set(
    (products.data?.data.items ?? [])
      .filter((one) => one.variant.id === id && one.state !== "removed")
      .map((one) => one.condition),
  );
  const held = condition !== null && registeredIn.has(condition);
  return (
    <VariantCheck
      header={header}
      card={variant ? { ...cardOf(variant), exact: exactLine(variant), photos: variant.photos ?? [] } : null}
      conditions={(conditions ?? []).map((value) => ({
        value,
        label: conditionWord(value),
        registered: registeredIn.has(value),
      }))}
      condition={condition}
      onCondition={(value) => {
        setCondition(value);
        setError(undefined);
      }}
      availability={availability}
      onAvailability={setAvailability}
      held={held}
      onProducts={() => {
        // From F12's close references, F12 stays under Mes produits: Back finds what was typed.
        if (depuis === "proposition") router.push(HOME);
        else router.dismissTo(HOME);
      }}
      error={error}
      stopped={entry.data ? null : stopOf(entry, () => void entry.refetch())}
      gone={variant?.archived ?? false}
      onConfirm={() => {
        // A condition already registered has nothing to confirm (R06): registering it again changes
        // nothing there, and Mes produits' own picker changes its availability.
        if (!variant || held) return;
        if (condition === null || !variant.conditions.includes(condition)) {
          setError(tp("products.variant.conditionError"));
          return;
        }
        const card: OwnCard = {
          id: variant.id,
          title: variant.title,
          attributes: variant.attributes,
          image: variant.image,
        };
        void pick(branchId, card, condition, availability).catch(() => undefined);
        // Chosen from F12's close references: straight on to F07 to register it, F12 left under it.
        if (depuis === "proposition") router.replace("/pro/boutique/produits/verifier");
        else router.back();
      }}
      onUnpick={
        inSelection
          ? () => {
              void unpick(branchId, id).catch(() => undefined);
              router.back();
            }
          : undefined
      }
    />
  );
}

/** A row of F07 or F08: its availability is the one chosen on F06, or, for a product the branch
 * already holds in that condition, the one Mes produits shows (a registration again changes
 * nothing there). */
const rowOf = (one: Picked, outcome?: RowView["outcome"], held?: OwnProduct): RowView => ({
  ...cardOf(one.card),
  condition: conditionWord(one.condition),
  availability: availabilityWord(held?.availability ?? one.availability),
  outcome,
});

/** The branch's registration of a picked product in its condition, active or paused, if any. */
const heldOf = (items: readonly OwnProduct[] | undefined, one: Picked) =>
  items?.find(
    (each) => each.variant.id === one.card.id && each.condition === one.condition && each.state !== "removed",
  );

/** A registration's answer, as F09 shows it. */
type Done = { rows: RowView[]; active: number | null; confirmed: number; rejected: number };

/** `active`: the branch's active registrations once the answer is folded in (F09's first line,
 * "2 produits actifs dans cette boutique"); `confirmed`: this answer's rows held by the branch. */
function doneOf(sent: readonly Picked[], batch: OwnBatch, active: number | null): Done {
  let confirmed = 0;
  let rejected = 0;
  const rows = batch.results.map((result, index) => {
    if (result.outcome === "rejected") {
      rejected += 1;
      const one = sent.find((each) => each.card.id === result.variant_id) ?? sent[index];
      const reason = result.reason as keyof typeof REASONS;
      return {
        ...(one
          ? rowOf(one)
          : {
              id: result.variant_id ?? String(index),
              title: "",
              line: "",
              named: "",
              photo: null,
              condition: "",
            }),
        outcome: { label: tp("products.done.rejected"), line: REASONS[reason]() },
      };
    }
    confirmed += 1;
    const product = result.product;
    return {
      ...cardOf(product.variant),
      condition: conditionWord(product.condition),
      availability: availabilityWord(product.availability),
      // Registered as asked, the page's title says it.
      ...(result.outcome === "unchanged" ? { outcome: { label: tp("products.done.unchanged") } } : {}),
    };
  });
  return { rows, active, confirmed, rejected };
}

const REASONS = {
  not_published: () => tp("products.done.reasons.not_published"),
  archived: () => tp("products.done.reasons.archived"),
  family: () => tp("products.done.reasons.family"),
  condition_not_allowed: () => tp("products.done.reasons.condition_not_allowed"),
  version_conflict: () => tp("products.done.reasons.version_conflict"),
  removed: () => tp("products.done.reasons.removed"),
} as const;

/** F07 · Vérifier la sélection, the registration, then F09 or F08. */
export function ProductsReview() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const branchId = context.active?.branch.id ?? "";
  const selection = useSelection(branchId || null);
  const products = useProducts(branchId);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  const [done, setDone] = useState<Done | null>(null);
  /** A try on its way: a second tap before the screen redraws sends nothing. */
  const flying = useRef(false);
  // Another branch chosen meanwhile: this screen's work was for the old one.
  const opened = useOpenedFor(branchId);

  const gate = useGate(context, "products-waiting");
  if (gate || !context.active) return gate;
  if (opened !== branchId) return <Redirect href={HOME} />;
  if (!mayRegister(context.active)) return <Redirect href={HOME} />;

  async function register() {
    if (flying.current) return;
    flying.current = true;
    setBusy(true);
    setRefusal(undefined);
    const sent = [...selectionAtSend()];
    let before: InFlight | null = null;
    try {
      const held = await holdRegistration(branchId, new Date().toISOString());
      before = held.before;
      const answer = await registerProducts(send, branchId, held.key, held.body);
      const settled = answer.data.results.flatMap((one) =>
        one.outcome === "rejected" ? [] : [one.product.variant.id],
      );
      await settleRegistration(branchId, settled).catch(() => undefined);
      const active = applyBatch(client, branchId, answer.data);
      setDone(doneOf(sent, answer.data, active));
    } catch (failed) {
      const failure = failureOf(failed);
      switch (failure.kind) {
        case "offline":
        case "unavailable":
          // Nobody knows whether the server did it: the key stays with the body (F08), and the list
          // is read again to see what it holds.
          void products.refetch();
          break;
        case "rateLimited":
        case "signedOut":
          // Nothing judged (T54): a try with no answer before this one stays in flight with its key,
          // which may have registered; this try's own key did nothing.
          await restoreInFlight(branchId, before).catch(() => undefined);
          if (failure.kind === "rateLimited") setRefusal(tooManyPro(failure.waitSeconds));
          break;
        case "forbidden":
          await dropInFlight(branchId).catch(() => undefined);
          setRefusal(tp("products.review.forbidden"));
          void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
          break;
        case "missing":
          await dropInFlight(branchId).catch(() => undefined);
          setRefusal(tp("products.review.gone"));
          void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
          break;
        default:
          await dropInFlight(branchId).catch(() => undefined);
          setRefusal(tp("products.review.invalid"));
      }
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }
  function selectionAtSend(): Picked[] {
    return selection.items;
  }

  if (done)
    return (
      <RegistrationDone
        header={header}
        rows={done.rows}
        active={done.active}
        confirmed={done.confirmed}
        rejected={done.rejected}
        onSee={() => {
          router.dismissTo(HOME);
        }}
      />
    );
  const body = JSON.stringify(selectionsOf(selection.items));
  const inFlight = selection.inFlight?.body === body ? selection.inFlight : null;
  if (inFlight && selection.items.length > 0) {
    const listed = products.data?.data.items ?? [];
    const confirmed = (one: Picked) =>
      listed.some(
        (each) => each.variant.id === one.card.id && each.condition === one.condition && each.state === "active",
      );
    const rows = selection.items.map((one) =>
      confirmed(one)
        ? rowOf(one, { label: tp("products.resume.received") })
        : rowOf(one, { label: tp("products.resume.notReceived") }),
    );
    const count = selection.items.filter(confirmed).length;
    return (
      <RegistrationResume
        header={header}
        rows={rows}
        confirmed={count}
        waiting={rows.length - count}
        triedAt={inFlight.triedAt}
        now={products.data?.at ?? new Date().toISOString()}
        refusal={refusal}
        onRetry={() => {
          void register();
        }}
        busy={busy}
        offline={!online}
      />
    );
  }
  return (
    <SelectionReview
      header={header}
      rows={selection.items.map((one) => rowOf(one, undefined, heldOf(products.data?.data.items, one)))}
      onSend={() => {
        void register();
      }}
      onChange={() => {
        router.back();
      }}
      busy={busy}
      refusal={refusal}
      offline={!online}
    />
  );
}

/** The actions F10 offers for the chosen registrations. */
function actionsFor(chosen: readonly OwnProduct[]): ChangeAction[] {
  const live = chosen.filter((one) => !one.archived);
  return [
    ...(live.some((one) => one.state === "active") ? (["pause"] as const) : []),
    ...(live.some((one) => one.state === "paused") ? (["resume"] as const) : []),
    "remove",
    ...(live.length > 0 ? (["confirm"] as const) : []),
  ];
}

/** The changes an action sends: each registration it applies to, with the version read. */
function changesFor(action: ChangeAction, chosen: readonly OwnProduct[]): Change[] {
  const target = chosen.filter((one) => {
    if (action === "remove") return true;
    if (one.archived) return false;
    if (action === "pause") return one.state === "active";
    if (action === "resume") return one.state === "paused";
    return true;
  });
  return target.map((one) => ({ action, registration_id: one.id, expected_version: one.version }));
}

/** F10's list: each title, with its card line where another chosen shares the title, and its
 * condition where the same variant is chosen in both. */
function titlesOf(chosen: readonly OwnProduct[]): { id: string; title: string }[] {
  return chosen.map((one) => {
    const same = chosen.filter((other) => other.variant.title === one.variant.title);
    const line = cardLine(one.variant);
    const title =
      same.length > 1 && line !== "" ? tp("products.withLine", { title: one.variant.title, line }) : one.variant.title;
    return {
      id: one.id,
      title: same.some((other) => other.id !== one.id && other.variant.id === one.variant.id)
        ? tp("products.withCondition", { title, condition: conditionWord(one.condition) })
        : title,
    };
  });
}

/** F10 · Mettre en pause. */
export function ProductsChange() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const command = useCommand();
  const { ids = "" } = useLocalSearchParams<{ ids?: string }>();
  const branchId = context.active?.branch.id ?? "";
  const products = useProducts(branchId);
  const [action, setAction] = useState<ChangeAction | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [stopped, setStopped] = useState<Stopped["kind"] | null>(null);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  /** The changes sent whose answer was lost: a retry sends exactly these, under the same key, even
   * if the list read since shows them done (the server then replays its first answer). */
  const [unanswered, setUnanswered] = useState<Change[] | null>(null);
  const flying = useRef(false);
  const opened = useOpenedFor(branchId);

  const gate = useGate(context, "products-waiting");
  if (gate || !context.active) return gate;
  if (opened !== branchId || !mayRegister(context.active)) return <Redirect href={HOME} />;
  const wanted = ids.split(",").filter(Boolean);
  const chosen = (products.data?.data.items ?? []).filter((one) => wanted.includes(one.id) && one.state !== "removed");
  if (products.data && chosen.length === 0) return <Redirect href={HOME} />;
  const actions = actionsFor(chosen);

  async function go() {
    if (action === null) {
      setError(tp("products.change.choose"));
      return;
    }
    const changes = unanswered ?? changesFor(action, chosen);
    if (changes.length === 0 || flying.current) return;
    flying.current = true;
    setBusy(true);
    setStopped(null);
    setRefusal(undefined);
    try {
      const answer = await changeProducts(send, branchId, command.key(JSON.stringify({ branchId, changes })), changes);
      command.settle();
      setUnanswered(null);
      applyBatch(client, branchId, answer.data);
      const changed = answer.data.results.filter((one) => one.outcome !== "rejected").length;
      const conflicts = answer.data.results.filter((one) => one.outcome === "rejected").length;
      if (conflicts > 0) void products.refetch();
      say({
        branchId,
        text: [
          ...(changed > 0 ? [counted("products.changedOne", "products.changedMany", changed)] : []),
          ...(conflicts > 0 ? [counted("products.conflictOne", "products.conflictMany", conflicts)] : []),
        ].join(" "),
      });
      router.dismissTo(HOME);
    } catch (failed) {
      command.settle(failed);
      const failure = failureOf(failed);
      if (failure.kind === "offline" || failure.kind === "unavailable") {
        setStopped(failure.kind);
        setUnanswered(changes);
      } else if (failure.kind === "rateLimited" || failure.kind === "signedOut") {
        // Nothing judged (T54): a try with no answer stays so, under its key (`useCommand` keeps it).
        if (failure.kind === "rateLimited") setRefusal(tooManyPro(failure.waitSeconds));
      } else if (failure.kind === "forbidden" || failure.kind === "missing") {
        setUnanswered(null);
        setRefusal(tp(failure.kind === "forbidden" ? "products.review.forbidden" : "products.review.gone"));
        void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      } else {
        setUnanswered(null);
        setRefusal(tp("products.review.invalid"));
      }
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }

  return (
    <ProductChanges
      header={header}
      chosen={titlesOf(chosen)}
      actions={actions}
      action={action}
      changing={unanswered?.length ?? (action === null ? chosen.length : changesFor(action, chosen).length)}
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
      onGo={() => {
        void go();
      }}
      onCancel={() => {
        router.back();
      }}
      busy={busy}
      refusal={refusal}
      stopped={
        stopped
          ? {
              kind: stopped,
              retry: () => {
                void go();
              },
            }
          : null
      }
      offline={!online}
    />
  );
}
