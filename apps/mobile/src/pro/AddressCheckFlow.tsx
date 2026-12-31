// M02 / Vérification d'une boutique ajoutée as its owner uses it (docs/plans/app-address-check.md; spec
// §18; FQ146): the active branch has its own check, which the business's file doesn't cover. While it's
// the owner's turn (`to_send`, `needs_information`), what's changed here goes on the branch
// (src/pro/branchAnswers.ts), then the documents Studio asked for go up, then
// `POST /v1/branches/{id}/check-submissions` sends it, its key kept for every retry (T54). The business is
// read again just before: nothing is sent once someone else has sent the address, or once Studio has
// answered, before the person has seen it. Offline, nothing is sent, nor by itself later (T52); the photo
// and the document are kept in memory only, and go with the page (T13, T14).
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import type { Failure } from "../api/failures.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { sendBranchCheck } from "../api/pro.ts";
import type { MerchantBody } from "../api/shapes.ts";
import { tp } from "../copy/index.ts";
import { AddressCheck, type OpenCheck } from "../screens/AddressCheck.tsx";
import type { InvitationCard, ProStale } from "../screens/Pro.tsx";
import type { Ways } from "../screens/ShopMenu.tsx";
import type { ResendProps } from "../screens/Verification.tsx";
import { useAttachment } from "./attach.ts";
import { failureOf, fileShop, refusalWords, useBranchAnswers, useFresh } from "./branchAnswers.ts";
import { pickDocument } from "./picked.ts";
import { documentsAsked, useSending } from "./sending.ts";

/** What Studio looks at the first time: all of it is shown, to check before it's sent. */
const FIRST = ["branch_address", "branch_zone", "branch_hours", "branch_photo"] as const;

/** The branch's own check, while it isn't approved; null for one the business's file covers. */
export function openCheckOf(merchant: MerchantBody, branchId: string): OpenCheck | null {
  const check = merchant.branch_checks?.find((one) => one.branch.id === branchId);
  return check && check.state !== "approved" ? { ...check, state: check.state } : null;
}

export type AddressCheckFlowProps = {
  header: ReactNode;
  merchant: MerchantBody;
  check: OpenCheck;
  now: string;
  stale?: ProStale | null | undefined;
  /** The branch's hours, on their own page (F41), which saves them by itself. */
  onHours: () => void;
  onSupport: () => void;
  invitations?: readonly InvitationCard[] | undefined;
  onInvitation?: ((id: string) => void) | undefined;
} & Ways;

export function AddressCheckFlow(props: AddressCheckFlowProps) {
  const { check } = props;
  if (check.state === "to_send" || check.state === "needs_information")
    return <Answering {...props} check={{ ...check, state: check.state }} />;
  return <Page {...props} />;
}

function Page({ merchant, answers, ...props }: AddressCheckFlowProps & { answers?: ResendProps }) {
  const fileAt = merchant.verification.status === "needs_information" ? fileShop(merchant) : undefined;
  return <AddressCheck {...props} answers={answers} fileAt={fileAt} />;
}

