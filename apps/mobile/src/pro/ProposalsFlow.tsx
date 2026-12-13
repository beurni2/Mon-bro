// M07 · a missing product proposed from Mes produits, and its review, as a person uses them (cat
// §6.1, §6.2; FQ54; T20, T52, T54, T64, T65, T71; docs/plans/stage-2-app-mes-produits.md, slice 3b):
// - `ProposeFlow` (F12): for a role holding a catalog task at the active branch (FQ41, the server's
//   `catalog.propose`), opened from F11 with its words and subcategory, from a proposal refused or
//   withdrawn ("Proposer à nouveau", a new proposal), or with the branch's kept draft. The category's
//   attributes as its latest published schema lists them, "Références proches du catalogue" (the
//   first three variants found for the name in that category, each opening F06), the consent sent
//   only when ticked, one key for every retry of one proposal (T54): while nobody knows the end of a
//   try, the form holds what it sent, and "Réessayer" sends exactly that. Its photo goes first to the
//   signed URL for the branch's merchant (T14, T15), offered only to a role the server takes one
//   from. "Garder le brouillon" keeps the form for this branch alone (src/pro/proposalDrafts.ts).
// - `ProposalFlow` (F13 to F15): the proposal read again, else its copy from Mes produits' or the
//   merchant's list (offline, with the time of its last answer, T52); the answer to Studio's request
//   and the withdrawal, each under its own key with the version read (T54), offered only to someone
//   holding a catalog task at the branch the proposal came from (T20), so a command never moves a
//   proposal for a branch the person isn't working at. A proposal approved and registered shows the
//   registration as Mes produits holds it, so one found paused reads paused.
// Nothing is queued offline (T52).
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { entriesQuery, productsQuery, type OwnCard } from "../api/products.ts";
import { categoriesQuery } from "../api/profile.ts";
import {
  answerProposal,
  isPending,
  proposalQuery,
  proposeProduct,
  withdrawProposal,
  type OwnProposal,
  type ProposalAnswer,
  type ProposalCreate,
  type StatedInput,
} from "../api/proposals.ts";
import type { Fetched } from "../api/query.ts";
import { categorySchemaQuery } from "../api/requests.ts";
import { tp } from "../copy/index.ts";
import type { SchemaAttribute } from "../requests/terms.ts";
import { ProWaiting } from "../screens/Pro.tsx";
import {
  ProposalAsked,
  ProposalForm,
  ProposalSent,
  ProposalView,
  ProposalWithdraw,
  whenOf,
  type NearView,
  type ProposalErrors,
  type ProposalFields,
  type ProposalViewProps,
} from "../screens/Proposals.tsx";
import type { Stopped } from "../screens/Register.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { useAttachment, type Attachment } from "./attach.ts";
import { useProContext } from "./context.tsx";
import { discardDraft } from "./drafts.ts";
import { useProHeader } from "./header.tsx";
import { pickPhoto } from "./picked.ts";
import {
  cardOf,
  failureOf,
  HOME,
  mayRegister,
  placeOf,
  PROPOSAL,
  PROPOSE,
  stopOf,
  useGate,
  useOpenedFor,
  useSettled,
} from "./ProductsFlow.tsx";
import { conditionWord, stateWord } from "./productWords.ts";
import { keepProposal, keptProposal } from "./proposalDrafts.ts";
import { describedOf, exchangesOf, proposalCard, proposalPlace, proposedLine, proposedName } from "./proposalWords.ts";
import { useSending } from "./sending.ts";
import { hasCapability, rolesLine } from "./words.ts";

/** How long the typing rests before the close references are searched. */
const SETTLE_MS = 350;
/** F12 draws two close references; three leave room for a near miss. */
const MOST_NEAR = 3;
/** A proposal's most reference photos (the contract's). */
const MOST_PHOTOS = 4;

type ProposalList = Fetched<{ items: OwnProposal[] }>;

/** The keys a proposal is kept under: itself (memory only), and the merchant's and its branch's lists. */
const listKeys = (proposal: OwnProposal) => [
  keys.merchant(proposal.branch.merchant_id, "proposals"),
  keys.branch(proposal.branch.id, "proposals"),
];
const oneKey = (merchantId: string, proposalId: string) => keys.merchant(merchantId, "proposal", proposalId);

