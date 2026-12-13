// "Modifier ma recherche" (docs/plans/stage-2-app-requests.md, part 4f; src/screens/Edit.tsx and
// B06's form draw it): a published request's terms in B06's form, then "Vérifie tes modifications",
// then "Ta recherche est modifiée", on one screen.
// - The form opens on the request as last read, its product and schema read again (T64). The first
//   change fixes what the edit is about: that request, at that version. `If-Match` sends that
//   version, so an edit never replaces a change made on another phone meanwhile (spec §4).
// - Only what the buyer changed goes (src/requests/edit.ts): an edit is material, a new revision
//   whose offers wait for their shop (T26), only when a material field changed. The budget goes
//   only when changed, and only in the edit's body (T8).
// - The edit lives in memory while this screen is open: the request as published stays its source,
//   and leaving with changes asks first.
// - The operation takes no idempotency key. A try with no answer is held as it was sent, and the form
//   stays shut while it is: "Réessayer" sends that same edit at the same version, and a
//   VERSION_CONFLICT then reads the request again, which says whether the try went through (it holds
//   every field sent) or the request changed. Leaving then reads the request again too.
// - The answer replaces the request in memory (never on the phone's storage: it holds the budget,
//   T8) and Recherches is read again (src/requests/ManageFlow.tsx `keepAnswer`).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { BackHandler } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import { editIntent, intentQuery, stateNow } from "../api/intents.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { retryable } from "../api/query.ts";
import { categorySchemaQuery, composeEntryQuery } from "../api/requests.ts";
import type { IntentBody, IntentChangeBody } from "../api/shapes.ts";
import { tb } from "../copy/index.ts";
import { failureOf } from "../prefs/save.ts";
import { ComposeForm, ComposeWaiting, type ComposeStopped, type PhotoState } from "../screens/Compose.tsx";
import { EditBlocked, EditDoneScreen, EditLeave, EditReview, type EditDone, type EditStop } from "../screens/Edit.tsx";
import { noticeWords } from "../screens/Manage.tsx";
import { RequestWaiting, type RequestStopped } from "../screens/Request.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { seemsToHoldContact } from "./contact.ts";
import { changeOf, droppedOf, holds, isEmpty, lowersBudget, termsOfIntent } from "./edit.ts";
import { keepAnswer } from "./ManageFlow.tsx";
import { useReferencePhoto } from "./photo.ts";
import { neededOf, openOf, problemsOf, requirementsOf, type Problem, type Terms } from "./terms.ts";

/** A read that stopped: offline when the phone said so or the request couldn't leave it. */
const offline = (query: { error: unknown; fetchStatus: string }) =>
  query.fetchStatus === "paused" || (query.error !== null && failureOf(query.error).kind === "offline");

/** The way a refused edit is said. */
function stopOf(error: unknown): EditStop {
  const failure = failureOf(error);
  if (failure.kind === "versionConflict" || failure.kind === "stateConflict" || failure.kind === "missing")
    return { kind: "changed" };
  if (failure.kind === "rateLimited") return { kind: "rateLimited", wait: failure.waitSeconds };
  if (failure.kind === "rule" && failure.code === "NO_ELIGIBLE_BRANCH") return { kind: "none" };
  if (failure.kind === "rule" && failure.code === "INTENT_EXPIRED") return { kind: "expired" };
  if (failure.kind === "rule" && failure.code === "MEDIA_NOT_READY") return { kind: "photo" };
  if (failure.kind === "invalid" && failure.param === "version") return { kind: "productMoved" };
  return { kind: "failed" };
}

/** A stop's words for a screen reader. */
function stopWords(stop: EditStop): string {
  if (stop.kind === "rateLimited") {
    const words = noticeWords(stop);
    return `${words.title}. ${words.body}`;
  }
  if (stop.kind === "productMoved") return `${tb("edit.failedTitle")}. ${tb("edit.productMoved")}`;
  return `${tb(`edit.${stop.kind}Title`)}. ${tb(`edit.${stop.kind}Body`)}`;
}

type Step = "form" | "review" | "done";

