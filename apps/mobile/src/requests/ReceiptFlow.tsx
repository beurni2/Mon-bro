// B24's flow (slice 8c; docs/plans/stage-2-app-receipt.md; src/screens/Receipt.tsx draws it).
// The purchase is read by its id when B24 opens (`getPurchase`, memory only, T14): its receipt, and its
// review once given, or the form while it may be reviewed. NOT_FOUND reads as gone (T7). Read, then
// offline or a failed read again: the receipt as last read, with when (T49).
// « Publier mon avis »: once the five aspects have a score, online, `createReview` under one key for
// every retry of the same review (T54); a changed score or text is another review, so another key.
// Its answer is the review, which replaces the form (F50). INVALID_REQUEST on `text` (a phone number
// in it, T13) keeps everything and says so under the field; STATE_CONFLICT (reviewed meanwhile, or
// not reviewable) reads the purchase again and shows what it says; no answer keeps the key, so the next
// try publishes once. « Ton avis est enregistré » is announced once, when published here.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import type { Fetched } from "../api/query.ts";
import { createReview, purchaseQuery, reviewBody, type Aspect, type MyPurchase, type Ratings } from "../api/receipt.ts";
import { tb } from "../copy/index.ts";
import { failureOf } from "../prefs/save.ts";
import { ReceiptPage } from "../screens/Receipt.tsx";
import { tooManyTitle } from "../screens/failures.ts";
import { useAnnounce } from "../ui/a11y.ts";
import { useServerNow } from "./CompareFlow.tsx";
import { refreshedOf } from "./pickupWords.ts";
import { receiptViewOf } from "./receiptWords.ts";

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
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Published from this screen: said once, not on opening a purchase already reviewed. */
  const [published, setPublished] = useState(false);
  const flying = useRef(false);
  const command = useCommand();
  useAnnounce(published ? "published" : null, tb("receipt.review.savedTitle"));
  useAnnounce(notice ? `notice:${notice}` : null, notice ?? "");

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
      if (failure.kind === "invalid" && failure.param === "text") setTextError(tb("receipt.review.phoneRefused"));
      else if (failure.kind === "offline" || failure.kind === "unavailable")
        setNotice(tb("receipt.review.unconfirmed"));
      else if (failure.kind === "rateLimited") setNotice(tooManyTitle(failure.waitSeconds));
      else if (failure.kind === "stateConflict" || failure.kind === "missing") {
        // Reviewed meanwhile (from another phone, or an earlier try whose answer was lost), or no longer
        // reviewable: the purchase as it is now says which.
        const read = await purchase.refetch();
        if (read.isError) setNotice(tb("receipt.review.failed"));
        else if (!read.data?.data?.review) setNotice(tb("receipt.review.conflict"));
      } else setNotice(tb("receipt.review.failed"));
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
              ? { kind: "offline" }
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
          ? { reason: offline ? "offline" : "failed", refreshedAt: refreshedOf(purchase.data?.at ?? mine.serverTime) }
          : null
      }
      form={{
        ratings,
        onRate: (aspect: Aspect, score: number) => {
          setRatings((was) => ({ ...was, [aspect]: score }));
          setNotice(null);
        },
        text,
        onText: (typed: string) => {
          setText(typed);
          setTextError(null);
        },
        textError,
        attempt,
        notice,
        busy,
        offline: !online,
        onPublish: () => {
          void publish();
        },
      }}
    />
  );
}
