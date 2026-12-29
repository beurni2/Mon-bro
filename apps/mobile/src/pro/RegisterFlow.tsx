// M01 · Inscription as a person goes through it (docs/plans/stage-1-app-pro-setup.md; handoff 1's
// F21 to F23; spec §18).
// - Step 1 (`BusinessFlow`): the business's name, its number and its categories, kept on the phone
//   (src/pro/kept.ts) by "Continuer vers la boutique" (once each is given) and by "Enregistrer le
//   dossier" (as it stands: "Le dossier peut être enregistré avant d'être complet."), since the
//   merchant can't exist before its first branch.
// - Step 2 (`BranchFlow`): the city, one zone, the address, the hours, the façade's photo and the
//   documents the last submission said are missing (docs/plans/stage-1-app-pro-documents.md). Both
//   actions save the application first: a new business with `POST /v1/merchants` (step 1's details
//   and the first branch, named as the business), a business with no branch with `POST /v1/
//   merchants/{id}/branches`, or, when the branch exists ("Compléter mon dossier", or a try whose
//   photo didn't go through), what changed of its address and hours with `PATCH /v1/branches/{id}`
//   (If-Match). Then a photo picked goes to the signed URL issued for this merchant
//   (src/api/uploads.ts) and onto the branch (`photo_upload_ids`). Each idempotent command keeps its
//   key for every retry of the same action (T54): a retry after a lost answer returns the first
//   receipt, and if the details changed meanwhile, IDEMPOTENCY_MISMATCH says the first went through,
//   so Espace Pro's context is read again instead of creating a second business; once the business
//   exists, the screen never creates it again. "Soumettre le dossier" then sends the documents asked
//   for and `POST /v1/merchants/{id}/verification-submissions` with them; VERIFICATION_INCOMPLETE
//   names what's missing, which Boutique's M01 / Dossier incomplet shows. Either way the person lands
//   on Boutique, which shows the application where it stands. A photo or document refused, or still
//   being checked, is said on its card, and the screen stays.
// A name, number or address the server refuses (a phone number in public text: T13) is said where it
// belongs; a zone closed meanwhile reads the zones again. Offline nothing is sent (T52).
// Step 2 decides once what it's for, from a context read since it opened (when online): an answer
// lost before can't make it a new business's form again, and the merchant's creation keeps its key
// in step 1's note (src/pro/kept.ts), so a try after leaving the screen is still the same command.
// It completes a branch only for the owner while the application is a draft, and adds a first branch
// only for the owner of a business with none; any other way in returns to Boutique.
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useRouter } from "expo-router";
import { useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import type { Failure } from "../api/failures.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import {
  branchQuery,
  createBranch,
  createMerchant,
  keepMerchant,
  merchantQuery,
  proQuery,
  sendSubmission,
  submissionKey,
  updateBranch,
  type BranchChange,
  type Day,
  type OwnBranch,
  type Period,
  type Submission,
} from "../api/pro.ts";
import { categoriesQuery } from "../api/profile.ts";
import { FailureError } from "../api/query.ts";
import { tp } from "../copy/index.ts";
import { usePlaces } from "../prefs/places.ts";
import type { DocumentKind } from "../screens/Attachments.tsx";
import { BranchStep, BusinessStep, type Place, type Stopped } from "../screens/Register.tsx";
import { ProHeader, ProWaiting } from "../screens/Pro.tsx";
import { toE164 } from "../ui/fields.ts";
import { useAttachment, type Attachment } from "./attach.ts";
import { useProContext, type ProContextState } from "./context.tsx";
import { useProHeader } from "./header.tsx";
import type { Draft } from "./kept.ts";
import { pickDocument, pickPhoto } from "./picked.ts";
import { isTaken, shopPlace, standingShops, type Shop } from "./place.ts";
import { documentsAsked, useSending, type Saved } from "./sending.ts";
import { closesAfterMidnight, oneLine, parseClosing, parseOpening, periodsFor, rolesLine, timeWord } from "./words.ts";

