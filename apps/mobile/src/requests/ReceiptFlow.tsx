// B24's flow (slice 8c; docs/plans/stage-2-app-receipt.md; src/screens/Receipt.tsx draws it).
// The purchase is read by its id when B24 opens (`getPurchase`, memory only, T14): its receipt, and its
// review once given, or the form while it may be reviewed. NOT_FOUND reads as gone (T7). Read, then
// offline or a failed read again: the receipt as last read, with when (T49).
// « Publier mon avis »: once the five aspects have a score, online, `createReview` under one key for
// every retry of the same review (T54); a changed score or text is another review, so another key.
// Its answer is the review, which replaces the form (F50). INVALID_REQUEST on `text` (a phone number
// in it, T13) keeps everything and says so under the field, « Publier mon avis » held until the words
// change; STATE_CONFLICT (reviewed meanwhile, or not reviewable) reads the purchase again and shows
// what it says; no answer keeps the key, so the next try publishes once, and holds the scores and the
// words as sent (handoff 4's part 5 F14) until an answer judges that key: the review may be published
// already, and words changed since would be lost to the STATE_CONFLICT their own key would meet.
// « Ton avis est enregistré » is announced once, when published here; each notice is said again at
// each try.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { retryable, type Fetched } from "../api/query.ts";
import type { Failure } from "../api/failures.ts";
import { createReview, purchaseQuery, reviewBody, type Aspect, type MyPurchase, type Ratings } from "../api/receipt.ts";
import { tb } from "../copy/index.ts";
import { failureOf } from "../prefs/save.ts";
import { ReceiptPage } from "../screens/Receipt.tsx";
import { tooManyTitle } from "../screens/failures.ts";
import { useAnnounce } from "../ui/a11y.ts";
import { useServerNow } from "./CompareFlow.tsx";
import { refreshedOf } from "./pickupWords.ts";
import { receiptViewOf } from "./receiptWords.ts";

/** The answers that say what became of a try's key, so a review held as sent can change again: a refusal
 * of the review itself, or a limit, which the api answers only when the key published nothing (its lane's
 * promise of 14 December). The others (a session ended, an access refused, a purchase not there) are
 * answered whether or not the key did something: the review may be published. */
const JUDGED: readonly Failure["kind"][] = ["invalid", "stateConflict", "idempotencyMismatch", "rateLimited"];

const complete = (ratings: Partial<Ratings>): ratings is Ratings =>
  ratings.priceCompliance !== undefined &&
  ratings.accuracy !== undefined &&
  ratings.availability !== undefined &&
  ratings.service !== undefined &&
  ratings.collection !== undefined;

export function ReceiptScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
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
  const offline = !online || purchase.fetchStatus === "paused";
  const unread = purchase.error !== null && purchase.fetchStatus !== "fetching";
  const now = useServerNow(mine?.serverTime, purchase.dataUpdatedAt, []);

  const [ratings, setRatings] = useState<Partial<Ratings>>({});
  const [text, setText] = useState("");
  const [textError, setTextError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState<{ text: string; wait: boolean } | null>(null);
  /** A try's answer is unknown: the review is held as sent (F14). */
  const [held, setHeld] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Published from this screen: said once, not on opening a purchase already reviewed. */
  const [published, setPublished] = useState(false);
  const flying = useRef(false);
  const command = useCommand();
  useAnnounce(published ? "published" : null, tb("receipt.review.savedTitle"));
  useAnnounce(notice ? `notice:${String(attempt)}` : null, notice?.text ?? "");

  async function publish() {
    if (flying.current || !online || !mine || !complete(ratings)) return;
    flying.current = true;
    setBusy(true);
    setNotice(null);
    setTextError(null);
    const draft = { ratings, text };
    try {
      // The key follows what is sent: the same review, spaces around its text aside, keeps its key.
      const answer = await createReview(send, command.key(JSON.stringify(reviewBody(draft))), purchaseId, draft);
      command.settle();
      setHeld(false);
      // The review replaces the form (F50): one review per purchase. A read on its way would put the
      // form back: it is cancelled first.
      await client.cancelQueries({ queryKey: keys.purchase(purchaseId), exact: true });
      setPublished(true);
      client.setQueryData<Fetched<MyPurchase | null>>(keys.purchase(purchaseId), (was) =>
        was?.data ? { ...was, data: { ...was.data, review: answer.data, reviewable: false } } : was,
      );
    } catch (error) {
      command.settle(error);
      const failure = failureOf(error);
      setAttempt((was) => was + 1);
      const lost = retryable(error);
      setHeld((was) => (JUDGED.includes(failure.kind) ? false : was || lost));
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

  const back = () => {
    if (router.canGoBack()) router.back();
    else if (mine) router.replace({ pathname: "/reservations/[id]", params: { id: mine.reservationId } });
    else router.replace("/moi/reservations");
  };

  const view = mine ? receiptViewOf(mine, now) : null;
  // Read, and NOT_FOUND (T7) or a purchase without a receipt (not handed over): nothing to show.
  const gone = purchaseId === "" || (purchase.data !== undefined && view === null);
  return (
    <ReceiptPage
      onBack={back}
      view={gone ? null : view}
      stopped={
        gone
          ? { kind: "gone" }
          : view
            ? null
            : offline
              ? {
                  kind: "offline",
                  onRetry: () => {
                    void purchase.refetch();
                  },
                }
              : unread
                ? {
                    kind: "failed",
                    onRetry: () => {
                      void purchase.refetch();
                    },
                  }
                : { kind: "loading" }
      }
      stale={
        view && mine && (offline || unread)
          ? {
              reason: offline ? "offline" : "failed",
              refreshedAt: refreshedOf(purchase.data?.at ?? mine.serverTime),
              onRetry: () => {
                void purchase.refetch();
              },
            }
          : null
      }
      onHelp={() => {
        router.push({ pathname: "/assistance/nouveau", params: { achat: purchaseId } });
      }}
      form={{
        ratings,
        onRate: (aspect: Aspect, score: number) => {
          if (held) return;
          setRatings((was) => ({ ...was, [aspect]: score }));
          setNotice(null);
        },
        text,
        onText: (typed: string) => {
          if (held) return;
          setText(typed);
          setTextError(null);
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
