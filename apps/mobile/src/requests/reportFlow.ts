// Part 6d (docs/plans/stage-2-app-offers.md): reporting one of the other side's messages in a private
// thread, the same on B09 (the buyer) and M06 (the branch, naming itself, T20); and, for a shop, a request
// it received (M05; docs/plans/stage-2-app-pro-demandes.md). One panel at a time, under what it reports: a
// reason, a note (needed for « Autre motif »), then one report under its own key, the same for every retry
// of the same report (T54), a new one for another message or other words.
// A report nobody knows the end of (offline, the service down) holds its panel as it was, its reason,
// its note and « Annuler » with it, and every other message's button, until « Réessayer » settles it:
// the server makes one report for each key, so other words would be a second report. Leaving the
// screen drops it, as it drops a message's words.
// What was reported is kept in memory only, by its id, under the thread's own key or the request's
// (`keys.reported`): never on the phone (src/api/cache.ts keeps a key only by its whole shape, T14), gone
// with the branch's access for Espace Pro (`purgeLostAccess`), and still marked « Message signalé » or
// « Demande signalée » when the screen opens again in the same session. Each flow says a failure in its own words.
import { useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { keepsKey, useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { retryable } from "../api/query.ts";
import { INTENT_REPORT_REASONS, type IntentReportReason } from "../api/leads.ts";
import { REPORT_REASONS, type ReportReason } from "../api/threads.ts";
import { useAndroidBack } from "../nav/back.ts";
import type { ReportItemView, ReportPanelView } from "../screens/Report.tsx";
import type { MessageView, ReportView } from "../screens/Thread.tsx";

const NONE: readonly string[] = [];

/** Every reason a report may give: a message's five, or a request's six. */
type Reason = ReportReason | IntentReportReason;

/** Whether a report can go: a reason, and a note for « Autre motif ». */
export const reportReady = (reason: Reason | null, note: string) =>
  reason !== null && (reason !== "other" || note.trim() !== "");

/** Whether a reason takes the reporter's words: all but a request that isn't for the shop, which is
 * counted and read by nobody (FQ102; the contract refuses a note with it). */
export const takesNote = (reason: Reason | null) => reason !== "not_relevant";

/** The reports of what's under `subject`: a thread's messages, or a shop's request. `reportable` are the
 * ids that offer it now (of a thread, the other side's messages, not hidden: a panel whose message a read
 * hid or took away closes), `deliver` sends one under the key given. `submit` answers the error that
 * stopped it, or null once reported (or when nothing could go). */
export function useReport<R extends Reason = ReportReason>(
  subject: QueryKey,
  enabled: boolean,
  reportable: readonly string[],
  deliver: (id: string, report: { reason: R; note: string }, key: string) => Promise<unknown>,
) {
  const client = useQueryClient();
  const key = keys.reported(subject);
  const reported = useQuery({
    queryKey: key,
    // Nothing to read: the list is what this session reported, kept as it was set.
    queryFn: () => client.getQueryData<readonly string[]>(key) ?? NONE,
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
    networkMode: "always",
  });
  const command = useCommand();
  const flying = useRef(false);
  const [open, setOpen] = useState<string | null>(null);
  const [reason, setReason] = useState<R | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [doubt, setDoubt] = useState(false);
  /** What was just reported, and why: the thanks differ (FQ102). */
  const [thanked, setThanked] = useState<{ id: string; reason: R } | null>(null);
  /** What was filled under a message when Android's back closed its panel: there again if it's opened
   * again (part 6's F20: « saisies conservées »). */
  const [kept, setKept] = useState<{ id: string; reason: R | null; note: string } | null>(null);
  const shown = open !== null && reportable.includes(open) ? open : null;
  const locked = busy || (doubt && shown !== null);

  // Android's back closes an open panel, as it closes B09's decline question, and keeps what was
  // filled; held, it leaves. Only while its screen is in view: a tab left open keeps its panel.
  useAndroidBack(
    shown === null || locked
      ? null
      : () => {
          setKept({ id: shown, reason, note });
          setOpen(null);
          setReason(null);
          setNote("");
        },
  );

  async function submit(): Promise<unknown> {
    const id = shown;
    if (flying.current || id === null || reason === null || !reportReady(reason, note)) return null;
    flying.current = true;
    setBusy(true);
    try {
      const words = takesNote(reason) ? note.trim() : "";
      await deliver(id, { reason, note: words }, command.key(JSON.stringify([id, reason, words])));
      command.settle();
      client.setQueryData<readonly string[]>(key, (ids = NONE) => (ids.includes(id) ? ids : [...ids, id]));
      setThanked({ id, reason });
      setDoubt(false);
      setOpen(null);
      setReason(null);
      setNote("");
      return null;
    } catch (error) {
      command.settle(error);
      // No answer: it may have been made, so it stays as it is until a retry settles it. Too many
      // tries, or a session that ended, judged nothing: a report in doubt stays so. Any other refusal
      // judged it: the panel may change again.
      if (retryable(error)) setDoubt(true);
      else if (!keepsKey(error)) setDoubt(false);
      return error;
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }

  return {
    reported: reported.data ?? NONE,
    thanked,
    open: shown,
    reason,
    note,
    busy,
    /** Other messages' buttons and the panel's choices wait while a report is sent or in doubt. */
    locked,
    /** Opens the panel under a message, a fresh one if another was open (none while one is held). */
    openFor: (id: string) => {
      if (flying.current || id === shown) return;
      const again = kept?.id === id ? kept : null;
      setOpen(id);
      setReason(again?.reason ?? null);
      setNote(again?.note ?? "");
      setKept(null);
      setDoubt(false);
    },
    choose: setReason,
    write: setNote,
    cancel: () => {
      if (flying.current) return;
      setOpen(null);
      setReason(null);
      setNote("");
    },
    submit,
  };
}

export type ReportFlow<R extends Reason = ReportReason> = ReturnType<typeof useReport<R>>;

/** The panel's words, whatever it reports. */
export type ReportPanelWords<R extends Reason> = {
  title: string;
  question: string;
  reason: (reason: R) => string;
  noteLabel: string;
  noteHint: string;
  privacy: string;
  send: string;
  sending: string;
  cancel: string;
};

/** A side's words for reporting a message: the buyer's in tu, the branch's in vous. */
export type ReportWords = ReportPanelWords<ReportReason> & {
  label: string;
  spoken: (view: MessageView) => string;
  done: string;
  thanks: { title: string; body: string };
};

/** A shop's words for reporting a request; its thanks promise a review only where there's one (FQ102). */
export type RequestReportWords = ReportPanelWords<IntentReportReason> & {
  label: string;
  done: string;
  thanks: (reason: IntentReportReason) => { title: string; body: string };
};

/** The buyer's words for reporting what a shop says about its product (ADR-092): each shop's button names it aloud. */
export type DetailsReportWords = ReportPanelWords<ReportReason> & {
  label: string;
  spoken: (shop: string) => string;
  done: string;
  thanks: { title: string; body: string };
};

type Failures = Pick<ReportPanelView, "notice" | "proStopped" | "refusal">;

/** The open panel, or null. A report in doubt is sent again only by its notice's « Réessayer », its own
 * send held with the rest of the panel (part 3's F38, part 6's F21). */
function panelView<R extends Reason>(
  flow: ReportFlow<R>,
  reasons: readonly R[],
  words: ReportPanelWords<R>,
  online: boolean,
  failures: Failures,
  onSubmit: () => void,
  onChange: () => void,
): ReportPanelView | null {
  if (flow.open === null) return null;
  return {
    target: flow.open,
    title: words.title,
    question: words.question,
    reasons: reasons.map((value) => ({ value, label: words.reason(value) })),
    reason: flow.reason,
    onReason: (value) => {
      const chosen = reasons.find((one) => one === value);
      if (chosen === undefined) return;
      onChange();
      flow.choose(chosen);
    },
    takesNote: takesNote(flow.reason),
    noteLabel: words.noteLabel,
    noteHint: words.noteHint,
    note: flow.note,
    onNote: (text) => {
      onChange();
      flow.write(text);
    },
    privacy: words.privacy,
    sendLabel: words.send,
    sendingLabel: words.sending,
    onSend: onSubmit,
    busy: flow.busy,
    locked: flow.locked,
    held: !online || !reportReady(flow.reason, flow.note) || (flow.locked && !flow.busy),
    cancelLabel: words.cancel,
    onCancel: () => {
      onChange();
      flow.cancel();
    },
    ...failures,
  };
}

/** What the thread screen draws of its reports: the buttons, the open panel and its failures. */
export function reportView(
  flow: ReportFlow,
  words: ReportWords,
  online: boolean,
  failures: Failures,
  onSubmit: () => void,
  onChange: () => void,
): ReportView {
  return {
    label: words.label,
    spoken: words.spoken,
    doneLabel: words.done,
    reported: flow.reported,
    thanked: flow.thanked?.id ?? null,
    thanks: words.thanks,
    held: flow.locked,
    onOpen: (messageId) => {
      // Its own panel already open (the button stays above it, part 3's F36): nothing changes.
      if (messageId === flow.open) return;
      onChange();
      flow.openFor(messageId);
    },
    panel: panelView(flow, REPORT_REASONS, words, online, failures, onSubmit, onChange),
  };
}

/** What M05 draws of a request's report: its button, the open panel and its failures. */
export function requestReportView(
  flow: ReportFlow<IntentReportReason>,
  intentId: string,
  words: RequestReportWords,
  online: boolean,
  failures: Failures,
  onSubmit: () => void,
  onChange: () => void,
): ReportItemView {
  return {
    label: words.label,
    doneLabel: words.done,
    reported: flow.reported.includes(intentId),
    thanked: flow.thanked?.id === intentId,
    thanks: words.thanks(flow.thanked?.reason ?? "other"),
    held: flow.locked,
    onOpen: () => {
      if (intentId === flow.open) return;
      onChange();
      flow.openFor(intentId);
    },
    panel: panelView(flow, INTENT_REPORT_REASONS, words, online, failures, onSubmit, onChange),
  };
}

/** What B11 and B09 draw of the report of a shop's details, `id`: its button, the open panel and its failures. */
export function detailsReportView(
  flow: ReportFlow,
  id: string,
  shop: string,
  words: DetailsReportWords,
  online: boolean,
  failures: Failures,
  onSubmit: () => void,
  onChange: () => void,
): ReportItemView {
  return {
    label: words.label,
    spoken: words.spoken(shop),
    doneLabel: words.done,
    reported: flow.reported.includes(id),
    thanked: flow.thanked?.id === id,
    thanks: words.thanks,
    held: flow.locked,
    onOpen: () => {
      if (id === flow.open) return;
      onChange();
      flow.openFor(id);
    },
    panel: flow.open === id ? panelView(flow, REPORT_REASONS, words, online, failures, onSubmit, onChange) : null,
  };
}
