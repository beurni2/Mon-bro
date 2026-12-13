// M07 · Catalogue partagé as a person uses it, in the Offres tab (docs/plans/stage-1-app-pro-catalog-stock.md):
// - `CatalogFlow`: the search (`searchVariants`, at least 2 characters, sent once the typing
//   settles), each result choosable by someone who may count the active branch's stock: "Choisir
//   cette référence" opens M11 / Comptage for it (spec §9: stock is counted into a branch, never
//   assigned), or its history if the branch already counts it. Under it, Mes propositions.
// - "Je ne trouve pas mon produit" and F34 only for a role the server lets propose (`mayPropose`): a
//   cashier or finance staff searches but proposes nothing, and F34 typed by hand goes back.
// - `ProposeFlow`: F34, a missing product proposed from the active branch (T20), with its key held
//   for every retry of the same proposal (T54): while nobody knows the end of a try, the form holds
//   what it sent, and "Réessayer" sends exactly that. Its photo goes first to the signed URL for the
//   branch's merchant (T14, T15), offered only to a role the server takes one from (the owner, a
//   role that manages branches). "Garder le brouillon" keeps the form's words for this branch alone,
//   beyond the launch (T52; src/pro/proposalDrafts.ts), and M03's switch asks about it; the photo
//   isn't kept (its copy is deleted when the form closes).
// - `ProposalFlow`: F35 after the proposal, and the proposal itself with Studio's answer.
// Offline, the proposals read before show with the time of their last answer (T52), the search says
// the phone is offline, and nothing is sent: no command is queued.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import {
  MIN_SEARCH,
  proposalsQuery,
  proposeVariant,
  stockQuery,
  variantsQuery,
  type OwnProposal,
  type ProposalCreate,
} from "../api/catalog.ts";
import { useCommand } from "../api/commands.ts";
import type { Failure } from "../api/failures.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { categoriesQuery } from "../api/profile.ts";
import { FailureError, type Fetched } from "../api/query.ts";
import type { VariantBody } from "../api/shapes.ts";
import { tp } from "../copy/index.ts";
import {
  CatalogSearch,
  ProposalForm,
  ProposalSent,
  ProposalView,
  type ProposalErrors,
  type ProposalFields,
  type ProposalSummary,
  type ResultItem,
  type SearchState,
} from "../screens/Catalog.tsx";
import type { Stopped } from "../screens/Register.tsx";
import { ProWaiting } from "../screens/Pro.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { useAttachment } from "./attach.ts";
import { capitalized, packWord, proposalStatusWord, variantLine } from "./catalogWords.ts";
import { useSession } from "../session/SessionProvider.tsx";
import { useProContext, type ProContextState } from "./context.tsx";
import { discardDraft } from "./drafts.ts";
import { useProHeader } from "./header.tsx";
import { pickPhoto } from "./picked.ts";
import { keepProposal, keptProposal } from "./proposalDrafts.ts";
import { useSending } from "./sending.ts";
import { hasCapability } from "./words.ts";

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

/** The server's now, as the dates need it: the latest answer's time, else the phone's. */
const nowOf = (...times: (string | null | undefined)[]) =>
  times
    .filter((one): one is string => typeof one === "string")
    .sort()
    .at(-1) ?? new Date().toISOString();

/** A variant as F33's card shows it. */
export function resultOf(variant: VariantBody, stocked: boolean): ResultItem {
  const brand = variant.brand
    ? { label: tp("catalog.brand"), value: variant.brand }
    : variant.grade
      ? { label: tp("catalog.grade"), value: variant.grade }
      : undefined;
  return {
    id: variant.id,
    product: variant.product_name,
    line: variantLine(variant),
    brand,
    pack: capitalized(packWord(variant.pack)),
    stocked,
  };
}

/** A proposal's business and branch, as the frames name a branch ("Maison Awa · Gounghin"). */
function branchName(context: ProContextState, proposal: OwnProposal): string {
  const business =
    context.pro?.merchants.find((one) => one.id === proposal.branch.merchant_id)?.business_name ?? proposal.branch.name;
  return tp("scope", { business, branch: proposal.branch.zone.name });
}

