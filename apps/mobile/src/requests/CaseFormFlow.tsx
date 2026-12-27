// « Signaler un problème » (B30 / Joindre une preuve and Envoi à reprendre, F51 and F52;
// docs/plans/stage-2-app-support.md; src/screens/Support.tsx draws them), about the reservation, the
// purchase or the payment its route names (`?reservation=` from « Ma réservation », `?achat=` from B24,
// `?paiement=` from B28); and « Contacter l’assistance » (part 10b), about a request (`?recherche=`, from
// B08 / Retirée) or nothing in particular (no name, from Moi's « Assistance »), for a signed-in buyer.
// What it's about is read again when it opens, and the buyer's cases with it: one that stands in its way
// leads there (« Suivre mon dossier »), and a reservation that ended says so. Neither is said while an
// answer is unknown: the case that stands may be the one that try opened.
// The photo goes to the server as soon as it's picked (T14, T15), and « Envoyer mon dossier » never
// waits for it: a pickup's case stops the handover from the moment it opens (spec §14), so a slow photo
// at the counter must not delay it. A photo ready by then goes with the case; one still on its way, or
// that failed, is added to the open case alone, under its own key (F52), the case opened once. Leaving
// before it's there lets it go (src/requests/photo.ts), so the case's page is told (`Sent`).
// One key for every try of the same case (T54): an answer that doesn't come back holds the text and the
// photo as sent, so « Envoyer mon dossier » sends the same command. STATE_CONFLICT reads the cases and
// the reservation again, and the screen says which it was. About nothing in particular, no case that
// stands stops a second one: the try is kept in memory from the moment it goes until its answer, so the
// form opened again holds it still, under its own key, and the case is opened once.
// About a payment (docs/plans/stage-4-app-payment-help.md), the server says what may be wrong with it now
// and which case it leads to: beside one about something else, it still takes the shop's problems (FQ130). The
// buyer chooses first, unless there's one thing to say; a problem the server no longer takes is chosen again,
// what was written kept, or leads to the case that stands.
// What was written, and the photo the server has, stay in memory until it's sent (F51's « garder le
// brouillon »), never on the phone's storage.
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, BackHandler } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import type { Failure } from "../api/failures.ts";
import { intentQuery } from "../api/intents.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { holdsHandover, paymentQuery, type PaymentProblem, type TheirPayment } from "../api/payments.ts";
import { retryable } from "../api/query.ts";
import { purchaseQuery } from "../api/receipt.ts";
import { reservationQuery } from "../api/reservations.ts";
import {
  addToCase,
  myCasesQuery,
  openCase,
  standingCase,
  type CaseAbout,
  type CaseReport,
  type OwnCase,
} from "../api/support.ts";
import { tb } from "../copy/index.ts";
import { failureOf } from "../prefs/save.ts";
import type { PhotoState } from "../screens/Compose.tsx";
import { CaseForm, PhotoPending, type SendNotice } from "../screens/Support.tsx";
import { tooManyTitle } from "../screens/failures.ts";
import { useHere } from "../session/here.ts";
import { useSession } from "../session/SessionProvider.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { useServerNow } from "./CompareFlow.tsx";
import { useEvidence } from "./evidence.ts";
import { stateAt } from "./reservationWords.ts";
import {
  caseViewOf,
  intentAbout,
  openedOnOf,
  paymentAbout,
  problemChoices,
  purchaseAbout,
  reservationAbout,
} from "./supportWords.ts";

/** What was written about one subject, or none, and not sent (keys.ts `caseDraft`); `tried` once a
 * try's answer was lost: a case that stands then holds these words already. `unanswered`: about nothing in
 * particular, the try that went and whose answer isn't known, with its key. */
type Draft = {
  text: string;
  uploadId: string | null;
  tried: boolean;
  problem?: PaymentProblem | null;
  unanswered?: (CaseReport & { key: string }) | null;
};

/** What a try's key goes with (T54). */
const bodyOf = ({ problem, statement, photoId }: CaseReport) => JSON.stringify([problem, statement, photoId]);

/** What the case's page is told by its route (`?envoye=`): the case is open; its photo has joined it since;
 * or the buyer left before its photo was there. */
export type Sent = "1" | "photo" | "sans-photo";

/** The refusals that say a try's key did nothing, so what it sent may change again: the api looks for the
 * key's own answer before it judges anything (T54), so a subject, a case or a photo that isn't there, or
 * isn't ready, was refused by a try that did nothing either. (src/requests/ReceiptFlow.tsx keeps a purchase
 * that isn't there out of its list.) */
