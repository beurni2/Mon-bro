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
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import type { Failure } from "../api/failures.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import {
  keepMerchant,
  sendSubmission,
  submissionKey,
  updateMerchant,
  type MerchantChange,
  type OwnBranch,
  type Submission,
} from "../api/pro.ts";
import { categoriesQuery } from "../api/profile.ts";
import type { MerchantBody } from "../api/shapes.ts";
import { tp } from "../copy/index.ts";
import type { DocumentKind } from "../screens/Attachments.tsx";
import type { ProStale } from "../screens/Pro.tsx";
import type { Ways } from "../screens/ShopMenu.tsx";
import { Verification, type ResendProps } from "../screens/Verification.tsx";
import { toE164 } from "../ui/fields.ts";
import { useAttachment, type Attachment } from "./attach.ts";
import {
  elsewhere,
  failureOf,
  fileShop,
  isClosed,
  refusalWords,
  same,
  typedOver,
  useBranchAnswers,
  useFresh,
  type Typed,
} from "./branchAnswers.ts";
import { pickDocument } from "./picked.ts";
import { documentsAsked, useSending } from "./sending.ts";
import { oneLine } from "./words.ts";

export type ResendFlowProps = {
  header: ReactNode;
  merchant: MerchantBody & { verification: { status: "needs_information" } };
  /** The active branch, the owner's: the branch Studio's request is about, unless it has its own check. */
  branchId: string;
  /** Its own check, while it isn't approved, shown in place of the file (src/pro/AddressCheckFlow.tsx): what
   * was typed about the business stays for when a shop of the file is chosen again. */
  instead?: ReactElement | null | undefined;
  /** What the page leads to when the file is answered from another shop. */
  ways: Ways;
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
};

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((one) => b.includes(one));

/** What a branch of the file can lack, whichever branch it is. */
const BRANCH_LACKS: readonly string[] = ["branch_photo", "branch_hours", "branch_zone"];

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
  if (props.instead) return props.instead;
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
  const fresh = useFresh();
  const asked = merchant.verification.requested_items;
  /** An address with its own check, approved: the file is about the others, and nothing it asks of a shop is
   * asked here. */
  const apart = merchant.branch_checks?.some((one) => one.branch.id === branchId) ?? false;
  const answeredAt = apart && asked.some((item) => item.startsWith("branch_")) ? fileShop(merchant) : undefined;
  /** What the last try said the file lacks, asked for or not (VERIFICATION_INCOMPLETE). */
  const lacked = useQuery<Submission>({ queryKey: submissionKey(merchant.id), queryFn: skipToken }).data?.missing ?? [];
  const answers = useBranchAnswers({
    branchId,
    asked: apart ? [] : asked,
    lacked: apart ? [] : lacked,
    onHours: props.onHours,
  });
  const askedName = asked.includes("business_name");
  const askedPhone = asked.includes("business_phone");
  const askedCategories =
    asked.includes("categories") || (lacked.includes("categories") && merchant.category_ids.length === 0);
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
  const shownName = name?.value ?? merchant.business_name;
  /** One under a top category, which has no chip, stays the business's. */
  const picked = chosen?.value ?? merchant.category_ids;
  const shownPhone = phone?.value ?? "";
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

  /** Says a refusal: on the field at fault, else in words or as B02's panel. */
  function refused(failure: Failure) {
    if (failure.kind === "offline" || failure.kind === "unavailable") {
      setStopped(failure.kind);
      return;
    }
    if (answers.refusedHere(failure)) {
      showRefused();
      return;
    }
    if (failure.kind === "invalid" || failure.kind === "rule") {
      const at: Errors | null =
        failure.param === "business_name"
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
    if (failure.kind === "missing") {
      void client.invalidateQueries({ queryKey: keys.merchant(merchant.id), exact: true });
      void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
    }
    setRefusal(refusalWords(failure));
  }

  /** Nothing is sent before each item asked for is answered; what's missing is said on it. */
  function ready(): boolean {
    const found: Errors = {
      name: askedName && oneLine(shownName) === "" ? tp("register.errors.name") : undefined,
      phone: askedPhone && toE164(shownPhone) === null ? tp("register.errors.phone") : undefined,
      categories: askedCategories && picked.length === 0 ? tp("register.errors.categories") : undefined,
    };
    setErrors(found);
    let ok = answers.ready() && Object.values(found).every((one) => one === undefined);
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
    const itsBranch = shop !== null && answers.changedElsewhere(shop, sending);
    if (itsName) setName(null);
    if (itsPhone && phone) {
      // The phone can't show the other number, only its last two digits: what's typed stays beside them.
      setPhone({ value: phone.value, from: business.business_phone_suffix });
      setPhoneSaved(null);
    }
    if (itsCategories) setChosen(null);
    return itsName || itsPhone || itsCategories || itsBranch;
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
    const [{ data: business }, shop] = await Promise.all([
      fresh.business(merchant.id),
      answers.pending(sending) ? fresh.branch(branchId) : null,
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
    if (!(await answers.write(shop, merchant.id, sending, () => !left()))) {
      showRefused();
      return false;
    }
    return true;
  }

  /** What the file still lacks (the server judges the whole of it), in words: the page then offers it, asked
   * for or not. */
  async function sayMissing(missing: readonly string[]) {
    const other = await lackingBranch(missing);
    setRefusal(
      other === null
        ? tp("resend.errors.incomplete")
        : tp(other.zone ? "resend.errors.zoneAt" : "resend.errors.incompleteAt", { branch: other.name }),
    );
  }

  /** The other branch that lacks a photo, its hours or an open zone, when this one doesn't: each is
   * completed on its own page. An address with its own check isn't the file's. */
  async function lackingBranch(missing: readonly string[]): Promise<{ name: string; zone: boolean } | null> {
    const lacks = async (one: OwnBranch): Promise<"zone" | "other" | null> => {
      if (missing.includes("branch_photo") && one.photos.length === 0) return "other";
      if (missing.includes("branch_hours") && one.hours.length === 0) return "other";
      if (!missing.includes("branch_zone")) return null;
      return isClosed(await fresh.zones(one.locality.id), one.zone) ? "zone" : null;
    };
    if (!missing.some((item) => BRANCH_LACKS.includes(item))) return null;
    if (!apart && (await lacks(await fresh.branch(branchId)))) return null;
    const checked = new Set(merchant.branch_checks?.map((one) => one.branch.id));
    for (const { id, name: label, zone } of merchant.branches) {
      if (id === branchId || checked.has(id)) continue;
      const its = await lacks(await fresh.branch(id));
      if (its) return { name: `${label} · ${zone.name}`, zone: its === "zone" };
    }
    return null;
  }

  /** A read the page's fields need and don't have: the branch, its zones, or the categories offered. */
  const waiting = [...answers.waiting, ...(askedCategories && !offered ? [categories] : [])];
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
      const said = await sendSubmission(send, client, submit, merchant.id, documents, merchant.verification.version);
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
    ...answers.fields,
    documents: askedDocuments.map((kind) => ({
      kind,
      chosen: Boolean(attachments[kind].file),
      error: attachments[kind].error,
      onPick: () => {
        // A picker closed without choosing leaves the document before it, and the shop that one is for.
        void attachments[kind].pick(pickDocument).then((picked) => {
          if (picked && kind === "branch_document") setDocumentOf(branchId);
        });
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
      {...(answeredAt === undefined ? { resend: fields, onLeave: props.ways.onLeave } : { answeredAt, ...props.ways })}
    />
  );
}
