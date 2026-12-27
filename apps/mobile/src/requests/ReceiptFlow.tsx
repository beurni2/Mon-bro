// B24's flow (docs/plans/simple-reservation.md; src/screens/Receipt.tsx draws it): « Mon reçu », and
// « Mon avis » on its own page, over one read of the purchase.
// The purchase is read by its id when either opens (`getPurchase`, memory only, T14): its receipt, and its
// review once given, or whether it may be reviewed. One a Plan d'offre made has its payment read beside it (Stage 6,
// slice 10): what comes back of it, as an answer of now has it (T41), whether its money is simulated (T44), and the help
// about it. NOT_FOUND reads as gone (T7). Read, then offline or a
// failed read again: the receipt as last read, with when (T49).
// « Publier mon avis »: once the five aspects have a score, online, `createReview` under one key for
// every retry of the same review (T54); a changed score or text is another review, so another key.
// Its answer is the review, which replaces the form (F50). INVALID_REQUEST on `text` (a phone number
// in it, T13) keeps everything and says so under the field, « Publier mon avis » held until the words
// change; STATE_CONFLICT (reviewed meanwhile, or not reviewable) reads the purchase again and shows
// what it says; no answer keeps the key, so the next try publishes once, and holds the scores and the
// words as sent (handoff 4's part 5 F14) until an answer judges that key: the review may be published
// already, and words changed since would be lost to the STATE_CONFLICT their own key would meet.
// « Ton avis est enregistré » is announced once, when published here; each notice is said again at
// each try. Back to the receipt and in again, the scores, the words and an unanswered try are as they
// were left (keys.ts `reviewDraft`, memory only, T14).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { changeKept, retryable } from "../api/query.ts";
import type { Failure } from "../api/failures.ts";
import { paymentQuery } from "../api/payments.ts";
import { createReview, purchaseQuery, reviewBody, type Aspect, type MyPurchase, type Ratings } from "../api/receipt.ts";
import { tb } from "../copy/index.ts";
import { failureOf } from "../prefs/save.ts";
import { ReceiptPage, ReviewPage, type PurchaseRead } from "../screens/Receipt.tsx";
import { tooManyTitle } from "../screens/failures.ts";
import { useAnnounce } from "../ui/a11y.ts";
import { useServerNow } from "./CompareFlow.tsx";
import { refreshedOf } from "./pickupWords.ts";
import { receiptViewOf } from "./receiptWords.ts";
import { useHelpWithPayment } from "./theirCase.ts";

/** The answers that say what became of a try's key, so a review held as sent can change again: a refusal
 * of the review itself, or a limit, which the api answers only when the key published nothing (its lane's
 * promise of 14 December). The others (a session ended, an access refused, a purchase not there) are
 * answered whether or not the key did something: the review may be published. */
const JUDGED: readonly Failure["kind"][] = ["invalid", "stateConflict", "idempotencyMismatch", "rateLimited"];

/** « Mon avis » as it was left (keys.ts `reviewDraft`); `unanswered`: the try whose answer isn't known. */
type Draft = { ratings: Partial<Ratings>; text: string; unanswered: { key: string; body: string } | null };

const complete = (ratings: Partial<Ratings>): ratings is Ratings =>
  ratings.priceCompliance !== undefined &&
  ratings.accuracy !== undefined &&
  ratings.availability !== undefined &&
  ratings.service !== undefined &&
  ratings.collection !== undefined;

