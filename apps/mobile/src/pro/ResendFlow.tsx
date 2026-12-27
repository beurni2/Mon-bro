// M02 / Informations demandées as the owner answers it (handoff 1's F25; spec §18;
// docs/plans/app-send-again.md): whatever Studio asked for has what it takes to answer it here, and so
// has whatever the server says the file still lacks, then "Renvoyer les éléments demandés". The
// business's name, number and categories go in one `PATCH /v1/merchants/{id}`, the pickup address and
// the façade's new photo in one `PATCH /v1/branches/{id}` onto the active branch, each only if it was
// changed here. The business and the branch are read again just before (`fresh`): nothing is written
// once the file isn't the shop's to change, and what someone changed elsewhere since it was typed here
// is shown, never written over. The hours are changed on their own page (F41). Then the documents
// asked for go with the submission, which the server accepts again from `needs_information`
// (`POST /v1/merchants/{id}/verification-submissions`, its key kept for every retry: T54). Once it's
// sent, Boutique shows M02 / En examen. Offline, nothing is sent, nor by itself once the network is
// back (T52); the number typed, the photo and the documents are kept in memory only and go with the
// screen (T13, T14).
import { skipToken, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import type { Failure } from "../api/failures.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import {
  branchQuery,
  keepMerchant,
  merchantQuery,
  sendSubmission,
  submissionKey,
  updateBranch,
  updateMerchant,
  type MerchantChange,
  type OwnBranch,
  type Submission,
} from "../api/pro.ts";
import { categoriesQuery } from "../api/profile.ts";
import { FailureError } from "../api/query.ts";
import type { MerchantBody } from "../api/shapes.ts";
import { tp } from "../copy/index.ts";
import type { DocumentKind } from "../screens/Attachments.tsx";
import type { ProStale } from "../screens/Pro.tsx";
import { Verification, type ResendProps } from "../screens/Verification.tsx";
import { toE164 } from "../ui/fields.ts";
import { useAttachment, type Attachment } from "./attach.ts";
import { hoursLines } from "./hours.ts";
import { pickDocument, pickPhoto } from "./picked.ts";
import { documentsAsked, useSending } from "./sending.ts";
import { oneLine } from "./words.ts";

const failureOf = (error: unknown): Failure =>
  error instanceof FailureError ? error.failure : { kind: "unavailable" };

export type ResendFlowProps = {
  header: ReactNode;
  merchant: MerchantBody & { verification: { status: "needs_information" } };
  /** The active branch, the owner's: the branch Studio's request is about. */
  branchId: string;
  zone: string;
  now: string;
  stale?: ProStale | null | undefined;
  onFile: () => void;
  /** The active branch's hours, on their own page (M20's F41), which saves them by itself. */
  onHours: () => void;
  onSupport: () => void;
};

type Errors = {
  name?: string | undefined;
  phone?: string | undefined;
  categories?: string | undefined;
  address?: string | undefined;
  hours?: string | undefined;
};

/** What the page shows or changes of the branch (its zone comes with Espace Pro's access). */
const BRANCH_ITEMS = ["branch_address", "branch_hours", "branch_photo"] as const;

/** What the person typed or chose, and what the server had when they began; null: nothing yet. */
type Typed<T> = { value: T; from: T } | null;
const typedOver = <T,>(typed: Typed<T>, now: T, value: T): Typed<T> => ({ value, from: typed ? typed.from : now });
const same = (a: string, b: string) => a === b;
const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((one) => b.includes(one));
/** Changed elsewhere meanwhile: the server has neither what it had then nor what's typed. */
const elsewhere = <T,>(typed: Typed<T>, now: T, equal: (a: T, b: T) => boolean) =>
  typed !== null && !equal(typed.from, now) && !equal(typed.value, now);

/** The answers about the business, and its documents, which stay when another branch is chosen. */
function useBusinessAnswers() {
  const [name, setName] = useState<Typed<string>>(null);
  const [chosen, setChosen] = useState<Typed<readonly string[]>>(null);
  /** The number as typed, and the last two digits of the one the business had then (T13). */
  const [phone, setPhone] = useState<Typed<string>>(null);
  /** The number the business has by now, once this page changed it: a retry doesn't send it twice. */
  const [phoneSaved, setPhoneSaved] = useState<string | null>(null);
  const identity = useAttachment();
  /** One branch's document answers for the file, whichever it is: it stays the one it was picked at. */
  const branchDocument = useAttachment();
  const [documentOf, setDocumentOf] = useState<string | undefined>(undefined);
  /** What's already on the server of each file, whose copy here is deleted by then. */
  const sending = useSending();
  return {
    ...{ name, setName, chosen, setChosen, phone, setPhone, phoneSaved, setPhoneSaved },
    ...{ identity, branchDocument, documentOf, setDocumentOf, sending },
  };
}