/** Folds a command's answer into every copy at once, then reads the lists again. A list never read
 * isn't made up from one answer; a copy is replaced only by the same version or a newer one, so a
 * receipt replayed for a retry never undoes a later change. */
function foldProposal(client: QueryClient, proposal: OwnProposal, at: string | null) {
  const newer = (held?: OwnProposal) => !held || (proposal.version ?? 0) >= (held.version ?? 0);
  const key = oneKey(proposal.branch.merchant_id, proposal.id);
  if (newer(client.getQueryData<Fetched<OwnProposal>>(key)?.data))
    client.setQueryData<Fetched<OwnProposal>>(key, { data: proposal, at });
  for (const list of listKeys(proposal)) {
    const old = client.getQueryData<ProposalList>(list);
    if (old) {
      const held = old.data.items.find((one) => one.id === proposal.id);
      const items = held
        ? old.data.items.map((one) => (one.id === proposal.id && newer(one) ? proposal : one))
        : [proposal, ...old.data.items];
      client.setQueryData<ProposalList>(list, { data: { items }, at: old.at });
    }
    void client.invalidateQueries({ queryKey: list, exact: true });
  }
}

/** A proposal as last read: alone, else in one of the lists, for its screen before (or without)
 * its own read, and for "Proposer à nouveau". */
function keptCopy(client: QueryClient, merchantId: string, proposalId: string): Fetched<OwnProposal> | null {
  const alone = client.getQueryData<Fetched<OwnProposal>>(oneKey(merchantId, proposalId));
  if (alone) return alone;
  const lists = client.getQueriesData<ProposalList>({ queryKey: keys.merchant(merchantId, "proposals"), exact: true });
  const branches = client.getQueriesData<ProposalList>({ queryKey: ["branch"] });
  for (const [key, list] of [...lists, ...branches]) {
    if (key[2] !== "proposals" || key.length !== 3 || !list) continue;
    const found = list.data.items.find((one) => one.id === proposalId);
    if (found) return { data: found, at: list.at };
  }
  return null;
}

const EMPTY: ProposalFields = {
  category: null,
  product: "",
  brand: "",
  model: "",
  container: "",
  size: "",
  unit: null,
  count: "1",
  condition: "new",
  consent: false,
  attributes: {},
};

/** A proposal's description as F12's fields, for "Proposer à nouveau": a new proposal, its consent
 * asked again. */
function fieldsFrom(proposal: OwnProposal): ProposalFields {
  const described = describedOf(proposal);
  const size = described.pack.size;
  return {
    ...EMPTY,
    category: described.category_id,
    product: described.product_name,
    brand: described.brand ?? "",
    model: described.model ?? "",
    container: described.pack.container ?? "",
    size: size ? String(size.value).replace(".", ",") : "",
    unit: size?.unit ?? null,
    count: String(described.pack.count),
    condition: proposal.condition ?? "new",
    attributes: Object.fromEntries((described.attributes ?? []).map((one) => [one.key, String(one.value)])),
  };
}

/** A number as typed: "25", "1,5", "0.75". */
function amountOf(text: string): number | null {
  const clean = text.trim().replace(",", ".");
  if (!/^\d{1,6}(?:\.\d{1,3})?$/.test(clean)) return null;
  const value = Number(clean);
  return value > 0 ? value : null;
}

/** The attributes typed that the schema still lists, with a value it takes (a draft's old ones drop). */
function validAttributes(
  attributes: Record<string, string>,
  schema: readonly SchemaAttribute[],
): Record<string, string> {
  const kept: Record<string, string> = {};
  for (const attribute of schema) {
    const value = attributes[attribute.key];
    if (value === undefined) continue;
    if (attribute.type === "choice" && !attribute.choices.some((one) => one.value === value)) continue;
    if (attribute.type === "boolean" && value !== "true" && value !== "false") continue;
    kept[attribute.key] = value;
  }
  return kept;
}

const clean = (text: string) => text.trim().replace(/\s+/g, " ");

/** F12's checks, on the phone, before anything is sent; and the body it sends. `schema` is the
 * category's attributes, or null while they're read: nothing is sent before they're known. */