/** The purchase named by the address, as both pages read it; `withPayment`: a plan's payment beside it. */
function useMyPurchase(withPayment = false) {
  const send = useApi();
  const online = useOnline();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const purchaseId = typeof id === "string" ? id : "";
  const purchase = useQuery({
    queryKey: keys.purchase(purchaseId),
    queryFn: purchaseQuery(send, purchaseId),
    enabled: purchaseId !== "",
    refetchOnMount: "always",
  });
  const mine = purchase.data?.data ?? null;
  const now = useServerNow(mine?.serverTime, purchase.dataUpdatedAt, []);

  const paymentId = mine?.paymentId ?? "";
  const payment = useQuery({
    queryKey: keys.payment(paymentId),
    queryFn: paymentQuery(send, paymentId),
    enabled: withPayment && paymentId !== "",
    refetchOnMount: "always",
  });
  const paid = payment.data?.data ?? null;
  // Its sums are shown once its payment has said whether that money is real (T44).
  const waits = withPayment && paymentId !== "" && paid === null;
  const reads = withPayment && paymentId !== "" ? [purchase, payment] : [purchase];
  const offline = !online || reads.some((read) => read.fetchStatus === "paused");
  const unread =
    reads.some((read) => read.error !== null && read.fetchStatus !== "fetching") || (waits && payment.isSuccess);

  // Where a refund stands is said from a read of now alone (T41): one kept in memory may be hours old.
  const fresh = payment.error === null && payment.isFetchedAfterMount ? paid?.refunds : [];
  const receipt = mine ? receiptViewOf(mine, now, { fees: paid?.fees ?? 0, refunds: fresh ?? [] }) : null;
  const view = waits ? null : receipt;
  // Read, and NOT_FOUND (T7) or a purchase without a receipt (not handed over): nothing to show.
  const gone = purchaseId === "" || (purchase.data !== undefined && receipt === null);
  const retry = () => {
    void purchase.refetch();
    if (withPayment && paymentId !== "") void payment.refetch();
  };
  const read: PurchaseRead = {
    stopped: gone
      ? { kind: "gone" }
      : view
        ? null
        : offline
          ? { kind: "offline", onRetry: retry }
          : unread
            ? { kind: "failed", onRetry: retry }
            : { kind: "loading" },
    stale:
      view && mine && (offline || unread)
        ? {
            reason: offline ? "offline" : "failed",
            refreshedAt: refreshedOf(purchase.data?.at ?? mine.serverTime),
            onRetry: retry,
          }
        : null,
  };
  return { purchaseId, purchase, mine, view: gone ? null : view, read, paymentId, paid };
}

/** « Mon reçu ». */
export function ReceiptScreen() {
  const router = useRouter();
  const { purchaseId, mine, view, read, paymentId, paid } = useMyPurchase(true);
  const help = useHelpWithPayment(paymentId, paid);
  return (
    <ReceiptPage
      onBack={() => {
        if (router.canGoBack()) router.back();
        else if (mine) router.replace({ pathname: "/reservations/[id]", params: { id: mine.reservationId } });
        else router.replace("/moi/reservations");
      }}
      view={view}
      {...read}
      onReview={() => {
        router.push({ pathname: "/recu/[id]/avis", params: { id: purchaseId } });
      }}
      onHelp={() => {
        if (paymentId === "") router.push({ pathname: "/assistance/nouveau", params: { achat: purchaseId } });
        else help();
      }}
      onPayment={
        paymentId === ""
          ? null
          : () => {
              router.push({ pathname: "/paiements/[id]", params: { id: paymentId } });
            }
      }
      simulated={paid?.simulated ?? false}
    />
  );
}