export function summaryOf(context: ProContextState, proposal: OwnProposal): ProposalSummary {
  return {
    product: proposal.proposed.product_name,
    line: variantLine(proposal.proposed),
    branch: branchName(context, proposal),
    status: proposalStatusWord(proposal.status),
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
              router.push("/pro/offres/proposer");
            }
          : undefined
      }
      proposals={
        items
          ? items
              .filter((proposal) => context.owner || proposal.branch.id === branchId)
              .map((proposal) => ({
                id: proposal.id,
                product: [proposal.proposed.product_name, variantLine(proposal.proposed)].filter(Boolean).join(" · "),
                status: proposalStatusWord(proposal.status),
              }))
          : null
      }
      onProposal={(id) => {
        router.push({ pathname: "/pro/offres/proposition", params: { id } });
      }}
      stale={
        !online && proposals.data ? { refreshedAt: proposals.data.at, onRetry: () => void proposals.refetch() } : null
      }
    />
  );
}

const EMPTY: ProposalFields = {
  category: null,
  product: "",
  brand: "",
  container: "",
  size: "",
  unit: null,
  count: "1",
  variant: "",
};

/** A pack's amount as typed: "25", "1,5", "0.75". */
function amountOf(text: string): number | null {
  const clean = text.trim().replace(",", ".");
  if (!/^\d{1,6}(?:\.\d{1,3})?$/.test(clean)) return null;
  const value = Number(clean);
  return value > 0 ? value : null;
}

/** The form's checks, on the phone, before anything is sent; and the body it sends. */
export function checkProposal(
  fields: ProposalFields,
  branchId: string,
): { errors: ProposalErrors; body: ProposalCreate | null } {
  const errors: ProposalErrors = {};
  if (!fields.category) errors.category = tp("catalog.errors.category");
  if (fields.product.trim() === "") errors.product = tp("catalog.errors.product");
  const size = fields.size.trim() === "" ? null : amountOf(fields.size);
  if (fields.size.trim() !== "" && size === null) errors.size = tp("catalog.errors.size");
  if (size !== null && !fields.unit) errors.unit = tp("catalog.errors.unit");
  if (fields.size.trim() === "" && fields.unit) errors.size = tp("catalog.errors.size");
  const count = /^\d{1,4}$/.test(fields.count.trim()) ? Number(fields.count.trim()) : 0;
  if (count < 1) errors.count = tp("catalog.errors.count");
  if (fields.variant.trim() === "") errors.variant = tp("catalog.errors.variant");
  if (Object.keys(errors).length > 0 || !fields.category) return { errors, body: null };
  const container = fields.container.trim().replace(/\s+/g, " ");
  const brand = fields.brand.trim().replace(/\s+/g, " ");
  return {
    errors,
    body: {
      branch_id: branchId,
      proposed: {
        category_id: fields.category,
        product_name: fields.product.trim().replace(/\s+/g, " "),
        ...(brand ? { brand } : {}),
        pack: {
          count,
          ...(container ? { container } : {}),
          ...(size !== null && fields.unit ? { size: { value: size, unit: fields.unit } } : {}),
        },
        specs: [
          { key: "variante", label: tp("catalog.variantLabel"), value: fields.variant.trim().replace(/\s+/g, " ") },
        ],
      },
    },
  };
}

/** The field a refusal names (`proposed.product_name`, `proposed.pack.size.value`…). */
function fieldOf(param: string | null): keyof ProposalFields | null {
  if (!param) return null;
  if (param.includes("category_id")) return "category";
  if (param.includes("product_name")) return "product";
  if (param.includes("brand") || param.includes("grade")) return "brand";
  if (param.includes("pack.container")) return "container";
  if (param.includes("pack.size.unit")) return "unit";
  if (param.includes("pack.size")) return "size";
  if (param.includes("pack.count")) return "count";
  if (param.includes("specs")) return "variant";
  return null;
}

/** Leaves a screen opened by a link it can't serve: back to where the person was, or to `href` when
 * nothing is under it, so Back doesn't return to the same search twice. */
function BackTo({ href }: { href: "/pro/offres/catalogue" }) {
  const router = useRouter();
  useEffect(() => {
    if (router.canGoBack()) router.back();
    else router.replace(href);
  }, [router, href]);
  return null;
}