export function checkProposal(
  fields: ProposalFields,
  schema: readonly SchemaAttribute[] | null,
  branchId: string,
): { errors: ProposalErrors; body: ProposalCreate | null } {
  const errors: Record<string, string> = {};
  if (clean(fields.product) === "") errors.product = tp("proposals.errors.name");
  if (!fields.category) errors.category = tp("proposals.errors.category");
  else if (schema === null) errors.attributes = tp("proposals.attributesFailed");
  const size = fields.size.trim() === "" ? null : amountOf(fields.size);
  if (fields.size.trim() !== "" && size === null) errors.size = tp("catalog.errors.size");
  if (size !== null && !fields.unit) errors.unit = tp("catalog.errors.unit");
  if (fields.size.trim() === "" && fields.unit) errors.size = tp("catalog.errors.size");
  const count = /^\d{1,4}$/.test(fields.count.trim()) ? Number(fields.count.trim()) : 0;
  if (count < 1) errors.count = tp("catalog.errors.count");
  const stated: StatedInput[] = [];
  const kept = validAttributes(fields.attributes, schema ?? []);
  for (const attribute of schema ?? []) {
    const value = kept[attribute.key];
    if (value === undefined) continue;
    if (attribute.type === "number") {
      const number = amountOf(value);
      if (number === null) errors[`attribute.${attribute.key}`] = tp("proposals.errors.number");
      else stated.push({ type: "number", key: attribute.key, value: number });
    } else if (attribute.type === "boolean")
      stated.push({ type: "boolean", key: attribute.key, value: value === "true" });
    else stated.push({ type: "choice", key: attribute.key, value });
  }
  if (Object.keys(errors).length > 0 || !fields.category) return { errors, body: null };
  const container = clean(fields.container);
  const brand = clean(fields.brand);
  const model = clean(fields.model);
  return {
    errors,
    body: {
      branch_id: branchId,
      proposed: {
        category_id: fields.category,
        product_name: clean(fields.product),
        ...(brand ? { brand } : {}),
        ...(model ? { model } : {}),
        pack: {
          count,
          ...(container ? { container } : {}),
          ...(size !== null && fields.unit ? { size: { value: size, unit: fields.unit } } : {}),
        },
        specs: [],
        ...(stated.length > 0 ? { attributes: stated } : {}),
      },
      condition: fields.condition,
      ...(fields.consent ? { register_if_approved: true as const } : {}),
    },
  };
}

/** The field a refusal names (`proposed.product_name`, `proposed.pack.size.value`…). */
function fieldOf(param: string | null): string | null {
  if (!param) return null;
  if (param.includes("category_id")) return "category";
  if (param.includes("attributes")) return "attributes";
  if (param.includes("product_name")) return "product";
  if (param.includes("brand") || param.includes("grade")) return "brand";
  if (param.includes("model") || param.includes("gtin")) return "model";
  if (param.includes("pack.container")) return "container";
  if (param.includes("pack.size.unit")) return "unit";
  if (param.includes("pack.size")) return "size";
  if (param.includes("pack.count")) return "count";
  if (param === "proposed" || param.includes("specs")) return "proposed";
  return null;
}

/** The categories as F12 names them: a subcategory after its parent ("Vêtements · Polos"). */
function categoryNames(items: readonly { id: string; name: string; parent_id?: string | undefined }[]) {
  const names = new Map(items.map((one) => [one.id, one.name]));
  return items.map((one) => {
    const parent = one.parent_id ? names.get(one.parent_id) : undefined;
    return { id: one.id, name: parent ? tp("proposals.categoryOf", { parent, name: one.name }) : one.name };
  });
}

/** What a typed attribute shows, as a card would ("L", "43 pouces", "Oui"). */
function shownOf(attribute: SchemaAttribute, value: string): string {
  if (attribute.type === "choice") return attribute.choices.find((one) => one.value === value)?.label ?? value;
  if (attribute.type === "boolean") return tp(value === "true" ? "proposals.yes" : "proposals.no");
  return attribute.unit ? `${value}\u00A0${attribute.unit}` : value;
}

const folded = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** How a close reference differs from what's typed: the first attribute both name with another
 * value ("taille S"), as F12 says it. */