/** « Mon avis »: the form, then the review given. */
export function ReviewScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const { purchaseId, purchase, mine, view, read } = useMyPurchase();
  const [kept] = useState(() => client.getQueryData<Draft>(keys.reviewDraft(purchaseId)) ?? null);
  const [ratings, setRatings] = useState<Partial<Ratings>>(kept?.ratings ?? {});
  const [text, setText] = useState(kept?.text ?? "");
  const [textError, setTextError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState<{ text: string; wait: boolean } | null>(
    kept?.unanswered ? { text: tb("receipt.review.unconfirmed"), wait: true } : null,
  );
  /** A try's answer is unknown: the review is held as sent (F14). */
  const [held, setHeld] = useState(Boolean(kept?.unanswered));
  const [busy, setBusy] = useState(false);
  /** Published from this screen: said once, not on opening a purchase already reviewed. */
  const [published, setPublished] = useState(false);
  const flying = useRef(false);
  const command = useCommand(kept?.unanswered ?? null);
  const keepDraft = (change: Partial<Draft>) => {
    client.setQueryData<Draft>(keys.reviewDraft(purchaseId), { ratings, text, unanswered: null, ...change });
  };
  /** An answer may come after sign-out emptied the memory: it changes a draft, it never writes one anew. */
  const settleDraft = (unanswered: Draft["unanswered"]) => {
    client.setQueryData<Draft>(keys.reviewDraft(purchaseId), (was) => was && { ...was, unanswered });
  };
  useAnnounce(published ? "published" : null, tb("receipt.review.savedTitle"));
  useAnnounce(notice ? `notice:${String(attempt)}` : null, notice?.text ?? "");

  async function publish() {
    if (flying.current || !online || !mine || !complete(ratings)) return;
    flying.current = true;
    setBusy(true);
    setNotice(null);
    setTextError(null);
    const draft = { ratings, text };
    // The key follows what is sent: the same review, spaces around its text aside, keeps its key.
    const body = JSON.stringify(reviewBody(draft));
    const sent = { key: command.key(body), body };
    // Left before the answer, the page opened again holds this try.
    keepDraft({ unanswered: sent });
    try {
      const answer = await createReview(send, sent.key, purchaseId, draft);
      command.settle();
      setHeld(false);
      client.removeQueries({ queryKey: keys.reviewDraft(purchaseId), exact: true });
      // The review replaces the form (F50): one review per purchase. A read on its way would put the
      // form back: it is cancelled first.
      await client.cancelQueries({ queryKey: keys.purchase(purchaseId), exact: true });
      setPublished(true);
      changeKept<MyPurchase | null>(client, keys.purchase(purchaseId), (was) =>
        was.data ? { ...was, data: { ...was.data, review: answer.data, reviewable: false } } : was,
      );
    } catch (error) {
      command.settle(error);
      const failure = failureOf(error);
      setAttempt((was) => was + 1);
      const lost = retryable(error);
      const still = JUDGED.includes(failure.kind) ? false : held || lost;
      setHeld(still);
      if (!still) settleDraft(null);
      if (failure.kind === "invalid" && failure.param === "text") setTextError(tb("receipt.review.phoneRefused"));
      else if (lost) setNotice({ text: tb("receipt.review.unconfirmed"), wait: true });
      else if (failure.kind === "rateLimited") setNotice({ text: tooManyTitle(failure.waitSeconds), wait: true });
      else if (failure.kind === "stateConflict" || failure.kind === "missing") {
        // Reviewed meanwhile (from another phone, or an earlier try whose answer was lost), or no longer
        // reviewable: the purchase as it is now says which.
        const read = await purchase.refetch();
        if (read.isError) setNotice({ text: tb("receipt.review.failed"), wait: false });
        else if (!read.data?.data?.review) setNotice({ text: tb("receipt.review.conflict"), wait: false });
      } else setNotice({ text: tb("receipt.review.failed"), wait: false });
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }

  return (
    <ReviewPage
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace({ pathname: "/recu/[id]", params: { id: purchaseId } });
      }}
      view={view}
      {...read}
      form={{
        ratings,
        onRate: (aspect: Aspect, score: number) => {
          if (held) return;
          const scores = { ...ratings, [aspect]: score };
          setRatings(scores);
          setNotice(null);
          keepDraft({ ratings: scores });
        },
        text,
        onText: (typed: string) => {
          if (held) return;
          setText(typed);
          setTextError(null);
          keepDraft({ text: typed });
        },
        textError,
        attempt,
        notice,
        held,
        busy,
        offline: !online,
        onPublish: () => {
          void publish();
        },
      }}
    />
  );
}