export const JUDGED: readonly Failure["kind"][] = [
  "invalid",
  "missing",
  "rule",
  "stateConflict",
  "idempotencyMismatch",
  "rateLimited",
];

/** Whether a refusal names the photo: not there any more, or not one of the buyer's. */
export const photoRefused = (failure: Failure): boolean =>
  (failure.kind === "missing" || failure.kind === "invalid") &&
  failure.param !== null &&
  failure.param.startsWith("photo_upload_ids");

/** What became of a send that didn't succeed, in the notice before its button. `held`: an earlier try's
 * answer is unknown, and only a refusal that judged this one (`JUDGED`) settles it. */
export function noticeOf(error: unknown, held: boolean): SendNotice {
  const failure = failureOf(error);
  if (retryable(error) || (held && !JUDGED.includes(failure.kind)))
    return { text: tb("support.unconfirmed"), wait: true };
  if (failure.kind === "rateLimited") return { text: tooManyTitle(failure.waitSeconds), wait: true };
  if (failure.kind === "rule" && failure.code === "MEDIA_NOT_READY")
    return { text: tb("compose.photoErrors.slow"), wait: true };
  return { text: tb("support.notSent"), wait: false };
}

/** The case that stands in the way of a payment's `problem` (null: not said yet): the payment's own, unless the server
 * still takes that problem beside it (FQ130). */
const caseBefore = ({ caseId, problems }: TheirPayment, problem: PaymentProblem | null): string | null =>
  (problem === null ? problems.length > 0 : problems.includes(problem)) ? null : caseId;

/** « Signaler un problème avec la boutique », beside a case about something else (FQ130): the form opens on nothing
 * chosen. What a lost try kept was about that something else, and goes; words that were never sent stay. */
export function startAnother(client: QueryClient, paymentId: string, problems: readonly PaymentProblem[]) {
  const queryKey = keys.caseDraft(paymentId);
  const was = client.getQueryData<Draft>(queryKey);
  if (!was?.problem || problems.includes(was.problem)) return;
  if (was.tried) client.removeQueries({ queryKey, exact: true });
  else client.setQueryData<Draft>(queryKey, { ...was, problem: null });
}

export function CaseFormScreen() {
  const { reservation, achat, paiement, recherche } = useLocalSearchParams<{
    reservation?: string;
    achat?: string;
    paiement?: string;
    recherche?: string;
  }>();
  const { session } = useSession();
  const about: CaseAbout =
    typeof achat === "string"
      ? { type: "purchase", id: achat }
      : typeof paiement === "string"
        ? { type: "payment", id: paiement }
        : typeof recherche === "string"
          ? { type: "intent", id: recherche }
          : typeof reservation === "string"
            ? { type: "reservation", id: reservation }
            : { type: "none", id: "" };
  // A case is a signed-in buyer's: a guest who follows a link here goes to Moi, whatever it's about.
  if (session.status !== "signedIn") return session.status === "loading" ? null : <Redirect href="/moi" />;
  return <CaseFormOf key={`${about.type} ${about.id}`} about={about} />;
}