/** F34 for the active branch; another branch chosen is another form (keyed by the route). */
export function ProposeFlow() {
  const context = useProContext();
  const header = useProHeader(context);
  const active = context.active;
  if (context.pro && !context.reading && !active) return <Redirect href="/pro/boutique" />;
  // The drafts kept on the phone are read with Espace Pro's notes: the form opens with its branch's.
  if (!active || context.reading) return <ProWaiting header={header} testID="propose-waiting" />;
  // A role that can't propose (a link typed by hand) goes back to the search; the server refuses it too.
  if (!mayPropose(active)) return <BackTo href="/pro/offres/catalogue" />;
  return <ProposeForm key={active.branch.id} branchId={active.branch.id} merchantId={active.branch.merchant_id} />;
}

function ProposeForm({ branchId, merchantId }: { branchId: string; merchantId: string }) {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const command = useCommand();
  const sending = useSending();
  const photo = useAttachment();
  const { cacheTag } = useSession();
  const categories = useQuery({ queryKey: keys.categories(), queryFn: categoriesQuery(send) });
  const [fields, setFields] = useState<ProposalFields>(() => keptProposal(branchId) ?? EMPTY);
  const [errors, setErrors] = useState<ProposalErrors>({});
  const [busy, setBusy] = useState(false);
  /** A try nobody knows the end of: the form holds what it sent until "Réessayer" ends it. */
  const [stopped, setStopped] = useState<Stopped["kind"] | null>(null);
  /** A try on its way: a second tap before the screen redraws sends nothing. */
  const flying = useRef(false);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  /** The photo already accepted by the server, by its pick: a retry doesn't send it again. */
  const [sentPhoto, setSentPhoto] = useState<{ key: string; uploadId: string } | null>(null);

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/pro/offres/catalogue");
  };

  async function sendProposal() {
    if (flying.current) return;
    const { errors: found, body } = checkProposal(fields, branchId);
    setErrors(found);
    setRefusal(undefined);
    setStopped(null);
    if (!body) return;
    flying.current = true;
    setBusy(true);
    try {
      let uploadId: string | null = null;
      const file = photo.file;
      if (file) {
        uploadId =
          sentPhoto?.key === file.key ? sentPhoto.uploadId : await sending.upload(photo, "catalog_photo", merchantId);
        if (uploadId === null) return;
        setSentPhoto({ key: file.key, uploadId });
      }
      const sent: ProposalCreate = uploadId ? { ...body, photo_upload_ids: [uploadId] } : body;
      const key = command.key(JSON.stringify(sent));
      const answer = await proposeVariant(send, key, sent);
      command.settle();
      discardDraft(branchId);
      client.setQueryData<Fetched<{ items: OwnProposal[] }>>(keys.merchant(merchantId, "proposals"), (now) => ({
        data: { items: [answer.data, ...(now?.data.items ?? []).filter((one) => one.id !== answer.data.id)] },
        at: answer.at ?? now?.at ?? null,
      }));
      void client.invalidateQueries({ queryKey: keys.merchant(merchantId, "proposals"), exact: true });
      router.replace({ pathname: "/pro/offres/proposition", params: { id: answer.data.id, envoi: "1" } });
    } catch (error) {
      command.settle(error);
      const failure = failureOf(error);
      if (failure.kind === "offline" || failure.kind === "unavailable") {
        setStopped(failure.kind);
        return;
      }
      if (failure.kind === "rule" && failure.code === "MEDIA_NOT_READY") {
        photo.fail("slow");
        return;
      }
      if (failure.kind === "missing" && failure.param === "photo_upload_ids") {
        setSentPhoto(null);
        photo.fail("again");
        return;
      }
      const field = failure.kind === "invalid" || failure.kind === "missing" ? fieldOf(failure.param) : null;
      if (field === "category") {
        setErrors({ category: tp("catalog.errors.categoryClosed") });
        void client.invalidateQueries({ queryKey: keys.categories() });
      } else if (field === "size" || field === "unit" || field === "count") {
        setErrors({ [field]: tp(`catalog.errors.${field}`) });
      } else if (field) {
        // A public text the server refuses: a phone number in it (T13).
        setErrors({ [field]: tp("catalog.errors.noNumber") });
      } else if (failure.kind === "forbidden") setRefusal(tp("catalog.errors.forbidden"));
      else if (failure.kind === "missing") {
        setRefusal(tp("catalog.errors.gone"));
        void client.invalidateQueries({ queryKey: keys.pro() });
      } else setRefusal(tp("catalog.errors.invalid"));
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }

  // The server takes a product photo from the owner or a role that manages branches (a manager), at
  // any of the merchant's branches; anyone else proposes without one.
  const mayPhoto = (context.pro?.branches ?? []).some(
    (one) => one.branch.merchant_id === merchantId && hasCapability(one.capabilities, "manage_branches"),
  );

  useAnnounce(Object.keys(errors).length > 0 ? JSON.stringify(errors) : null, Object.values(errors)[0]);

  return (
    <ProposalForm
      header={header}
      categories={categories.data?.data.items.map((one) => ({ id: one.id, name: one.name })) ?? null}
      fields={fields}
      onField={(field, value) => {
        setFields((now) => ({ ...now, [field]: value }));
        setErrors((now) => Object.fromEntries(Object.entries(now).filter(([name]) => name !== field)));
      }}
      errors={errors}
      photo={
        mayPhoto
          ? {
              state: photo.file ? "chosen" : "none",
              error: photo.error,
              disabled: busy || !online,
              onGallery: () => void photo.pick(() => pickPhoto("gallery")),
              onCamera: () => void photo.pick(() => pickPhoto("camera")),
              onRemove: photo.remove,
            }
          : null
      }
      busy={busy}
      locked={stopped !== null}
      offline={!online}
      stopped={stopped ? { kind: stopped, retry: () => void sendProposal() } : null}
      refusal={refusal}
      onSend={() => void sendProposal()}
      onKeep={() => {
        void keepProposal(cacheTag, branchId, fields).catch(() => undefined);
        leave();
      }}
    />
  );
}