const failureOf = (error: unknown): Failure =>
  error instanceof FailureError ? error.failure : { kind: "unavailable" };
const stops = (failure: Failure) => failure.kind === "offline" || failure.kind === "unavailable";

/** Step 1 is complete: a name, the number's eight digits and a category. */
export const complete = (draft: Draft | null): draft is Draft =>
  draft !== null &&
  draft.business_name.trim() !== "" &&
  toE164(draft.business_phone) !== null &&
  draft.category_ids.length > 0;

export function BusinessFlow() {
  const context = useProContext();
  if (context.merchant) return <Redirect href="/pro/boutique" />;
  if (context.reading)
    return (
      <ProWaiting
        header={<ProHeader business={tp("header.noBusiness")} branch={tp("header.firstBranch")} />}
        tabbed={false}
        testID="register-reading"
      />
    );
  return <BusinessForm initial={context.draft} keep={context.keepDraft} />;
}

function BusinessForm({ initial, keep }: { initial: Draft | null; keep: ProContextState["keepDraft"] }) {
  const send = useApi();
  const router = useRouter();
  const online = useOnline();
  const [name, setName] = useState(initial?.business_name ?? "");
  const [phone, setPhone] = useState(initial?.business_phone ?? "");
  const [chosen, setChosen] = useState<string[]>(initial?.category_ids ?? []);
  const [errors, setErrors] = useState<{
    name?: string | undefined;
    phone?: string | undefined;
    categories?: string | undefined;
  }>({});
  const [busy, setBusy] = useState(false);
  /** Step 1 couldn't be written on the phone: said, and the screen stays. */
  const [notKept, setNotKept] = useState(false);
  const categories = useQuery({ queryKey: keys.categories(), queryFn: categoriesQuery(send) });
  /** The catalog's top categories: a business names what it sells broadly (F21). */
  const offered: Place[] | null =
    categories.data?.data.items
      .filter((one) => one.parent_id === undefined)
      .map(({ id, name: label }) => ({ id, name: label })) ?? null;
  /** A category no longer offered is dropped, never sent. */
  const kept = offered ? chosen.filter((id) => offered.some((one) => one.id === id)) : chosen;
  const draft: Draft = { business_name: name.trim(), business_phone: phone, category_ids: kept };
  const failed = !offered && categories.error ? failureOf(categories.error) : null;

  async function save(): Promise<boolean> {
    setBusy(true);
    setNotKept(false);
    try {
      await keep(draft);
      return true;
    } catch {
      setNotKept(true);
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <BusinessStep
      header={<ProHeader business={name.trim() || tp("header.noBusiness")} branch={tp("header.firstBranch")} />}
      name={name}
      onName={(text) => {
        setName(text);
        setErrors((now) => ({ ...now, name: undefined }));
      }}
      nameError={errors.name}
      phone={phone}
      onPhone={(digits) => {
        setPhone(digits);
        setErrors((now) => ({ ...now, phone: undefined }));
      }}
      phoneError={errors.phone}
      categories={offered}
      chosen={kept}
      onCategory={(id) => {
        setChosen(kept.includes(id) ? kept.filter((one) => one !== id) : [...kept, id]);
        setErrors((now) => ({ ...now, categories: undefined }));
      }}
      categoriesError={errors.categories}
      stopped={
        failed
          ? {
              kind: failed.kind === "offline" ? "offline" : "unavailable",
              retry: () => {
                void categories.refetch();
              },
            }
          : null
      }
      offline={!online && !offered}
      busy={busy}
      onContinue={() => {
        const found = {
          name: draft.business_name === "" ? tp("register.errors.name") : undefined,
          phone: toE164(phone) === null ? tp("register.errors.phone") : undefined,
          categories: kept.length === 0 ? tp("register.errors.categories") : undefined,
        };
        setErrors(found);
        if (found.name || found.phone || found.categories) return;
        void save().then((ok) => {
          if (ok) router.push("/inscription/boutique");
        });
      }}
      onSave={() => {
        void save().then((ok) => {
          if (ok) router.dismissTo("/pro/boutique");
        });
      }}
      refusal={notKept ? tp("register.errors.notKept") : undefined}
    />
  );
}

type Mode =
  | { kind: "new"; draft: Draft }
  // `further`: the business's shops as the form opened. One made by a try whose answer was lost isn't another.
  | { kind: "add"; merchantId: string; business: string; further?: readonly Shop[] }
  | { kind: "edit"; merchantId: string; business: string; branch: OwnBranch };

type Next = Mode | { kind: "redirect"; href: "/inscription" | "/pro/boutique" } | { kind: "wait"; failed: unknown };

/** M20's further branch (slice 7a): the owner adds a branch to the active branch's business, with
 * F22's form (`further`); anyone else goes back to Boutique, and the server checks it again
 * (`createBranch` is the owner's: the api lane's `merchant.manage`). */
export function AddBranchFlow() {
  const context = useProContext();
  const header = useProHeader(context);
  const [decided, setDecided] = useState<Mode | null>(null);
  const ready = !context.reading && context.active !== null && context.merchant !== null;
  if (decided === null && ready && context.owner && context.merchant)
    setDecided({
      kind: "add",
      merchantId: context.merchant.id,
      business: context.merchant.business_name,
      further: standingShops(context.pro),
    });
  if (decided) return <BranchForm mode={decided} />;
  if (context.pro && !context.reading && !(ready && context.owner)) return <Redirect href="/pro/boutique" />;
  return (
    <ProWaiting
      header={header}
      testID="add-branch-waiting"
      stopped={
        context.failed
          ? { kind: failureOf(context.failed).kind === "offline" ? "offline" : "unavailable", retry: context.retry }
          : null
      }
    />
  );
}

export function BranchFlow() {
  const context = useProContext();
  const send = useApi();
  const online = useOnline();
  /** Espace Pro's context read since this screen opened: a business created by an answer lost
   * earlier is listed here, so step 2 doesn't open as a new business's form (T54). Offline, the
   * last answer stands; the creation's key kept with step 1 covers it. */
  const fresh = useQuery({ queryKey: keys.pro(), queryFn: proQuery(send), refetchOnMount: "always" });
  /** What the screen is for, decided once: the context moving under a save never swaps the form. */
  const [decided, setDecided] = useState<Mode | null>(null);
  const merchant = context.merchant;
  const active = context.active;
  const ofMerchant = Boolean(merchant && active && active.branch.merchant_id === merchant.id);
  const deciding = decided === null && context.pro !== null && (!online || fresh.isFetchedAfterMount);
  const ownMerchant = useQuery({
    queryKey: keys.merchant(merchant?.id ?? ""),
    queryFn: merchantQuery(send, merchant?.id ?? ""),
    enabled: deciding && merchant !== null && (!ofMerchant || context.owner),
  });
  const branch = useQuery({
    queryKey: keys.branch(active?.branch.id ?? ""),
    queryFn: branchQuery(send, active?.branch.id ?? ""),
    enabled: deciding && ofMerchant && context.owner,
  });

  const next: Next = (() => {
    if (context.reading || !context.pro) return { kind: "wait", failed: context.failed };
    if (online && !fresh.isFetchedAfterMount) return { kind: "wait", failed: null };
    if (!merchant) {
      if (!complete(context.draft)) return { kind: "redirect", href: "/inscription" };
      return { kind: "new", draft: context.draft };
    }
    if (ofMerchant && !context.owner) return { kind: "redirect", href: "/pro/boutique" };
    const forbidden = ownMerchant.error instanceof FailureError && ownMerchant.error.failure.kind === "forbidden";
    if (forbidden) return { kind: "redirect", href: "/pro/boutique" };
    const read = ownMerchant.data?.data;
    if (!read) return { kind: "wait", failed: ownMerchant.error };
    if (!ofMerchant) {
      // Only a business with no branch yet gets its first one here; more branches are M20's.
      if (read.branches.length > 0) return { kind: "redirect", href: "/pro/boutique" };
      return { kind: "add", merchantId: read.id, business: read.business_name };
    }
    // The address and hours are completed here only while the application is a draft.
    if (read.verification.status !== "draft") return { kind: "redirect", href: "/pro/boutique" };
    if (!branch.data) return { kind: "wait", failed: branch.error };
    return { kind: "edit", merchantId: read.id, business: read.business_name, branch: branch.data.data };
  })();
  if (decided === null && (next.kind === "new" || next.kind === "add" || next.kind === "edit")) setDecided(next);

  const mode = decided ?? next;
  if (mode.kind === "new" || mode.kind === "add" || mode.kind === "edit") return <BranchForm mode={mode} />;
  if (mode.kind === "redirect") return <Redirect href={mode.href} />;
  return (
    <ProWaiting
      header={
        <ProHeader
          business={merchant?.business_name ?? context.draft?.business_name}
          branch={tp("header.firstBranch")}
        />
      }
      tabbed={false}
      testID="register-reading"
      stopped={
        mode.failed
          ? {
              kind: failureOf(mode.failed).kind === "offline" ? "offline" : "unavailable",
              retry: () => {
                context.retry();
                if (merchant) void ownMerchant.refetch();
                if (ofMerchant) void branch.refetch();
              },
            }
          : null
      }
    />
  );
}

type Text = string | undefined;
type Errors = { name?: Text; city?: Text; zone?: Text; address?: Text; hours?: Text; refusal?: Text };
type EditorErrors = { days?: Text; opens?: Text; closes?: Text };

/** The branch this screen saved, as it saved it: once the business exists, a later try changes it
 * instead of creating another (T54). */
type Made = {
  merchantId: string;
  branchId: string;
  city: string;
  zone: string;
  name: string;
  address: string;
  hours: Period[];
  /** The try that made it has ended: from then on its place shows as kept, not to choose. */
  shown?: boolean;
};

function BranchForm({ mode: given }: { mode: Mode }) {
  const send = useApi();
  const client = useQueryClient();
  const router = useRouter();
  const online = useOnline();
  const context = useProContext();
  /** The mode the screen opened in: creating the merchant changes the context, never the screen. */
  const [mode] = useState(given);
  const create = useCommand();
  const submit = useCommand();
  /** The creation's key once this screen sent it: kept for its retries even if step 1's note goes
   * meanwhile (Boutique deletes it once the business is listed). */
  const [createKey, setCreateKey] = useState<string | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const photo = useAttachment();
  const identity = useAttachment();
  const branchDocument = useAttachment();
  const attachments: Record<DocumentKind, Attachment> = {
    identity_document: identity,
    branch_document: branchDocument,
  };
  const sending = useSending();
  /** What the last submission said, for the documents asked (only a saved branch's merchant has one). */
  const submission = useQuery<Submission>({
    queryKey: submissionKey(mode.kind === "edit" ? mode.merchantId : ""),
    queryFn: skipToken,
  }).data;
  const missing = mode.kind === "edit" ? (submission?.missing ?? []) : [];
  const asked = documentsAsked(missing);
  /** The branch as last read, for its version (If-Match) and what changed: a conflict reads it again. */
  const live = useQuery({
    queryKey: keys.branch(mode.kind === "edit" ? mode.branch.id : ""),
    queryFn: branchQuery(send, mode.kind === "edit" ? mode.branch.id : ""),
    enabled: mode.kind === "edit",
  });
  const current = mode.kind === "edit" ? (live.data?.data ?? mode.branch) : null;
  const places = usePlaces({ city: null, zones: [] }, mode.kind !== "edit");
  const [zone, setZone] = useState<Place | null>(null);
  const [zonesOpen, setZonesOpen] = useState(false);
  const [address, setAddress] = useState(mode.kind === "edit" ? mode.branch.address : "");
  const [hours, setHours] = useState<Period[]>(mode.kind === "edit" ? [...mode.branch.hours] : []);
  const [editorOpen, setEditorOpen] = useState(false);
  const [days, setDays] = useState<Day[]>(() => [...new Set(hours.map((one) => one.day))]);
  const [opens, setOpens] = useState(hours[0] ? timeWord(hours[0].opens) : "");
  const [closes, setCloses] = useState(hours[0] ? timeWord(hours[0].closes) : "");
  const [editorErrors, setEditorErrors] = useState<EditorErrors>({});
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState<"submit" | "save" | null>(null);
  const [stopped, setStopped] = useState<{ kind: Stopped["kind"]; action: "submit" | "save" } | null>(null);

  const business = mode.kind === "new" ? mode.draft.business_name : mode.business;
  /** A further branch is named in its form (M20, F40's "Nom commercial"), starting from the business's
   * name; a first branch takes the business's. */
  const others = mode.kind === "add" ? mode.further : undefined;
  const further = others !== undefined;
  const [branchName, setBranchName] = useState(business);
  const city = places.city;
  /** The zone chosen, if the city's list still offers it. */
  const chosenZone = zone && places.zoneList?.some((one) => one.id === zone.id) ? zone : null;
  // A further branch isn't one yet: "Aucune boutique" until it's made, whatever the zone chosen (F49).
  const headerZone = current
    ? shopPlace(current, context.pro)
    : further
      ? tp("header.none")
      : (chosenZone?.name ?? tp("header.firstBranch"));

  const choosing = mode.kind !== "edit" && made === null;
  const hasPhoto = Boolean(photo.file) || (current?.photos.length ?? 0) > 0;

  function validate(action: "submit" | "save"): boolean {
    const found: Errors = {
      city: choosing && !city ? tp("register.errors.city") : undefined,
      zone: choosing && city && !chosenZone ? tp("register.errors.zone") : undefined,
      address: oneLine(address) === "" ? tp("register.errors.address") : undefined,
      name: !others
        ? undefined
        : oneLine(branchName) === ""
          ? tp("storefront.errors.name")
          : // Two shops of the business in one zone: only their names tell them apart (T20).
            mode.kind === "add" &&
              chosenZone &&
              isTaken(branchName, { merchantId: mode.merchantId, zone: chosenZone, business }, others)
            ? tp("storefront.errors.sameName", { zone: chosenZone.name })
            : undefined,
    };
    setErrors(found);
    // What the server said is missing, the submission needs: said on its card before anything goes.
    let ready = true;
    if (action === "submit") {
      if (missing.includes("branch_photo") && !hasPhoto) {
        photo.fail("needed");
        ready = false;
      }
      for (const kind of asked)
        if (!attachments[kind].file) {
          attachments[kind].fail("needed");
          ready = false;
        }
    }
    return !found.city && !found.zone && !found.address && !found.name && ready;
  }

  /** The branch changed meanwhile: shows it as it is now, with the refusal, for the person to check. */
  async function reload(branchId: string) {
    setErrors({ refusal: tp("register.errors.conflict") });
    const fresh = await client
      .query({ queryKey: keys.branch(branchId), queryFn: branchQuery(send, branchId), staleTime: 0, retry: false })
      .catch(() => null);
    if (!fresh) return;
    const now = fresh.data;
    setAddress(now.address);
    setHours([...now.hours]);
    setDays([...new Set(now.hours.map((one) => one.day))]);
    setOpens(now.hours[0] ? timeWord(now.hours[0].opens) : "");
    setCloses(now.hours[0] ? timeWord(now.hours[0].closes) : "");
  }

  /** Says a refusal where it belongs. */
  function refused(failure: Failure, action: "submit" | "save"): void {
    if (stops(failure)) {
      setStopped({ kind: failure.kind === "offline" ? "offline" : "unavailable", action });
      // The server may have done it: Espace Pro's context is read again before anything else.
      if (mode.kind !== "edit") void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      return;
    }
    if (failure.kind === "invalid" || failure.kind === "rule" || failure.kind === "missing") {
      const param = failure.param ?? "";
      if (failure.kind === "rule" && failure.code === "ZONE_NOT_ACTIVE") {
        setZone(null);
        setErrors({ zone: tp("register.errors.zoneClosed") });
        void places.zones.refetch();
        return;
      }
      if (failure.kind === "missing" && param === "category_ids") {
        void client.invalidateQueries({ queryKey: keys.categories() });
        setErrors({ refusal: tp("register.errors.categoryClosed") });
        return;
      }
      if (further && param.endsWith("name")) {
        setErrors({ name: tp("storefront.errors.noNumber") });
        return;
      }
      if (param === "business_name" || param.endsWith("name")) {
        setErrors({ refusal: tp("register.errors.nameNumber") });
        return;
      }
      if (param === "business_phone") {
        setErrors({ refusal: tp("register.errors.phoneStep") });
        return;
      }
      if (param.endsWith("address")) {
        setErrors({ address: tp("register.errors.noNumber") });
        return;
      }
      if (param.endsWith("hours") || param.includes("hours.")) {
        setErrors({ hours: tp("register.errors.hours") });
        return;
      }
      if (failure.kind === "invalid") {
        // A refusal the form can't place: said as one, never as the service being down.
        setErrors({ refusal: tp("register.errors.invalid") });
        return;
      }
    }
    if (failure.kind === "versionConflict" && mode.kind === "edit") {
      void reload(mode.branch.id);
      return;
    }
    if (failure.kind === "idempotencyMismatch") {
      // An earlier try of this action reached the server: the business or branch exists. Its key
      // stays held, so no try from this screen makes a second one; Boutique lists it.
      void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      if (mode.kind === "add") void client.invalidateQueries({ queryKey: keys.merchant(mode.merchantId), exact: true });
      setErrors({ refusal: tp("register.errors.alreadySaved") });
      return;
    }
    if (failure.kind === "rule" && failure.code === "MEDIA_NOT_READY") {
      setErrors({ refusal: tp("attach.errors.slow") });
      return;
    }
    if (failure.kind === "forbidden") {
      setErrors({ refusal: tp("register.errors.forbidden") });
      return;
    }
    if (failure.kind === "missing") {
      void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      setErrors({ refusal: tp("register.errors.gone") });
      return;
    }
    setStopped({ kind: "unavailable", action });
  }

  /** The application saved: its merchant and branch, or null if the save didn't go through. */
  async function saveBranch(action: "submit" | "save"): Promise<Saved | null> {
    const fields = { name: further ? oneLine(branchName) : business, address: oneLine(address), hours };
    try {
      if (made) {
        // Saved by an earlier try of this screen: only what changed since, never a second business.
        const change: BranchChange = {};
        if (fields.name !== made.name) change.name = fields.name;
        if (fields.address !== made.address) change.address = fields.address;
        if (JSON.stringify(hours) !== JSON.stringify(made.hours)) change.hours = hours;
        if (Object.keys(change).length > 0) {
          const fresh = await client.query({
            queryKey: keys.branch(made.branchId),
            queryFn: branchQuery(send, made.branchId),
            staleTime: 0,
            retry: false,
          });
          const answer = await updateBranch(send, made.branchId, fresh.data.version, change);
          client.setQueryData(keys.branch(answer.data.id), answer);
          setMade({ ...made, name: fields.name, address: fields.address, hours });
        }
        return { merchantId: made.merchantId, branchId: made.branchId };
      }
      const place = {
        city: city?.name ?? "",
        zone: chosenZone?.name ?? "",
        name: fields.name,
        address: fields.address,
        hours,
      };
      if (mode.kind === "new") {
        // The key kept with step 1, the same for every try from this note (T54); the screen's own if
        // the phone can't keep it.
        const key = createKey ?? (await context.holdKey().catch(() => create.key()));
        setCreateKey(key);
        const answer = await createMerchant(send, key, {
          business_name: mode.draft.business_name,
          business_phone: toE164(mode.draft.business_phone) ?? "",
          category_ids: mode.draft.category_ids,
          first_branch: { ...fields, zone_id: chosenZone?.id ?? "" },
        });
        create.settle();
        await keepMerchant(client, answer);
        await context.dropDraft().catch(() => undefined);
        const first = answer.data.branches[0];
        if (!first) throw new FailureError({ kind: "unavailable" });
        context.choose(first.id);
        setMade({ merchantId: answer.data.id, branchId: first.id, ...place });
        return { merchantId: answer.data.id, branchId: first.id };
      }
      if (mode.kind === "add") {
        const answer = await createBranch(send, create.key(), mode.merchantId, {
          ...fields,
          zone_id: chosenZone?.id ?? "",
        });
        create.settle();
        client.setQueryData(keys.branch(answer.data.id), answer);
        context.choose(answer.data.id);
        setMade({ merchantId: mode.merchantId, branchId: answer.data.id, ...place });
        await client.invalidateQueries({ queryKey: keys.merchant(mode.merchantId), exact: true });
        await client.invalidateQueries({ queryKey: keys.pro(), exact: true });
        return { merchantId: mode.merchantId, branchId: answer.data.id };
      }
      const branch = current ?? mode.branch;
      const change: BranchChange = {};
      if (fields.address !== branch.address) change.address = fields.address;
      if (JSON.stringify(hours) !== JSON.stringify(branch.hours)) change.hours = hours;
      if (Object.keys(change).length > 0) {
        const answer = await updateBranch(send, branch.id, branch.version, change);
        client.setQueryData(keys.branch(answer.data.id), answer);
      }
      return { merchantId: mode.merchantId, branchId: branch.id };
    } catch (error) {
      const failure = failureOf(error);
      // A branch's key is kept after IDEMPOTENCY_MISMATCH (its first try made it): a new key would
      // make a second branch. A business's is kept by `createKey` already.
      if (!(mode.kind === "add" && failure.kind === "idempotencyMismatch")) create.settle(error);
      refused(failure, action);
      return null;
    }
  }

  async function run(action: "submit" | "save") {
    // One action at a time: the dock's buttons are held while one runs, and so is this.
    if (busy !== null) return;
    setStopped(null);
    setErrors({});
    if (!validate(action)) return;
    setBusy(action);
    try {
      const saved = await saveBranch(action);
      if (saved === null) return;
      try {
        if (!(await sending.attachPhoto(photo, saved))) return;
        if (action === "save") {
          router.dismissTo("/pro/boutique");
          return;
        }
        const picked = asked.map((kind) => ({ kind, attachment: attachments[kind] }));
        const documents = await sending.sendDocuments(picked, saved);
        if (documents === null) return;
        const said = await sendSubmission(send, client, submit, saved.merchantId, documents);
        // Sent, incomplete or not known to have arrived: Boutique says which. Already sent or
        // decided: Boutique shows where it stands. A document refused is said on its card; any
        // other refusal here, on step 2.
        if (
          said.kind === "refused" &&
          said.failure.kind !== "stateConflict" &&
          said.failure.kind !== "idempotencyMismatch"
        ) {
          if (!sending.documentsRefused(said.failure, picked, saved.merchantId)) refused(said.failure, action);
          return;
        }
      } catch (error) {
        refused(failureOf(error), action);
        return;
      }
      router.dismissTo("/pro/boutique");
    } finally {
      setBusy(null);
      // The branch exists from here: its place shows as kept, through the next try too.
      setMade((now) => now && { ...now, shown: true });
    }
  }

  const editor = {
    open: editorOpen,
    onOpen: () => {
      setEditorOpen((now) => !now);
    },
    days,
    onDay: (day: Day) => {
      setDays((now) => (now.includes(day) ? now.filter((one) => one !== day) : [...now, day]));
      setEditorErrors((now) => ({ ...now, days: undefined }));
    },
    opens,
    onOpens: (text: string) => {
      setOpens(text);
      setEditorErrors((now) => ({ ...now, opens: undefined, closes: undefined }));
    },
    closes,
    onCloses: (text: string) => {
      setCloses(text);
      setEditorErrors((now) => ({ ...now, closes: undefined }));
    },
    daysError: editorErrors.days,
    opensError: editorErrors.opens,
    closesError: editorErrors.closes,
    onDone: () => {
      const from = parseOpening(opens);
      const to = parseClosing(closes);
      const found: EditorErrors = {
        days: days.length === 0 ? tp("register.errors.days") : undefined,
        opens: from === null ? tp("register.errors.time") : undefined,
        closes:
          to === null
            ? tp("register.errors.time")
            : from !== null && to <= from
              ? tp(closesAfterMidnight(to) ? "hours.afterMidnight" : "register.errors.closesBefore")
              : undefined,
      };
      setEditorErrors(found);
      if (found.days || found.opens || found.closes || from === null || to === null) return;
      setHours(periodsFor(days, from, to));
      setErrors((now) => ({ ...now, hours: undefined }));
      setEditorOpen(false);
    },
    onClear: () => {
      setHours([]);
      setDays([]);
      setOpens("");
      setCloses("");
      setEditorErrors({});
      setEditorOpen(false);
    },
  };

  const kept = current
    ? { city: current.locality.name, zone: current.zone.name }
    : made?.shown
      ? // Saved by a try that stopped before its end (a photo refused, say): its place is kept.
        { city: made.city, zone: made.zone }
      : null;

  return (
    <BranchStep
      header={
        <ProHeader
          business={business}
          branch={made?.zone ?? headerZone}
          role={context.active ? rolesLine(context.active.roles) : undefined}
        />
      }
      kept={kept}
      cities={places.active}
      city={city ? { ...city, active: true } : null}
      citiesOpen={places.open}
      onCities={places.toggleOpen}
      onCity={(one) => {
        places.pickCity(one);
        setZone(null);
        setErrors((now) => ({ ...now, city: undefined, zone: undefined, name: undefined }));
      }}
      cityError={errors.city}
      zones={places.zoneList}
      zone={chosenZone}
      zonesOpen={zonesOpen}
      onZones={() => {
        setZonesOpen((now) => !now);
      }}
      onZone={(one) => {
        setZone({ id: one.id, name: one.name });
        setZonesOpen(false);
        // A name taken is taken in a zone.
        setErrors((now) => ({ ...now, zone: undefined, name: undefined }));
      }}
      zoneError={errors.zone}
      noPlace={places.active?.length === 0 ? "city" : city && places.cityClosed ? "zone" : null}
      address={address}
      onAddress={(text) => {
        setAddress(text);
        setErrors((now) => ({ ...now, address: undefined }));
      }}
      addressError={errors.address}
      hours={hours}
      editor={editor}
      hoursError={errors.hours}
      photo={{
        state: photo.file ? "chosen" : (current?.photos.length ?? 0) > 0 ? "saved" : "none",
        error: photo.error,
        onGallery: () => void photo.pick(() => pickPhoto("gallery")),
        onCamera: () => void photo.pick(() => pickPhoto("camera")),
        onRemove: photo.remove,
      }}
      documents={asked.map((kind) => ({
        kind,
        chosen: Boolean(attachments[kind].file),
        error: attachments[kind].error,
        onPick: () => void attachments[kind].pick(pickDocument),
        onRemove: attachments[kind].remove,
      }))}
      further={further}
      name={branchName}
      onName={(text) => {
        setBranchName(text);
        setErrors((now) => ({ ...now, name: undefined }));
      }}
      nameError={errors.name}
      busy={busy}
      onSubmit={() => {
        void run("submit");
      }}
      onSaveLater={() => {
        void run("save");
      }}
      refusal={errors.refusal}
      offline={!online}
      stopped={
        stopped
          ? {
              kind: stopped.kind,
              retry: () => {
                void run(stopped.action);
              },
            }
          : null
      }
    />
  );
}