export function Resend(props: ResendFlowProps) {
  const business = useBusinessAnswers();
  // Another branch chosen: another address and another photo, nothing typed or picked carried over.
  return <BranchResend key={props.branchId} {...props} business={business} />;
}

function BranchResend(props: ResendFlowProps & { business: ReturnType<typeof useBusinessAnswers> }) {
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const submit = useCommand();
  const { merchant, branchId } = props;
  const { name, setName, chosen, setChosen, phone, setPhone, phoneSaved, setPhoneSaved } = props.business;
  const { identity, branchDocument, documentOf, setDocumentOf, sending } = props.business;
  /** This page is still the one in use: once another branch or business is chosen, or the file has gone to
   * Studio, what a send had still to do for this branch isn't done (T20). */
  const inUse = useRef(true);
  useEffect(() => {
    inUse.current = true;
    return () => {
      inUse.current = false;
    };
  }, []);
  const left = () => !inUse.current;
  const asked = merchant.verification.requested_items;
  /** What the last try said the file lacks, asked for or not (VERIFICATION_INCOMPLETE). */
  const lacked = useQuery<Submission>({ queryKey: submissionKey(merchant.id), queryFn: skipToken }).data?.missing ?? [];
  const askedBranch = BRANCH_ITEMS.some((item) => asked.includes(item) || lacked.includes(item));
  const branch = useQuery({
    queryKey: keys.branch(branchId),
    queryFn: branchQuery(send, branchId),
    enabled: askedBranch,
  });
  const read = branch.data?.data;
  const askedName = asked.includes("business_name");
  const askedPhone = asked.includes("business_phone");
  const askedCategories =
    asked.includes("categories") || (lacked.includes("categories") && merchant.category_ids.length === 0);
  const askedAddress = asked.includes("branch_address");
  const askedZone = asked.includes("branch_zone");
  const askedHours = asked.includes("branch_hours") || (lacked.includes("branch_hours") && read?.hours.length === 0);
  const askedPhoto = asked.includes("branch_photo") || (lacked.includes("branch_photo") && read?.photos.length === 0);
  const askedDocuments = documentsAsked(asked);
  const categories = useQuery({
    queryKey: keys.categories(),
    queryFn: categoriesQuery(send),
    enabled: askedCategories,
  });
  /** The catalog's top categories, as M01 offers them (F21). */
  const offered =
    categories.data?.data.items
      .filter((one) => one.parent_id === undefined)
      .map(({ id, name: label }) => ({ id, name: label })) ?? null;
  const [address, setAddress] = useState<Typed<string>>(null);
  const shownName = name?.value ?? merchant.business_name;
  /** One under a top category, which has no chip, stays the business's. */
  const picked = chosen?.value ?? merchant.category_ids;
  const shownPhone = phone?.value ?? "";
  const shownAddress = address?.value ?? read?.address ?? "";
  const photo = useAttachment();
  const attachments: Record<DocumentKind, Attachment> = {
    identity_document: identity,
    branch_document: branchDocument,
  };
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [attempt, setAttempt] = useState(0);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  const [stopped, setStopped] = useState<"offline" | "unavailable" | null>(null);
  /** The first item refused is brought up and said, at the press or once the server has answered. */
  const showRefused = () => {
    setAttempt((now) => now + 1);
  };

  /** Read now, whatever the cache holds; without the network it fails at once, rather than waiting and
   * going on by itself (T52). */
  async function fresh<T>(queryKey: QueryKey, queryFn: () => Promise<T>): Promise<T> {
    await client.cancelQueries({ queryKey, exact: true });
    return client.query({ queryKey, queryFn, staleTime: 0, retry: false, networkMode: "always" });
  }
  const freshBusiness = () => fresh(keys.merchant(merchant.id), merchantQuery(send, merchant.id));
  const freshBranch = async (id: string) => (await fresh(keys.branch(id), branchQuery(send, id))).data;

  /** Says a refusal: on the field at fault, else in words or as B02's panel. */
  function refused(failure: Failure) {
    if (failure.kind === "offline" || failure.kind === "unavailable") {
      setStopped(failure.kind);
      return;
    }
    if (failure.kind === "invalid" || failure.kind === "rule") {
      const at: Errors | null = failure.param?.endsWith("address")
        ? { address: tp("register.errors.noNumber") }
        : failure.param === "business_name"
          ? { name: tp("register.errors.noNumber") }
          : failure.param === "business_phone"
            ? { phone: tp("register.errors.phoneInvalid") }
            : null;
      if (at) {
        setErrors(at);
        showRefused();
        return;
      }
    }
    if (failure.kind === "missing" && failure.param === "category_ids") {
      // The list as it is now, and the choice without what it no longer has.
      void categories.refetch().then(({ data }) => {
        const has = (id: string) => data?.data.items.some((one) => one.id === id) ?? true;
        setChosen((now) => (now ? { ...now, value: now.value.filter(has) } : now));
      });
      setErrors({ categories: tp("resend.errors.category") });
      showRefused();
      return;
    }
    if (failure.kind === "versionConflict") {
      // Changed between the read and the write: the next try reads again and says what changed.
      void client.invalidateQueries({ queryKey: keys.merchant(merchant.id), exact: true });
      void client.invalidateQueries({ queryKey: keys.branch(branchId), exact: true });
      setRefusal(tp("resend.errors.conflict"));
      return;
    }
    if (failure.kind === "rateLimited") {
      setRefusal(tp("cases.tooManyLater"));
      return;
    }
    if (failure.kind === "forbidden") {
      setRefusal(tp("register.errors.forbidden"));
      return;
    }
    // Already sent (an earlier try reached the server) or decided meanwhile: the merchant, read
    // again by sendSubmission, shows where it stands.
    if (failure.kind === "stateConflict") {
      setRefusal(tp("register.errors.submitted"));
      return;
    }
    if (failure.kind === "idempotencyMismatch") {
      setRefusal(tp("register.errors.alreadySaved"));
      return;
    }
    if (failure.kind === "rule" && failure.code === "MEDIA_NOT_READY") {
      setRefusal(tp("attach.errors.slow"));
      return;
    }
    if (failure.kind === "missing") {
      void client.invalidateQueries({ queryKey: keys.merchant(merchant.id), exact: true });
      void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      setRefusal(tp("register.errors.gone"));
      return;
    }
    setRefusal(tp("register.errors.invalid"));
  }

  /** Nothing is sent before each item asked for is answered; what's missing is said on it. */
  function ready(): boolean {
    const found: Errors = {
      name: askedName && oneLine(shownName) === "" ? tp("register.errors.name") : undefined,
      phone: askedPhone && toE164(shownPhone) === null ? tp("register.errors.phone") : undefined,
      categories: askedCategories && picked.length === 0 ? tp("register.errors.categories") : undefined,
      address: askedAddress && shownAddress.trim() === "" ? tp("resend.errors.address") : undefined,
      hours: askedHours && read?.hours.length === 0 ? tp("resend.errors.hours") : undefined,
    };
    setErrors(found);
    let ok = Object.values(found).every((one) => one === undefined);
    if (askedPhoto && !photo.file) {
      photo.fail("needed");
      ok = false;
    }
    for (const kind of askedDocuments)
      if (!attachments[kind].file) {
        attachments[kind].fail("needed");
        ok = false;
      }
    return ok;
  }

  /** What someone changed elsewhere since it was typed here is shown as it is now, and only that: the
   * rest stays as typed. True when there's something for the person to look at first. */
  function changedElsewhere(business: MerchantBody, shop: OwnBranch | null): boolean {
    const typedName: Typed<string> = name && { ...name, value: oneLine(name.value) };
    const typedSuffix: Typed<string> = phone && { ...phone, value: toE164(phone.value)?.slice(-2) ?? "" };
    const itsName = askedName && elsewhere(typedName, business.business_name, same);
    const itsPhone = askedPhone && elsewhere(typedSuffix, business.business_phone_suffix, same);
    const itsCategories = askedCategories && elsewhere(chosen, business.category_ids, sameSet);
    const typedAddress: Typed<string> = address && { ...address, value: address.value.trim() };
    const itsAddress = askedAddress && shop !== null && elsewhere(typedAddress, shop.address, same);
    if (itsName) setName(null);
    if (itsPhone && phone) {
      // The phone can't show the other number, only its last two digits: what's typed stays beside them.
      setPhone({ value: phone.value, from: business.business_phone_suffix });
      setPhoneSaved(null);
    }
    if (itsCategories) setChosen(null);
    if (itsAddress) setAddress(null);
    return itsName || itsPhone || itsCategories || itsAddress;
  }

  /** What was changed here on the business, if anything was. */
  function changed(business: MerchantBody): MerchantChange {
    const typed = oneLine(shownName);
    const number = toE164(shownPhone);
    return {
      ...(askedName && name && typed !== business.business_name ? { business_name: typed } : {}),
      ...(askedPhone && number !== null && number !== phoneSaved ? { business_phone: number } : {}),
      ...(askedCategories && chosen && !sameSet(picked, business.category_ids) ? { category_ids: [...picked] } : {}),
    };
  }

  /** Puts what was changed here on the business, then on the branch; false when the file isn't the
   * shop's to change any more (the page then shows where it stands), when there's something to look at
   * first, said on the page, or when the page isn't in use any more. */
  async function save(): Promise<boolean> {
    const newPhoto = sending.photoPending(photo);
    const [{ data: business }, shop] = await Promise.all([
      freshBusiness(),
      newPhoto || (askedAddress && address) ? freshBranch(branchId) : null,
    ]);
    if (left() || business.verification.status !== "needs_information") return false;
    // Studio asked again since: the page shows what for, and the person answers that.
    if (business.verification.version !== merchant.verification.version) {
      setRefusal(tp("resend.errors.askedAgain"));
      return false;
    }
    if (changedElsewhere(business, shop)) {
      setRefusal(tp("resend.errors.conflict"));
      return false;
    }
    const change = changed(business);
    if (Object.keys(change).length > 0) {
      const answer = await updateMerchant(send, merchant.id, business.version, change);
      const its = answer.data;
      // What's typed is compared from here on with what the business has now. Another branch chosen
      // meanwhile, the page may already hold other words: they stay.
      setName((now) => now && (oneLine(now.value) === its.business_name ? null : { ...now, from: its.business_name }));
      setChosen((now) => now && (sameSet(now.value, its.category_ids) ? null : { ...now, from: its.category_ids }));
      setPhone((now) => now && { ...now, from: its.business_phone_suffix });
      if (change.business_phone !== undefined) setPhoneSaved(change.business_phone);
      void keepMerchant(client, answer);
      // Sent or decided between the two: nothing more is changed under review.
      if (left() || its.verification.status !== "needs_information") return false;
    }
    if (!shop) return true;
    const typed = shownAddress.trim();
    const at = askedAddress && address && typed !== shop.address ? { address: typed } : {};
    if (newPhoto) {
      const saved = { merchantId: merchant.id, branchId };
      const wanted = () => !left();
      if (!(await sending.attachPhoto(photo, saved, { change: at, version: shop.version, wanted }))) {
        showRefused();
        return false;
      }
    } else if (Object.keys(at).length > 0) {
      const answer = await updateBranch(send, branchId, shop.version, at);
      client.setQueryData(keys.branch(answer.data.id), answer);
    }
    setAddress(null);
    return true;
  }

  /** What the file still lacks (the server judges the whole of it), in words: the page then offers it, asked
   * for or not. */
  async function sayMissing(missing: readonly string[]) {
    if (missing.includes("branch_zone")) {
      setRefusal(tp("resend.errors.zone"));
      return;
    }
    const at = await lackingBranch(missing);
    setRefusal(at === null ? tp("resend.errors.incomplete") : tp("resend.errors.incompleteAt", { branch: at }));
  }

  /** The other branch that lacks a photo or its hours, when this one doesn't: each is completed on its own
   * page. */
  async function lackingBranch(missing: readonly string[]): Promise<string | null> {
    const lacks = (one: OwnBranch) =>
      (missing.includes("branch_photo") && one.photos.length === 0) ||
      (missing.includes("branch_hours") && one.hours.length === 0);
    if (!missing.some((item) => item === "branch_photo" || item === "branch_hours")) return null;
    if (lacks(await freshBranch(branchId))) return null;
    for (const { id, name: label, zone } of merchant.branches)
      if (id !== branchId && lacks(await freshBranch(id))) return `${label} · ${zone.name}`;
    return null;
  }

  /** A read the page's fields need and don't have: the branch, or the categories offered. */
  const waiting = [...(askedBranch && !read ? [branch] : []), ...(askedCategories && !offered ? [categories] : [])];
  const lost = waiting.find((query) => query.error)?.error;
  const unread =
    waiting.length > 0
      ? {
          failed: lost !== undefined,
          kind: lost && failureOf(lost).kind === "offline" ? ("offline" as const) : ("unavailable" as const),
          nothingKept: true,
          retry: () => {
            for (const query of waiting) void query.refetch();
          },
        }
      : null;

  async function resend() {
    if (busy) return;
    setStopped(null);
    setRefusal(undefined);
    showRefused();
    // What the page shows is read before anything is sent.
    if (unread) {
      unread.retry();
      return;
    }
    if (!ready()) return;
    setBusy(true);
    try {
      if (!(await save())) return;
      const files = askedDocuments.map((kind) => ({ kind, attachment: attachments[kind], branchId: documentOf }));
      const documents = await sending.sendDocuments(files, { merchantId: merchant.id, branchId });
      if (left()) return;
      if (documents === null) {
        showRefused();
        return;
      }
      const said = await sendSubmission(send, client, submit, merchant.id, documents);
      if (said.kind === "unsent") setStopped(said.stopped);
      else if (said.kind === "incomplete") await sayMissing(said.missing);
      else if (said.kind === "refused") {
        if (sending.documentsRefused(said.failure, files, merchant.id)) showRefused();
        else refused(said.failure);
      }
    } catch (error) {
      refused(failureOf(error));
    } finally {
      setBusy(false);
    }
  }

  const fields: ResendProps = {
    ...(askedName
      ? {
          name: {
            value: shownName,
            onChange: (text: string) => {
              setName(typedOver(name, merchant.business_name, text));
              setErrors((now) => ({ ...now, name: undefined }));
            },
            error: errors.name,
          },
        }
      : {}),
    ...(askedPhone
      ? {
          phone: {
            suffix: merchant.business_phone_suffix,
            value: shownPhone,
            onChange: (digits: string) => {
              setPhone(typedOver(phone, merchant.business_phone_suffix, digits));
              setErrors((now) => ({ ...now, phone: undefined }));
            },
            error: errors.phone,
          },
        }
      : {}),
    ...(askedCategories
      ? {
          categories: {
            categories: offered,
            chosen: picked,
            onCategory: (id: string) => {
              const next = picked.includes(id) ? picked.filter((one) => one !== id) : [...picked, id];
              setChosen(typedOver(chosen, merchant.category_ids, next));
              setErrors((now) => ({ ...now, categories: undefined }));
            },
            error: errors.categories,
          },
        }
      : {}),
    ...(askedAddress
      ? {
          address: {
            value: shownAddress,
            onChange: (text: string) => {
              setAddress(typedOver(address, read?.address ?? "", text));
              setErrors((now) => ({ ...now, address: undefined }));
            },
            error: errors.address,
          },
        }
      : {}),
    ...(askedZone ? { zone: { name: props.zone } } : {}),
    ...(askedHours
      ? {
          hours: {
            lines: read ? hoursLines(read.hours) : null,
            onEdit: props.onHours,
            error: read?.hours.length === 0 ? errors.hours : undefined,
          },
        }
      : {}),
    ...(askedPhoto
      ? {
          photo: {
            state: photo.file ? ("chosen" as const) : ("none" as const),
            replace: (read?.photos.length ?? 0) > 0,
            error: photo.error,
            onGallery: () => void photo.pick(() => pickPhoto("gallery")),
            onCamera: () => void photo.pick(() => pickPhoto("camera")),
            onRemove: photo.remove,
          },
        }
      : {}),
    documents: askedDocuments.map((kind) => ({
      kind,
      chosen: Boolean(attachments[kind].file),
      error: attachments[kind].error,
      onPick: () => {
        void attachments[kind].pick(pickDocument);
        if (kind === "branch_document") setDocumentOf(branchId);
      },
      onRemove: attachments[kind].remove,
    })),
    busy,
    offline: !online,
    reading: unread !== null && !unread.failed,
    attempt,
    onSend: () => void resend(),
    refusal,
    stopped: stopped ? { kind: stopped, retry: () => void resend() } : unread?.failed ? unread : null,
  };
  return (
    <Verification
      header={props.header}
      merchant={merchant}
      now={props.now}
      stale={props.stale}
      onFile={props.onFile}
      onSupport={props.onSupport}
      onOpenPro={() => undefined}
      resend={fields}
    />
  );
}