/** F35 after the proposal (`envoi`), else the proposal itself. */
export function ProposalFlow() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const online = useOnline();
  const { id, envoi } = useLocalSearchParams<{ id?: string; envoi?: string }>();
  const proposals = useProposals(context);
  const categories = useQuery({ queryKey: keys.categories(), queryFn: categoriesQuery(send) });
  const back = () => {
    router.dismissTo("/pro/offres/catalogue");
  };
  if (context.pro && !context.reading && !context.active) return <Redirect href="/pro/boutique" />;
  const proposal = proposals.data?.data.items.find((one) => one.id === id);
  if (!proposal) {
    if (proposals.data) return <Redirect href="/pro/offres/catalogue" />;
    return (
      <ProWaiting
        header={header}
        testID="proposal-waiting"
        stopped={stopOf(proposals, () => void proposals.refetch())}
      />
    );
  }
  const summary = summaryOf(context, proposal);
  const now = nowOf(proposals.data?.at, context.answer?.at);
  if (envoi === "1" && proposal.status === "submitted")
    return (
      <ProposalSent
        header={header}
        summary={summary}
        sentAt={proposal.created_at}
        now={now}
        onSee={() => {
          router.setParams({ envoi: "0" });
        }}
      />
    );
  const { proposed } = proposal;
  const category = categories.data?.data.items.find((one) => one.id === proposed.category_id)?.name;
  return (
    <ProposalView
      header={header}
      summary={summary}
      rows={[
        ...(category ? [{ label: tp("catalog.category"), value: category }] : []),
        ...(proposed.brand ? [{ label: tp("catalog.brand"), value: proposed.brand }] : []),
        ...(proposed.grade ? [{ label: tp("catalog.grade"), value: proposed.grade }] : []),
        { label: tp("catalog.pack"), value: capitalized(packWord(proposed.pack)) },
        ...proposed.specs.map((spec) => ({ label: spec.label, value: spec.value })),
      ]}
      sentAt={proposal.created_at}
      decidedAt={proposal.decided_at}
      now={now}
      reference={proposal.status === "accepted" || proposal.status === "matched" ? proposal.variant?.label : undefined}
      reason={proposal.status === "rejected" ? proposal.reason : undefined}
      stale={!online ? { refreshedAt: proposals.data?.at ?? null, onRetry: () => void proposals.refetch() } : null}
      onBack={back}
    />
  );
}