/** A try with no answer: the edit as it was sent. */
type Held = { change: IntentChangeBody };

/** B08 · Modifier ma recherche. */
export function EditScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const intentId = typeof id === "string" ? id : "";

  const intent = useQuery({
    queryKey: keys.intent(intentId),
    queryFn: intentQuery(send, intentId),
    enabled: intentId !== "",
  });
  // What the edit is about: the request at the version the first change was made on; before any
  // change, the request as last read.
  const [edit, setEdit] = useState<{ opened: IntentBody; terms: Terms } | null>(null);
  const found = intent.data?.data;
  const opened = edit?.opened ?? found ?? null;
  const entryId = opened?.product.entry_id ?? "";
  const entry = useQuery({
    queryKey: keys.composeEntry(entryId),
    queryFn: composeEntryQuery(send, entryId),
    enabled: entryId !== "",
  });
  const product = entry.data?.data;
  const schema = useQuery({
    queryKey: keys.categorySchema(product?.categoryId ?? ""),
    queryFn: categorySchemaQuery(send, product?.categoryId ?? ""),
    enabled: Boolean(product),
  });
  const attributes = schema.data?.data;
  const open = product && attributes ? openOf(product, attributes) : [];
  const needed = product ? neededOf(product) : [];
  const base = opened && product && attributes ? termsOfIntent(opened, product, open) : null;
  const terms = edit?.terms ?? base;
  const change =
    opened && product && attributes && base && terms
      ? changeOf(product, attributes, base, terms, opened.product.version)
      : null;
  const changed = change !== null && !isEmpty(change);

  const [step, setStep] = useState<Step>("form");
  const [problems, setProblems] = useState<readonly Problem[]>([]);
  const [tried, setTried] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // "Tu n’as rien modifié.", said at each press that found nothing changed.
  const [nothing, setNothing] = useState(0);
  const [leaving, setLeaving] = useState(false);
  // Each time the question opens, for a screen reader.
  const [leaves, setLeaves] = useState(0);
  const [stop, setStop] = useState<{ stop: EditStop; turn: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<EditDone | null>(null);
  const reference = useReferencePhoto();
  const sending = useRef(false);
  const held = useRef<Held | null>(null);
  // The held try's edit, for the review to show what goes again.
  const [holding, setHolding] = useState<IntentChangeBody | null>(null);
  const hold = (next: Held | null) => {
    held.current = next;
    setHolding(next?.change ?? null);
  };
  const turn = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const say = (next: EditStop | null) => {
    turn.current += 1;
    setStop(next ? { stop: next, turn: turn.current } : null);
  };
  useAnnounce(stop ? `${stop.stop.kind}:${String(stop.turn)}` : null, stop ? stopWords(stop.stop) : "");
  useAnnounce(nothing > 0 ? `nothing:${String(nothing)}` : null, tb("edit.nothing"));
  useAnnounce(step === "review" ? `review:${String(attempt)}` : null, tb("edit.reviewTitle"));
  useAnnounce(leaving ? `leave:${String(leaves)}` : null, tb("edit.leaveTitle"));
  useAnnounce(step === "done" && done ? `done:${String(done.revision)}` : null, tb("edit.doneTitle"));

  // The terms as last changed, which a photo arriving later builds on.
  const termsNow = useRef<Terms | null>(terms);
  useEffect(() => {
    termsNow.current = terms;
  });
  const update = (next: Terms) => {
    if (!opened) return;
    const was = termsNow.current;
    const typed = was && next.budget !== was.budget ? { ...next, budgetFor: next.quantity } : next;
    termsNow.current = typed;
    setEdit((now) => ({ opened: now?.opened ?? opened, terms: typed }));
    setNothing(0);
    if (tried) setProblems(problemsOf(typed, open, needed));
  };
  // A photo arriving later goes through the screen as it is then, not as it was when picked.
  const updateNow = useRef(update);
  useEffect(() => {
    updateNow.current = update;
  });
  const photoReady = (uploadId: string) => {
    const now = termsNow.current;
    if (now) updateNow.current({ ...now, photoId: uploadId });
  };
  // A photo on its way is a change too.
  const pending = reference.photo?.kind === "sending" || reference.photo?.kind === "checking";
  const unsaved = changed || pending;
  // The request moved on: nothing more to send.
  const ended = stop?.stop.kind === "changed" || stop?.stop.kind === "expired";

  const see = () => {
    // A try still held may have gone through: the request and the list are read again.
    if (held.current) {
      hold(null);
      void client.invalidateQueries({ queryKey: keys.intent(intentId) });
      void client.invalidateQueries({ queryKey: keys.myIntents() });
    }
    if (router.canGoBack()) router.back();
    else router.navigate({ pathname: "/recherches/[id]", params: { id: intentId } });
  };
  const askLeave = () => {
    setLeaving(true);
    setLeaves((was) => was + 1);
  };
  const leave = () => {
    if (step === "form" && unsaved) askLeave();
    else see();
  };
  // From the review: back to the form, or to the request once a try is held or the request moved on.
  const back = () => {
    if (busy) return;
    if (holding || ended) see();
    else setStep("form");
  };

  // Android's Back: the question closes, the review goes back to the form, the form asks before
  // dropping changes.
  const backRef = useRef<() => boolean>(() => false);
  useEffect(() => {
    backRef.current = () => {
      if (busy) return true;
      if (leaving) {
        setLeaving(false);
        return true;
      }
      if (step === "review") {
        back();
        return true;
      }
      if (step === "form" && unsaved) {
        askLeave();
        return true;
      }
      return false;
    };
  });
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => backRef.current());
    return () => {
      sub.remove();
    };
  }, []);
  // iOS's swipe back would drop the edit: only once nothing would be lost.
  const options = <Stack.Screen options={{ gestureEnabled: step === "done" || (step === "form" && !unsaved) }} />;

  const save = async () => {
    const wasHeld = held.current;
    // A try with no answer goes again exactly as it was sent.
    const sent = wasHeld?.change ?? change;
    if (sending.current || !opened || !sent || isEmpty(sent)) return;
    if (!online) {
      say({ kind: wasHeld ? "lost" : "offline" });
      return;
    }
    sending.current = true;
    setBusy(true);
    say(null);
    try {
      const answer = await editIntent(send, opened.id, opened.version, sent);
      hold(null);
      await keepAnswer(client, { data: answer.data.intent, at: answer.at });
      if (!mounted.current) return;
      setDone({
        revision: answer.data.intent.revision,
        material: answer.data.material,
        offers: opened.offers_received,
        reconfirm: answer.data.reconfirm_offer_ids.length,
        withdrawn: answer.data.withdrawn_offer_ids.length,
        known: true,
      });
      setStep("done");
    } catch (error) {
      if (retryable(error)) {
        hold({ change: sent });
        if (mounted.current) say({ kind: "lost" });
        return;
      }
      const refused = stopOf(error);
      // A try whose answer never came may have gone through: the request read again says. A read
      // already out may have left before the try, so it's dropped first.
      if (wasHeld && failureOf(error).kind === "versionConflict") {
        await client.cancelQueries({ queryKey: keys.intent(opened.id) });
        const read = await client
          .query({
            queryKey: keys.intent(opened.id),
            queryFn: intentQuery(send, opened.id),
            networkMode: "always",
            retry: false,
            staleTime: 0,
          })
          .catch(() => undefined);
        if (!read) {
          // Still no way to tell: the try stays held.
          if (mounted.current) say({ kind: "lost" });
          return;
        }
        hold(null);
        void client.invalidateQueries({ queryKey: keys.myIntents() });
        if (!mounted.current) return;
        if (read.data && holds(read.data, wasHeld.change, opened)) {
          setDone({
            revision: read.data.revision,
            material: read.data.revision > opened.revision,
            offers: opened.offers_received,
            reconfirm: 0,
            withdrawn: 0,
            known: false,
          });
          setStep("done");
          return;
        }
        say({ kind: "changed" });
        return;
      }
      // Too many tries: this one wasn't read, so a held try stays held.
      if (refused.kind !== "rateLimited") hold(null);
      if (refused.kind === "changed" || refused.kind === "expired")
        void client.invalidateQueries({ queryKey: keys.intent(opened.id) });
      if (refused.kind === "productMoved") void client.invalidateQueries({ queryKey: keys.composeEntry(entryId) });
      if (mounted.current) say(refused);
    } finally {
      sending.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  // Waiting for the request, then its product and schema.
  if (intentId === "" || found === null || (!found && !edit)) {
    const stopped: RequestStopped =
      intentId === "" || found === null
        ? { kind: "gone" }
        : offline(intent)
          ? { kind: "offline" }
          : intent.error && intent.fetchStatus !== "fetching"
            ? { kind: "failed" }
            : { kind: "loading" };
    return (
      <>
        {options}
        <RequestWaiting onBack={see} stopped={stopped} onRetry={() => void intent.refetch()} />
      </>
    );
  }
  if (!opened) return null;
  if (step === "done" && done)
    return (
      <>
        {options}
        <EditDoneScreen done={done} onSee={see} />
      </>
    );
  const state = stateNow({ state: opened.state, expiresAt: opened.expires_at }, opened.server_time);
  if (state !== "active" && !edit)
    return (
      <>
        {options}
        <EditBlocked expired={state === "expired"} onSee={see} />
      </>
    );
  if (!product || !attributes || !base || !terms || !change) {
    const gone = entry.data?.data === null;
    const stoppedRead = (query: typeof entry | typeof schema) =>
      query.error !== null && query.fetchStatus !== "fetching";
    const stopped: ComposeStopped = gone
      ? { kind: "gone" }
      : offline(entry) || (product && offline(schema))
        ? { kind: "offline" }
        : stoppedRead(entry) || (product && stoppedRead(schema))
          ? { kind: "failed" }
          : { kind: "loading" };
    return (
      <>
        {options}
        <ComposeWaiting
          edit
          onBack={see}
          stopped={stopped}
          onRetry={() => void (product ? schema.refetch() : entry.refetch())}
          onChangeProduct={see}
        />
      </>
    );
  }
  if (leaving)
    return (
      <>
        {options}
        <EditLeave
          onDrop={() => {
            setLeaving(false);
            see();
          }}
          onStay={() => {
            setLeaving(false);
          }}
        />
      </>
    );
  // While a try is held, the review shows what goes again.
  const shown = holding ?? change;
  if (step === "review")
    return (
      <>
        {options}
        <EditReview
          onBack={back}
          product={product}
          schema={attributes}
          base={base}
          terms={terms}
          change={shown}
          dropped={droppedOf(opened, requirementsOf(product, attributes, base), shown.requirements)}
          offers={opened.offers_received}
          held={holding !== null}
          contact={shown.description !== undefined && seemsToHoldContact(shown.description)}
          lower={lowersBudget(shown, base)}
          stop={stop?.stop ?? null}
          busy={busy}
          onSave={() => void save()}
          onRetry={() => void save()}
          onSee={see}
        />
      </>
    );

  const shownPhoto: PhotoState = reference.photo ?? (terms.photoId === null ? { kind: "none" } : { kind: "sent" });
  return (
    <>
      {options}
      <ComposeForm
        edit={{ nothing: nothing > 0 }}
        onBack={leave}
        product={product}
        open={open}
        terms={terms}
        onTerms={update}
        needed={needed}
        problems={problems}
        attempt={attempt}
        photo={shownPhoto}
        onPhoto={(source) => {
          reference.pick(source, photoReady);
        }}
        onRetryPhoto={() => {
          reference.retry(photoReady);
        }}
        onRemovePhoto={() => {
          reference.remove();
          update({ ...terms, photoId: null });
        }}
        onChangeProduct={() => undefined}
        onNext={() => {
          const found = problemsOf(terms, open, needed);
          setTried(true);
          setProblems(found);
          setAttempt((was) => was + 1);
          if (found.length > 0) return;
          if (!changed) {
            setNothing((was) => was + 1);
            return;
          }
          // A stop said about an earlier edit doesn't speak of this one.
          if (!holding) say(null);
          setStep("review");
        }}
      />
    </>
  );
}