function differsOf(
  card: OwnCard,
  schema: readonly SchemaAttribute[],
  typed: Record<string, string>,
): string | undefined {
  for (const attribute of schema) {
    const value = typed[attribute.key];
    if (value === undefined) continue;
    const theirs = card.attributes.find((one) => folded(one.label) === folded(attribute.label));
    if (theirs && folded(theirs.display) !== folded(shownOf(attribute, value)))
      return tp("proposals.differs", { what: `${attribute.label.toLocaleLowerCase("fr")} ${theirs.display}` });
  }
  return undefined;
}

/** F12 for the active branch; another branch chosen meanwhile closes it (T20). */
export function ProposeFlow() {
  const context = useProContext();
  const header = useProHeader(context);
  const client = useQueryClient();
  const { nom, categorie, depuis } = useLocalSearchParams<{ nom?: string; categorie?: string; depuis?: string }>();
  const branchId = context.active?.branch.id ?? "";
  const opened = useOpenedFor(branchId);
  const gate = useGate(context, "propose-waiting");
  if (gate || !context.active) return gate;
  // The drafts kept on the phone are read with Espace Pro's notes: the form opens with its branch's.
  if (context.reading) return <ProWaiting header={header} testID="propose-waiting" />;
  // A role that can't propose (a link typed by hand) goes back to Mes produits; the server refuses it too.
  if (opened !== branchId || !mayRegister(context.active)) return <Redirect href={HOME} />;
  const merchantId = context.active.branch.merchant_id;
  const again = depuis ? keptCopy(client, merchantId, depuis)?.data : undefined;
  const initial: ProposalFields = again
    ? fieldsFrom(again)
    : (keptProposal(branchId) ?? {
        ...EMPTY,
        product: typeof nom === "string" ? nom.slice(0, 80) : "",
        category: typeof categorie === "string" && categorie !== "" ? categorie : null,
      });
  return <ProposeForm key={branchId} branchId={branchId} merchantId={merchantId} initial={initial} />;
}

