// M07 · Catalogue partagé as a person uses it, from M11's stock in the Boutique tab or from M06 /
// Aucune offre in Offres, Back returning to either (docs/plans/stage-1-app-pro-catalog-stock.md):
// - `CatalogFlow`: the search (`searchVariants`, at least 2 characters, sent once the typing
//   settles), each result choosable by someone who may count the active branch's stock: "Choisir
//   cette référence" opens M11 / Comptage for it (spec §9: stock is counted into a branch, never
//   assigned), or its history if the branch already counts it. Under it, Mes propositions.
// - "Je ne trouve pas mon produit" only for a role the server lets propose (`mayPropose`): a cashier
//   or finance staff searches but proposes nothing. Since slice 3b it opens Mes produits' F12
//   (src/pro/ProposalsFlow.tsx), and each of Mes propositions opens its review there.
// Offline, the proposals read before show with the time of their last answer (T52), the search says
// the phone is offline, and nothing is sent: no command is queued.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useRouter } from "expo-router";
import { useEffect, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { MIN_SEARCH, stockQuery, variantsQuery } from "../api/catalog.ts";
import type { Failure } from "../api/failures.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { proposalsQuery } from "../api/proposals.ts";
import { FailureError, type Fetched } from "../api/query.ts";
import type { VariantBody } from "../api/shapes.ts";
import { tp } from "../copy/index.ts";
import { CatalogSearch, type ResultItem, type SearchState } from "../screens/Catalog.tsx";
import type { Stopped } from "../screens/Register.tsx";
import { ProWaiting } from "../screens/Pro.tsx";
import { capitalized, packWord, variantHead } from "./catalogWords.ts";
import { useProContext, type ProContextState } from "./context.tsx";
import { useProHeader } from "./header.tsx";
import { proposedName, statusWord } from "./proposalWords.ts";
import { hasCapability, rolesLine } from "./words.ts";

/** Mes produits' F12 and a proposal's review (slice 3b, src/pro/ProposalsFlow.tsx). */
const PROPOSE = "/pro/boutique/produits/proposer";
const PROPOSAL = "/pro/boutique/produits/proposition";

/** How long the typing rests before the search is sent. */
const SETTLE_MS = 350;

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

/** The value once it has stopped changing for `ms`. */
function useSettled(value: string, ms: number): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(value);
    }, ms);
    return () => {
      clearTimeout(timer);
    };
  }, [value, ms]);
  return settled;
}

/** A variant as F23's card shows it. */
export function resultOf(variant: VariantBody, stocked: boolean): ResultItem {
  const brand = variant.brand
    ? { label: tp("catalog.brand"), value: variant.brand }
    : variant.grade
      ? { label: tp("catalog.grade"), value: variant.grade }
      : undefined;
  return {
    id: variant.id,
    ...variantHead(variant),
    brand,
    pack: capitalized(packWord(variant.pack)),
    stocked,
  };
}

/** The tasks that name a catalog variant (spec §6, §9, §18): whoever holds one at the active branch
 * may propose a missing product from there, as the server's `catalog.propose` decides (the api lane's
 * `CATALOG_TASKS`, services/api/src/authz/decide.ts; tests/catalog.test.tsx checks the two lists
 * agree). A cashier or finance staff holds none: no "Je ne trouve pas mon produit" for them. */
export const CATALOG_TASKS = ["answer_requests", "confirm_prices", "publish_offers", "adjust_stock"] as const;
const mayPropose = (access: { capabilities: readonly string[] } | null) =>
  access !== null && CATALOG_TASKS.some((task) => hasCapability(access.capabilities, task));

/** The proposals of the active branch's merchant, as read (and kept for offline). */
function useProposals(context: ProContextState) {
  const send = useApi();
  const merchantId = context.active?.branch.merchant_id ?? "";
  return useQuery({
    queryKey: keys.merchant(merchantId, "proposals"),
    queryFn: proposalsQuery(send, merchantId),
    enabled: merchantId !== "",
  });
}

export function CatalogFlow() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const [words, setWords] = useState("");
  const typed = words.trim().replace(/\s+/g, " ");
  const settled = useSettled(typed, SETTLE_MS);
  const active = context.active;
  const canCount = active ? hasCapability(active.capabilities, "adjust_stock") : false;
  const search = useQuery({
    queryKey: keys.catalog(settled),
    queryFn: variantsQuery(send, settled),
    enabled: settled.length >= MIN_SEARCH,
    staleTime: 60_000,
  });
  const branchId = active?.branch.id ?? "";
  const stock = useQuery({
    queryKey: keys.branch(branchId, "stock"),
    queryFn: stockQuery(send, branchId),
    enabled: canCount && branchId !== "",
  });
  const proposals = useProposals(context);

  if (context.pro && !context.reading && !active) return <Redirect href="/pro/boutique" />;
  if (!active)
    return (
      <ProWaiting
        header={header}
        testID="catalog-waiting"
        stopped={context.failed ? { kind: stopKind(context.failed), retry: context.retry } : null}
      />
    );

  const stocked = new Set(stock.data?.data.items.map((line) => line.variant.id));
  /** The condition a stocked variant opens in: its line held, new first (the server's order). */
  const heldIn = (id: string) => stock.data?.data.items.find((line) => line.variant.id === id)?.condition ?? "new";
  const searchStopped = typed === settled ? stopOf(search, () => void search.refetch()) : null;
  const state: SearchState =
    typed.length < MIN_SEARCH
      ? { kind: "short" }
      : searchStopped && !search.data
        ? { kind: "stopped", stopped: { ...searchStopped, nothingKept: true } }
        : typed !== settled || search.isPending
          ? { kind: "loading" }
          : search.data
            ? search.data.data.items.length === 0
              ? { kind: "none" }
              : {
                  kind: "results",
                  items: search.data.data.items.map((variant) => resultOf(variant, stocked.has(variant.id))),
                }
            : { kind: "loading" };

  const items = proposals.data?.data.items ?? null;
  return (
    <CatalogSearch
      header={header}
      role={rolesLine(active.roles)}
      words={words}
      onWords={setWords}
      state={state}
      onChoose={
        canCount
          ? (id) => {
              const variant = search.data?.data.items.find((one) => one.id === id);
              if (!variant) return;
              // The count of an article not yet stocked reads its label here; nothing private.
              client.setQueryData<Fetched<VariantBody>>(keys.variant(id), {
                data: variant,
                at: search.data?.at ?? null,
              });
              // Held: its line (the other condition is counted from there). Not held: the count, which
              // asks the condition when the catalog allows two.
              router.push(
                stocked.has(id)
                  ? { pathname: "/pro/boutique/article", params: { variant: id, condition: heldIn(id) } }
                  : { pathname: "/pro/boutique/comptage", params: { variant: id } },
              );
            }
          : undefined
      }
      onNotFound={
        mayPropose(active)
          ? () => {
              router.navigate({ pathname: PROPOSE, params: { nom: typed } });
            }
          : undefined
      }
      proposals={
        items
          ? items
              .filter((proposal) => context.owner || proposal.branch.id === branchId)
              .map((proposal) => ({
                id: proposal.id,
                product: proposedName(proposal.current ?? proposal.proposed),
                status: statusWord(proposal),
              }))
          : null
      }
      onProposal={(id) => {
        router.navigate({ pathname: PROPOSAL, params: { id } });
      }}
      stale={
        !online && proposals.data ? { refreshedAt: proposals.data.at, onRetry: () => void proposals.refetch() } : null
      }
    />
  );
}