/** The owner's turn: gone as soon as the address is sent, with what was typed or picked. */
function Answering(props: AddressCheckFlowProps & { check: { state: "to_send" | "needs_information" } }) {
  const { merchant, check } = props;
  const branchId = check.branch.id;
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const command = useCommand();
  const sending = useSending();
  const fresh = useFresh();
  const first = check.state === "to_send";
  /** What the last try said is missing, asked for or not (VERIFICATION_INCOMPLETE). */
  const [lacked, setLacked] = useState<readonly string[]>([]);
  const asked: readonly string[] = first ? FIRST : check.requested_items;
  const answers = useBranchAnswers({ branchId, asked, lacked, first, onHours: props.onHours });
  const documents = documentsAsked([...check.requested_items, ...lacked]).filter((kind) => kind === "branch_document");
  const document = useAttachment();
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  const [stopped, setStopped] = useState<"offline" | "unavailable" | null>(null);
  /** Another branch or business chosen, or the session over: nothing more goes for this one (T20). */
  const inUse = useRef(true);
  useEffect(() => {
    inUse.current = true;
    return () => {
      inUse.current = false;
    };
  }, []);
  const wanted = () => inUse.current;
  const showRefused = () => {
    setAttempt((now) => now + 1);
  };

  function refused(failure: Failure) {
    if (failure.kind === "offline" || failure.kind === "unavailable") {
      setStopped(failure.kind);
      return;
    }
    if (answers.refusedHere(failure)) {
      showRefused();
      return;
    }
    if (failure.kind === "rule" && failure.code === "VERIFICATION_INCOMPLETE") {
      // Gone since the page was read, maybe: it's shown as it is now.
      setLacked(failure.missing);
      answers.readAgain();
      setRefusal(tp("resend.errors.incomplete"));
      return;
    }
    // The page may be behind the server: read again, it shows where the address stands.
    void client.invalidateQueries({ queryKey: keys.merchant(merchant.id), exact: true });
    if (failure.kind === "versionConflict") {
      void client.invalidateQueries({ queryKey: keys.branch(branchId), exact: true });
      setRefusal(tp("resend.errors.conflict"));
      return;
    }
    if (failure.kind === "missing") void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
    setRefusal(refusalWords(failure));
  }

  /** Puts what was changed here on the branch; false when there's something to look at first, said on the
   * page, or when the page isn't in use any more. */
  async function save(): Promise<boolean> {
    const [{ data: business }, shop] = await Promise.all([
      fresh.business(merchant.id),
      answers.pending(sending) ? fresh.branch(branchId) : null,
    ]);
    if (!wanted()) return false;
    const now = openCheckOf(business, branchId);
    // Sent, answered or asked again since, by someone else: the page shows it, and the person sees it first.
    if (now?.state !== check.state || now.version !== check.version) {
      setRefusal(tp("resend.errors.askedAgain"));
      return false;
    }
    if (!shop) return true;
    if (answers.changedElsewhere(shop, sending)) {
      setRefusal(tp("resend.errors.conflict"));
      return false;
    }
    if (await answers.write(shop, merchant.id, sending, wanted)) return wanted();
    showRefused();
    return false;
  }

  const lost = answers.waiting.find((query) => query.error)?.error;
  const unread =
    answers.waiting.length > 0
      ? {
          failed: lost !== undefined,
          kind: lost && failureOf(lost).kind === "offline" ? ("offline" as const) : ("unavailable" as const),
          nothingKept: true,
          retry: () => {
            for (const query of answers.waiting) void query.refetch();
          },
        }
      : null;

  async function submit() {
    if (busy) return;
    setStopped(null);
    setRefusal(undefined);
    showRefused();
    // What the page shows is read before anything is sent.
    if (unread) {
      unread.retry();
      return;
    }
    const ready = answers.ready();
    const needed = documents.length > 0 && !document.file;
    if (needed) document.fail("needed");
    if (!ready || needed) return;
    setBusy(true);
    const files = documents.map((kind) => ({ kind, attachment: document }));
    try {
      if (!(await save())) return;
      const sent = await sending.sendDocuments(files, { merchantId: merchant.id, branchId });
      if (!wanted()) return;
      if (sent === null) {
        showRefused();
        return;
      }
      const uploads = sent.map((one) => one.upload_id);
      await sendBranchCheck(send, client, command, merchant.id, branchId, check.version ?? 0, uploads);
    } catch (error) {
      const failure = failureOf(error);
      if (sending.documentsRefused(failure, files, merchant.id)) showRefused();
      else refused(failure);
    } finally {
      setBusy(false);
    }
  }

  const fields: ResendProps = {
    ...answers.fields,
    documents: documents.map((kind) => ({
      kind,
      chosen: Boolean(document.file),
      error: document.error,
      onPick: () => void document.pick(pickDocument),
      onRemove: document.remove,
    })),
    busy,
    offline: !online,
    reading: unread !== null && !unread.failed,
    attempt,
    onSend: () => void submit(),
    refusal,
    stopped: stopped ? { kind: stopped, retry: () => void submit() } : unread?.failed ? unread : null,
  };
  return <Page {...props} answers={fields} />;
}