function ProposeForm({
  branchId,
  merchantId,
  initial,
}: {
  branchId: string;
  merchantId: string;
  initial: ProposalFields;
}) {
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
  const [fields, setFields] = useState<ProposalFields>(initial);
  const [errors, setErrors] = useState<ProposalErrors>({});
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** A try nobody knows the end of: the form holds what it sent until "Réessayer" ends it. */
  const [stopped, setStopped] = useState<Stopped["kind"] | null>(null);
  /** A try on its way: a second tap before the screen redraws sends nothing. */
  const flying = useRef(false);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  /** The photo already accepted by the server, by its pick: a retry doesn't send it again. */
  const [sentPhoto, setSentPhoto] = useState<{ key: string; uploadId: string } | null>(null);
  const categories = useQuery({ queryKey: keys.categories(), queryFn: categoriesQuery(send) });
  const category = fields.category ?? "";
  const schema = useQuery({
    queryKey: keys.categorySchema(category),
    queryFn: categorySchemaQuery(send, category),
    enabled: category !== "",
  });
  const attributes = category === "" ? [] : (schema.data?.data ?? null);
  const settledName = useSettled(clean(fields.product), SETTLE_MS);
  const nearFilters = { q: settledName, category_id: category };
  const near = useQuery({
    queryKey: keys.entries(JSON.stringify(nearFilters), ""),
    queryFn: entriesQuery(send, nearFilters, null),
    enabled: settledName.length >= 2 && category !== "",
  });
  const active = context.active;

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace(HOME);
  };

  async function sendProposal() {
    if (flying.current) return;
    const { errors: found, body } = checkProposal(fields, attributes, branchId);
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
      const answer = await proposeProduct(send, command.key(JSON.stringify(sent)), sent);
      command.settle();
      discardDraft(branchId);
      foldProposal(client, answer.data, answer.at);
      router.replace({ pathname: PROPOSAL, params: { id: answer.data.id, envoi: "1" } });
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
      if ((failure.kind === "missing" || failure.kind === "invalid") && failure.param === "photo_upload_ids") {
        setSentPhoto(null);
        photo.fail("again");
        return;
      }
      const field = failure.kind === "invalid" || failure.kind === "missing" ? fieldOf(failure.param) : null;
      if (field === "category") {
        setErrors({ category: tp("catalog.errors.categoryClosed") });
        void client.invalidateQueries({ queryKey: keys.categories() });
      } else if (field === "attributes") {
        setErrors({ attributes: tp("proposals.errors.attributes") });
        void client.invalidateQueries({ queryKey: keys.categorySchema(category) });
      } else if (field === "size" || field === "unit" || field === "count") {
        setErrors({ [field]: tp(`catalog.errors.${field}`) });
      } else if (field === "proposed") setRefusal(tp("proposals.errors.proposed"));
      else if (field) {
        // A text the server refuses: a phone number in it (T13).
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

  // The server takes a reference photo from the owner or a role that manages branches (a manager),
  // at any of the merchant's branches; anyone else proposes without one.
  const mayPhoto = (context.pro?.branches ?? []).some(
    (one) => one.branch.merchant_id === merchantId && hasCapability(one.capabilities, "manage_branches"),
  );
  const firstError = Object.values(errors)[0];
  useAnnounce(firstError ? JSON.stringify(errors) : null, firstError);
  if (!active) return null;

  const typed = attributes ? validAttributes(fields.attributes, attributes) : {};
  const nearViews: NearView[] = (near.data?.data.items ?? []).slice(0, MOST_NEAR).map((card) => ({
    ...cardOf(card),
    differs: attributes ? differsOf(card, attributes, typed) : undefined,
  }));
  const set = <K extends keyof ProposalFields>(field: K, value: ProposalFields[K]) => {
    setFields((now) => ({ ...now, [field]: value, ...(field === "category" ? { attributes: {} } : {}) }));
    setErrors((now) =>
      Object.fromEntries(
        Object.entries(now).filter(
          ([name]) => name !== field && !(field === "category" && name.startsWith("attribute")),
        ),
      ),
    );
  };
  return (
    <ProposalForm
      header={header}
      role={rolesLine(active.roles)}
      place={placeOf(context, active)}
      categories={categories.data ? categoryNames(categories.data.data.items) : null}
      attributes={attributes}
      attributesFailed={
        category !== "" && !schema.data && stopOf(schema, () => undefined) ? () => void schema.refetch() : null
      }
      fields={{ ...fields, attributes: attributes ? typed : fields.attributes }}
      onField={set}
      onAttribute={(key, value) => {
        setFields((now) => {
          const rest = Object.fromEntries(Object.entries(now.attributes).filter(([name]) => name !== key));
          return { ...now, attributes: value === null ? rest : { ...rest, [key]: value } };
        });
        setErrors((now) =>
          Object.fromEntries(
            Object.entries(now).filter(([name]) => name !== `attribute.${key}` && name !== "attributes"),
          ),
        );
      }}
      errors={errors}
      open={open}
      onOpen={setOpen}
      near={nearViews}
      onNear={(id) => {
        // An existing reference chosen instead: F06, then F07 to register it (the form stays under it).
        router.push({ pathname: "/pro/boutique/produits/variante", params: { id, depuis: "proposition" } });
      }}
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

/** The photo card's props for a command's photo, as F12's. */
function photoProps(photo: Attachment, disabled: boolean) {
  return {
    state: photo.file ? ("chosen" as const) : ("none" as const),
    error: photo.error,
    disabled,
    onGallery: () => void photo.pick(() => pickPhoto("gallery")),
    onCamera: () => void photo.pick(() => pickPhoto("camera")),
    onRemove: photo.remove,
  };
}

/** The server's now, as the dates need it: the latest answer's time, else the phone's. */
const nowOf = (...times: (string | null | undefined)[]) =>
  times
    .filter((one): one is string => typeof one === "string")
    .sort()
    .at(-1) ?? new Date().toISOString();

/** F13 after the proposal (`envoi`), F14 while Studio waits for an answer, else F15 or the proposal
 * in its state. */
export function ProposalFlow() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const answerCommand = useCommand();
  const withdrawCommand = useCommand();
  const sending = useSending();
  const photo = useAttachment();
  const { id = "", envoi } = useLocalSearchParams<{ id?: string; envoi?: string }>();
  const merchantId = context.active?.branch.merchant_id ?? "";
  const one = useQuery({
    queryKey: oneKey(merchantId, id),
    queryFn: proposalQuery(send, id),
    enabled: merchantId !== "" && id !== "",
  });
  const read = one.data ?? (merchantId ? keptCopy(client, merchantId, id) : null);
  const proposal = read?.data;
  const registered = proposal?.registration?.outcome === "registered" ? proposal.registration : null;
  const products = useQuery({
    queryKey: keys.branch(proposal?.branch.id ?? "", "products"),
    queryFn: productsQuery(send, proposal?.branch.id ?? ""),
    enabled: registered !== null,
  });
  const categories = useQuery({ queryKey: keys.categories(), queryFn: categoriesQuery(send) });
  const [confirming, setConfirming] = useState(false);
  const [answer, setAnswer] = useState("");
  const [answerError, setAnswerError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [stopped, setStopped] = useState<{ kind: Stopped["kind"]; of: "answer" | "withdraw" } | null>(null);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  const [said, setSaid] = useState<string | null>(null);
  const [sentPhoto, setSentPhoto] = useState<{ key: string; uploadId: string } | null>(null);
  const flying = useRef(false);

  const gate = useGate(context, "proposal-waiting");
  if (gate || !context.active) return gate;
  const active = context.active;
  if (!proposal) {
    const kind = one.error ? failureOf(one.error).kind : null;
    if (kind === "missing" || kind === "forbidden") return <Redirect href={HOME} />;
    return <ProWaiting header={header} testID="proposal-waiting" stopped={stopOf(one, () => void one.refetch())} />;
  }

  const place = proposalPlace(context, proposal);
  const role = rolesLine(active.roles);
  const now = nowOf(read.at, context.answer?.at);
  const sentAt = whenOf(proposal.created_at, now);
  const decidedAt = proposal.decided_at ? whenOf(proposal.decided_at, now) : undefined;
  const consent = proposal.consented_at !== undefined;
  const here = proposal.branch.id === active.branch.id && mayRegister(active);
  const pending = isPending(proposal);
  const elsewhere = pending && !here ? tp("proposals.view.elsewhere", { place }) : undefined;
  const category = categories.data?.data.items.find((each) => each.id === describedOf(proposal).category_id);
  const categoryName = category
    ? categoryNames(categories.data?.data.items ?? []).find((c) => c.id === category.id)?.name
    : undefined;
  const stale =
    !online || (one.isError && !one.data) ? { refreshedAt: read.at, onRetry: () => void one.refetch() } : null;
  const mayPhoto = (context.pro?.branches ?? []).some(
    (each) =>
      each.branch.merchant_id === proposal.branch.merchant_id && hasCapability(each.capabilities, "manage_branches"),
  );
  const toProducts = () => {
    router.dismissTo(HOME);
  };

  /** A command refused because the proposal changed: said, and the proposal read again. */
  function changed() {
    setSaid(tp("proposals.errors.changed"));
    setConfirming(false);
    void one.refetch();
    for (const list of listKeys(proposal as OwnProposal))
      void client.invalidateQueries({ queryKey: list, exact: true });
  }

  function refused(failure: ReturnType<typeof failureOf>) {
    if (failure.kind === "versionConflict" || failure.kind === "stateConflict") changed();
    else if (failure.kind === "forbidden") setRefusal(tp("catalog.errors.forbidden"));
    else if (failure.kind === "missing") {
      setRefusal(tp("catalog.errors.gone"));
      void client.invalidateQueries({ queryKey: keys.pro() });
      void one.refetch();
    } else setRefusal(tp("catalog.errors.invalid"));
  }

  async function sendAnswer() {
    const held = proposal;
    if (flying.current || !held) return;
    const message = answer.trim();
    setRefusal(undefined);
    setStopped(null);
    setSaid(null);
    if (message === "") {
      setAnswerError(tp("proposals.errors.message"));
      return;
    }
    if (held.version === undefined) {
      setRefusal(tp("catalog.errors.invalid"));
      return;
    }
    flying.current = true;
    setBusy(true);
    try {
      let uploadId: string | null = null;
      const file = photo.file;
      if (file) {
        uploadId =
          sentPhoto?.key === file.key
            ? sentPhoto.uploadId
            : await sending.upload(photo, "catalog_photo", held.branch.merchant_id);
        if (uploadId === null) return;
        setSentPhoto({ key: file.key, uploadId });
      }
      const body: ProposalAnswer = {
        branch_id: held.branch.id,
        message,
        ...(uploadId ? { photo_upload_ids: [uploadId] } : {}),
      };
      const key = answerCommand.key(JSON.stringify({ id: held.id, version: held.version, body }));
      const done = await answerProposal(send, key, held.id, held.version, body);
      answerCommand.settle();
      foldProposal(client, done.data, done.at);
      setAnswer("");
      setSentPhoto(null);
      photo.remove();
    } catch (error) {
      answerCommand.settle(error);
      const failure = failureOf(error);
      if (failure.kind === "offline" || failure.kind === "unavailable")
        setStopped({ kind: failure.kind, of: "answer" });
      else if (failure.kind === "rule" && failure.code === "MEDIA_NOT_READY") photo.fail("slow");
      else if (failure.kind === "invalid" && failure.param === "photo_upload_ids") {
        setSentPhoto(null);
        photo.remove();
        setRefusal(tp("proposals.errors.photoFull"));
      } else if (failure.kind === "missing" && failure.param === "photo_upload_ids") {
        setSentPhoto(null);
        photo.fail("again");
      } else refused(failure);
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }

  async function withdraw() {
    const held = proposal;
    if (flying.current || !held) return;
    setRefusal(undefined);
    setStopped(null);
    setSaid(null);
    if (held.version === undefined) {
      setRefusal(tp("catalog.errors.invalid"));
      return;
    }
    flying.current = true;
    setBusy(true);
    try {
      const key = withdrawCommand.key(JSON.stringify({ id: held.id, version: held.version }));
      const done = await withdrawProposal(send, key, held.id, held.version, held.branch.id);
      withdrawCommand.settle();
      foldProposal(client, done.data, done.at);
      setConfirming(false);
    } catch (error) {
      withdrawCommand.settle(error);
      const failure = failureOf(error);
      if (failure.kind === "offline" || failure.kind === "unavailable")
        setStopped({ kind: failure.kind, of: "withdraw" });
      else refused(failure);
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }

  const name = proposedName(describedOf(proposal));
  if (confirming && pending && here)
    return (
      <ProposalWithdraw
        header={header}
        role={role}
        place={place}
        product={name}
        busy={busy}
        offline={!online}
        stopped={stopped?.of === "withdraw" ? { kind: stopped.kind, retry: () => void withdraw() } : null}
        refusal={refusal}
        onConfirm={() => void withdraw()}
        onKeep={() => {
          setConfirming(false);
          setStopped(null);
          setRefusal(undefined);
        }}
      />
    );
  const onWithdraw =
    pending && here
      ? () => {
          setConfirming(true);
          setRefusal(undefined);
          setStopped(null);
        }
      : undefined;
  const exchanges = exchangesOf(proposal, now);

  if (proposal.status === "needs_information") {
    const lastAsked = proposal.exchanges.map((each) => each.kind).lastIndexOf("request");
    const request = proposal.exchanges[lastAsked];
    return (
      <ProposalAsked
        header={header}
        role={role}
        place={place}
        product={name}
        request={request ? { message: request.message, at: whenOf(request.at, now) } : { message: "", at: sentAt }}
        earlier={exchanges.slice(0, Math.max(0, lastAsked))}
        answer={answer}
        onAnswer={(text) => {
          setAnswer(text);
          setAnswerError(undefined);
        }}
        answerError={answerError}
        photo={mayPhoto && proposal.photos.length < MOST_PHOTOS ? photoProps(photo, busy || !online) : null}
        consent={consent}
        busy={busy}
        locked={stopped?.of === "answer"}
        offline={!online}
        stopped={stopped?.of === "answer" ? { kind: stopped.kind, retry: () => void sendAnswer() } : null}
        refusal={refusal}
        said={said}
        stale={stale}
        onSend={here ? () => void sendAnswer() : undefined}
        onWithdraw={onWithdraw}
        elsewhere={elsewhere}
      />
    );
  }

  if (envoi === "1" && proposal.status === "submitted")
    return (
      <ProposalSent
        header={header}
        role={role}
        place={place}
        product={proposalCard(proposal, tp("proposals.rows.notRegistered"), categoryName)}
        sentAt={sentAt}
        consent={consent}
        onSee={() => {
          router.setParams({ envoi: "0" });
        }}
      />
    );

  const common = { header, role, place, sentAt, decidedAt, exchanges, said, elsewhere, stale, offline: !online };
  const again =
    here && (proposal.status === "rejected" || proposal.status === "withdrawn")
      ? {
          label: tp("proposals.rejected.again"),
          onPress: () => {
            router.push({ pathname: PROPOSE, params: { depuis: proposal.id } });
          },
          testID: "proposal-again",
        }
      : undefined;
  let view: ProposalViewProps;
  if (proposal.status === "submitted")
    view = {
      ...common,
      testID: "proposal-view",
      title: tp("proposals.view.title"),
      status: { icon: "clock", title: tp("proposals.sent.status"), lines: [tp("proposals.sent.body")] },
      product: proposalCard(proposal, tp("proposals.rows.notRegistered"), categoryName),
      foot: tp(consent ? "proposals.consentGiven" : "proposals.consentNone"),
      onWithdraw,
    };
  else if (proposal.status === "rejected")
    view = {
      ...common,
      testID: "proposal-rejected",
      title: tp("proposals.rejected.title"),
      status: { icon: "info", title: tp("proposals.rejected.status"), lines: [tp("proposals.rejected.none")] },
      reason: proposal.reason,
      product: proposalCard(proposal, tp("proposals.rows.notRegistered"), categoryName),
      action: again,
    };
  else if (proposal.status === "withdrawn")
    view = {
      ...common,
      testID: "proposal-withdrawn",
      title: tp("proposals.withdrawn.title"),
      status: { icon: "info", title: tp("proposals.withdrawn.status"), lines: [tp("proposals.withdrawn.body")] },
      product: proposalCard(proposal, tp("proposals.rows.notRegistered"), categoryName),
      action: again,
    };
  else {
    // Approved (a new variant) or matched (an existing one): registered once, or not, with why.
    const title = tp(proposal.status === "matched" ? "proposals.approved.matchedTitle" : "proposals.approved.title");
    const variant = proposal.variant;
    const registration = registered
      ? products.data?.data.items.find((each) => each.id === registered.branch_product_id)
      : undefined;
    if (registered) {
      const card = registration ? cardOf(registration.variant) : null;
      view = {
        ...common,
        testID: "proposal-registered",
        title,
        status: {
          icon: "check",
          title: tp("proposals.approved.registered"),
          lines: [tp("proposals.approved.registeredBody")],
        },
        product: {
          title: card?.title ?? variant?.label ?? describedOf(proposal).product_name,
          line: card?.line ?? "",
          rows: [
            {
              label: tp("proposals.rows.sold"),
              value: conditionWord(registration?.condition ?? proposal.condition ?? "new"),
              testID: "proposal-condition",
            },
            ...(registration
              ? [
                  { label: tp("proposals.rows.state"), value: stateWord(registration.state), testID: "proposal-state" },
                  {
                    label: tp("proposals.rows.availability"),
                    value: tp(`products.availability.${registration.availability}`),
                    testID: "proposal-availability",
                  },
                ]
              : []),
          ],
        },
        foot: tp("proposals.approved.manage"),
        action: { label: tp("proposals.approved.see"), onPress: toProducts, testID: "proposal-products" },
      };
    } else {
      const reason = proposal.registration?.outcome === "not_registered" ? proposal.registration.reason : "no_consent";
      view = {
        ...common,
        testID: "proposal-unregistered",
        title,
        status: {
          icon: "info",
          title: tp("proposals.approved.notRegistered"),
          lines: [tp(`proposals.approved.reasons.${reason}`)],
        },
        product: {
          title: variant?.label ?? describedOf(proposal).product_name,
          line: variant ? "" : proposedLine(describedOf(proposal)),
          rows: [{ label: tp("proposals.rows.condition"), value: conditionWord(proposal.condition ?? "new") }],
        },
        action:
          here && variant && reason !== "not_authorized"
            ? {
                label: tp("proposals.approved.choose"),
                onPress: () => {
                  router.push({ pathname: "/pro/boutique/produits/variante", params: { id: variant.id } });
                },
                testID: "proposal-choose",
              }
            : undefined,
      };
    }
  }
  return <ProposalView {...view} />;
}