function CaseFormOf({ about }: { about: CaseAbout }) {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const isPickup = about.type === "reservation";
  const isPayment = about.type === "payment";
  const reservation = useQuery({
    queryKey: keys.reservation(about.id),
    queryFn: reservationQuery(send, about.id),
    enabled: isPickup && about.id !== "",
    refetchOnMount: "always",
  });
  const purchase = useQuery({
    queryKey: keys.purchase(about.id),
    queryFn: purchaseQuery(send, about.id),
    enabled: about.type === "purchase" && about.id !== "",
    refetchOnMount: "always",
  });
  const payment = useQuery({
    queryKey: keys.payment(about.id),
    queryFn: paymentQuery(send, about.id),
    enabled: isPayment && about.id !== "",
    refetchOnMount: "always",
  });
  const request = useQuery({
    queryKey: keys.intent(about.id),
    queryFn: intentQuery(send, about.id),
    enabled: about.type === "intent" && about.id !== "",
    refetchOnMount: "always",
  });
  const cases = useQuery({ queryKey: keys.supportCases(), queryFn: myCasesQuery(send), refetchOnMount: "always" });
  const read = isPickup ? reservation : about.type === "purchase" ? purchase : isPayment ? payment : request;
  const theirs = reservation.data?.data ?? null;
  const bought = purchase.data?.data ?? null;
  const paid = payment.data?.data ?? null;
  const asked = request.data?.data ?? null;

  const draft = client.getQueryData<Draft>(keys.caseDraft(about.id));
  /** An earlier visit's try with no answer: held again, under the same notice and the same key. */
  const [kept] = useState(() => draft?.unanswered ?? null);
  const [text, setText] = useState(draft?.text ?? "");
  const [chosen, setChosen] = useState(draft?.problem ?? null);
  const [notice, setNotice] = useState<SendNotice | null>(
    kept ? { text: tb("support.unconfirmed"), wait: true } : null,
  );
  const [tries, setTries] = useState(0);
  /** A try's answer is unknown: what it sent is held, and sent again as it was. */
  const [held, setHeld] = useState<CaseReport | null>(kept);
  const [busy, setBusy] = useState(false);
  /** The case, open, while its photo isn't there yet (F52), and when its answer came. */
  const [opened, setOpened] = useState<OwnCase | null>(null);
  const [openedAt, setOpenedAt] = useState(0);
  // The server's time as what it's about says it, or, about nothing in particular, the case's own answer.
  const asRead = (theirs ?? bought ?? paid)?.serverTime ?? asked?.server_time;
  const now = useServerNow(
    asRead ?? opened?.serverTime,
    asRead === undefined ? openedAt : read.dataUpdatedAt,
    theirs ? [theirs.deadline] : [],
  );
  const [adding, setAdding] = useState<"no" | "busy" | "failed">("no");
  const flying = useRef(false);
  const command = useCommand(kept && { key: kept.key, body: bodyOf(kept) });
  const photoCommand = useCommand();
  const here = useHere();

  const keepDraft = (change: Partial<Draft>) => {
    client.setQueryData<Draft>(keys.caseDraft(about.id), (was) => ({
      ...(was ?? { text, uploadId: null, tried: false }),
      ...change,
    }));
  };
  /** The draft changed by an answer that may come after leaving: never written anew, so nothing comes back
   * into the memory that signing out emptied (T14). */
  const amendDraft = (change: (was: Draft) => Partial<Draft>) => {
    client.setQueryData<Draft>(keys.caseDraft(about.id), (was) => was && { ...was, ...change(was) });
  };
  const evidence = useEvidence(draft?.uploadId ?? null, (uploadId) => {
    if (opened === null) keepDraft({ uploadId });
  });
  // What a send's answer, or a photo's, finds when it comes back: the photo as it is then.
  const latest = useRef({ evidence });
  useEffect(() => {
    latest.current = { evidence };
  });
  useAnnounce(notice ? `notice:${String(tries)}` : null, notice?.text ?? "");
  useAnnounce(opened ? "opened" : null, tb("support.savedTitle"));

  const see = (caseId: string, sent: Sent | null) => {
    router.replace({ pathname: "/assistance/[id]", params: { id: caseId, ...(sent ? { envoye: sent } : {}) } });
  };

  /** An answer's case: kept for its page while this screen is there, read again by that page otherwise. */
  const keep = (one: { data: OwnCase; at: string | null }, still: boolean) => {
    if (still) client.setQueryData(keys.supportCase(one.data.id), one);
    else void client.invalidateQueries({ queryKey: keys.supportCase(one.data.id), exact: true });
    void client.invalidateQueries({ queryKey: keys.supportCases() });
  };

  // What was sent stays among them until its answer is known. One thing to say isn't a choice.
  const sentAs = held?.problem ?? null;
  const taken = paid?.problems ?? [];
  const problems = sentAs === null || taken.includes(sentAs) ? taken : [sentAs, ...taken];
  const problem =
    held?.problem ?? (problems.length === 1 ? (problems[0] ?? null) : (problems.find((one) => one === chosen) ?? null));

  async function sendCase() {
    const report: CaseReport = held ?? { problem, statement: text.trim(), photoId: evidence.uploadId };
    const { photoId } = report;
    if (flying.current || !online || opened || report.statement === "") return;
    flying.current = true;
    setBusy(true);
    setNotice(null);
    const still = here();
    const key = command.key(bodyOf(report));
    // One thing to say wasn't chosen: what was said is kept as if it were, for what becomes of this try.
    if (report.problem !== null) {
      setChosen(report.problem);
      keepDraft({ problem: report.problem });
    }
    if (about.type === "none") keepDraft({ text: report.statement, unanswered: { key, ...report } });
    try {
      const answer = await openCase(send, key, about, report);
      command.settle();
      keep(answer, still());
      client.removeQueries({ queryKey: keys.caseDraft(about.id), exact: true });
      // A pickup's case holds it from now: the reservation and the buyer's list read it again.
      if (isPickup) {
        void client.invalidateQueries({ queryKey: keys.reservation(about.id) });
        void client.invalidateQueries({ queryKey: keys.myReservations() });
      } else if (about.type === "purchase") void client.invalidateQueries({ queryKey: keys.purchase(about.id) });
      // The payment leads to its case from now, and what it paid for may be held by it.
      else if (isPayment) {
        void client.invalidateQueries({ queryKey: keys.payment(about.id) });
        void client.invalidateQueries({ queryKey: keys.reservations() });
        void client.invalidateQueries({ queryKey: keys.myReservations() });
      }
      if (!still()) return;
      // The photo as it is now: gone with the case, or still to add to it (F52).
      const { photo, uploadId } = latest.current.evidence;
      const late = uploadId !== null && uploadId !== photoId;
      if (late || photo.kind === "sending" || photo.kind === "failed" || photo.kind === "checking") {
        setOpened(answer.data);
        setOpenedAt(Date.now());
      } else see(answer.data.id, "1");
    } catch (error) {
      const failure = failureOf(error);
      // A refusal that judged nothing leaves a lost try as unknown as it was: its key stays (T54).
      if (held === null || JUDGED.includes(failure.kind)) command.settle(error);
      setTries((was) => was + 1);
      if (JUDGED.includes(failure.kind)) {
        // The held try did nothing either: its words are in no case.
        if (held && still()) keepDraft({ tried: false });
        setHeld(null);
        // Nor is it held for the form opened again.
        amendDraft((was) => (was.unanswered?.key === key ? { unanswered: null } : {}));
      } else if (retryable(error)) {
        setHeld(report);
        if (still()) keepDraft({ tried: true });
      }
      if (photoRefused(failure)) {
        if (still()) evidence.lapse();
        else amendDraft((was) => (was.uploadId === photoId ? { uploadId: null } : {}));
      } else if (about.type !== "none" && (failure.kind === "stateConflict" || failure.kind === "missing")) {
        // A case stands already, or the reservation ended meanwhile: read again, the screen says which.
        const [again, list] = await Promise.all([read.refetch(), cases.refetch()]);
        const one = again.data?.data ?? null;
        const stands =
          one !== null && "caseId" in one
            ? caseBefore(one, report.problem) !== null
            : list.data !== undefined && standingCase(list.data.data, about.id) !== null;
        const ends = one !== null && "deadline" in one && stateAt(one, now) !== "reserved";
        // The payment moved on, and with it what may be said of it: the words are kept, to be sent as things are now.
        const left = one !== null && "problems" in one ? one.problems : null;
        const passed = left?.some((it) => it === report.problem) === false;
        if (one !== null && !stands && !ends)
          setNotice(
            passed
              ? { text: tb(left.length > 1 ? "support.chooseAgain" : "support.paymentMoved"), wait: false }
              : noticeOf(error, held !== null),
          );
      } else setNotice(noticeOf(error, held !== null));
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }

  /** The photo, added to the case already open. */
  async function addPhoto(caseId: string, uploadId: string) {
    setAdding("busy");
    setNotice(null);
    const still = here();
    try {
      const answer = await addToCase(send, photoCommand.key(uploadId), caseId, { text: "", photoId: uploadId });
      photoCommand.settle();
      keep(answer, still());
      if (still()) see(caseId, "photo");
    } catch (error) {
      photoCommand.settle(error);
      const failure = failureOf(error);
      setTries((was) => was + 1);
      setAdding("failed");
      if (photoRefused(failure)) {
        setAdding("no");
        latest.current.evidence.lapse();
      } else if (failure.kind === "stateConflict" || failure.kind === "missing") {
        if (still()) see(caseId, "sans-photo");
      } else if (!retryable(error)) setNotice(noticeOf(error, false));
    }
  }
  const join = useRef(addPhoto);
  useEffect(() => {
    join.current = addPhoto;
  });
  // The case is open and the server has its photo, whichever came first: it joins it, once.
  const caseId = opened?.id ?? null;
  const toJoin = adding === "no" ? evidence.uploadId : null;
  useEffect(() => {
    if (caseId !== null && toJoin !== null) void join.current(caseId, toJoin);
  }, [caseId, toJoin]);

  const mine = theirs ?? bought ?? paid ?? asked;
  const card = theirs
    ? reservationAbout(theirs)
    : bought
      ? purchaseAbout(bought)
      : paid
        ? paymentAbout(paid)
        : asked
          ? intentAbout({ reference: asked.reference, title: asked.product.title })
          : null;
  const ended = theirs !== null && stateAt(theirs, now) !== "reserved";
  const standing = cases.data ? standingCase(cases.data.data, about.id) : null;
  // A pickup problem opens beside a case that doesn't hold the reservation (FQ90), and a payment's beside one about
  // something else (FQ130); a purchase or a request has one.
  const stands = paid
    ? caseBefore(paid, chosen)
    : standing !== null && (!isPickup || standing.onHold)
      ? standing.id
      : null;

  // F52's photo isn't in the case yet: its page says so, for as long as that's true.
  const back = () => {
    if (opened) see(opened.id, "sans-photo");
    else if (router.canGoBack()) router.back();
    else if (isPickup && about.id !== "") router.replace({ pathname: "/reservations/[id]", params: { id: about.id } });
    else if (about.type === "purchase" && about.id !== "")
      router.replace({ pathname: "/recu/[id]", params: { id: about.id } });
    else if (isPayment && about.id !== "") router.replace({ pathname: "/paiements/[id]", params: { id: about.id } });
    else if (about.type === "intent" && about.id !== "")
      router.replace({ pathname: "/recherches/[id]", params: { id: about.id } }, { withAnchor: true });
    else router.replace("/moi/dossiers", { withAnchor: true });
  };
  const leave = useRef(back);
  useEffect(() => {
    leave.current = back;
  });
  // Android's Back from F52 goes to the case, which is open (the frame's note).
  useEffect(() => {
    if (caseId === null) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      leave.current();
      return true;
    });
    return () => {
      sub.remove();
    };
  }, [caseId]);

  const shownPhoto: PhotoState =
    adding === "busy" ? { kind: "sending" } : adding === "failed" ? { kind: "failed" } : evidence.photo;
  const evidenceProps = {
    photo: shownPhoto,
    onPick: evidence.pick,
    onRetry: () => {
      if (opened && evidence.uploadId !== null) void addPhoto(opened.id, evidence.uploadId);
      else evidence.retry();
    },
    onRemove: () => {
      evidence.remove();
      if (opened) see(opened.id, null);
    },
    held: busy || held !== null || (opened !== null && !online),
  };

  if (opened) {
    const view = caseViewOf(opened, now);
    return (
      <PhotoPending
        onBack={back}
        simulated={view.simulated}
        title={view.title}
        about={view.about}
        opened={openedOnOf(opened, now)}
        statement={opened.statement}
        evidence={evidenceProps}
        notice={notice}
        offline={!online}
        onSee={back}
      />
    );
  }

  const offline = !online || read.fetchStatus === "paused";
  const general = about.type === "none";
  // A payment that isn't there answers with a failure; the others, with nothing.
  const missing = mine === null && read.error !== null && failureOf(read.error).kind === "missing";
  const gone = !general && (about.id === "" || (read.data !== undefined && mine === null) || missing);
  const again = () => {
    void read.refetch();
    void cases.refetch();
  };
  const refused =
    busy || held !== null
      ? null
      : stands !== null && about.type !== "none"
        ? {
            title: tb(`support.already.${about.type}`),
            body: text.trim() === "" || draft?.tried ? null : tb("support.alreadyBody"),
            onFollow: () => {
              see(stands, null);
            },
          }
        : ended
          ? { title: tb("support.ended"), body: null, onFollow: null }
          : null;
  return (
    <CaseForm
      onBack={back}
      type={about.type}
      holds={isPickup || (paid !== null && holdsHandover(paid, problem))}
      about={gone ? null : card}
      problem={
        problems.length > 1 && refused === null
          ? {
              choices: problemChoices(problems),
              chosen: problem,
              onChoose: (one) => {
                if (problem === null && text === "") AccessibilityInfo.announceForAccessibility(tb("support.what"));
                setChosen(one);
                setNotice(null);
                keepDraft({ problem: one, tried: false });
              },
            }
          : null
      }
      stopped={
        gone
          ? { kind: "gone" }
          : card || general
            ? null
            : mine !== null
              ? { kind: "gone" }
              : offline
                ? { kind: "offline", onRetry: again }
                : read.error !== null && read.fetchStatus !== "fetching"
                  ? { kind: "failed", onRetry: again }
                  : { kind: "loading" }
      }
      text={held?.statement ?? text}
      onText={(typed) => {
        if (held) return;
        setText(typed);
        setNotice(null);
        keepDraft({ text: typed, tried: false });
      }}
      evidence={evidenceProps}
      notice={notice}
      held={held !== null}
      busy={busy}
      offline={!online}
      onSend={() => {
        void sendCase();
      }}
      refused={refused}
    />
  );
}
