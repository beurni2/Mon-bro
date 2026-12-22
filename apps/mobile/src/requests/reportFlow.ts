// Part 6d (docs/plans/stage-2-app-offers.md): reporting one of the other side's messages in a private
// thread, the same on B09 (the buyer) and M06 (the branch, naming itself, T20). One panel at a time,
// under its message: a reason, a note (needed for « Autre motif »), then one report under its own key,
// the same for every retry of the same report (T54), a new one for another message or other words.
// A report nobody knows the end of (offline, the service down) holds its panel as it was, its reason,
// its note and « Annuler » with it, and every other message's button, until « Réessayer » settles it:
// the server makes one report for each key, so other words would be a second report. Leaving the
// screen drops it, as it drops a message's words.
// The messages reported are kept in memory only, under the thread's own key (`keys.reported`): never
// on the phone (src/api/cache.ts keeps a key only by its whole shape, T14), gone with the branch's
// access for Espace Pro (`purgeLostAccess`), and still marked « Message signalé » when the screen opens
// again in the same session. Each flow says a failure in its own words.
import { useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { BackHandler } from "react-native";

import { keepsKey, useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { retryable } from "../api/query.ts";
import { REPORT_REASONS, type Report, type ReportReason } from "../api/threads.ts";
import type { MessageView, ReportPanelView, ReportView } from "../screens/Thread.tsx";

const NONE: readonly string[] = [];

/** Whether a report can go: a reason, and a note for « Autre motif ». */
export const reportReady = (reason: ReportReason | null, note: string) =>
  reason !== null && (reason !== "other" || note.trim() !== "");

/** The report of one thread's messages: `reportable` are the messages that offer it now (the other
 * side's, not hidden: a panel whose message a read hid or took away closes), `deliver` sends one under
 * the key given. `submit` answers the error that stopped it, or null once reported (or when nothing
 * could go). */
export function useReport(
  thread: QueryKey,
  enabled: boolean,
  reportable: readonly string[],
  deliver: (messageId: string, report: Report, key: string) => Promise<unknown>,
) {
  const client = useQueryClient();
  const key = keys.reported(thread);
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
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [doubt, setDoubt] = useState(false);
  const [thanked, setThanked] = useState<string | null>(null);
  /** What was filled under a message when Android's back closed its panel: there again if it's opened
   * again (part 6's F20: « saisies conservées »). */
  const [kept, setKept] = useState<{ messageId: string; reason: ReportReason | null; note: string } | null>(null);
  const shown = open !== null && reportable.includes(open) ? open : null;
  const locked = busy || (doubt && shown !== null);

  // Android's back closes an open panel, as it closes B09's decline question, and keeps what was
  // filled; held, it leaves.
  useEffect(() => {
    if (shown === null || locked) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setKept({ messageId: shown, reason, note });
      setOpen(null);
      setReason(null);
      setNote("");
      return true;
    });
    return () => {
      sub.remove();
    };
  }, [shown, locked, reason, note]);

  async function submit(): Promise<unknown> {
    const messageId = shown;
    if (flying.current || messageId === null || reason === null || !reportReady(reason, note)) return null;
    flying.current = true;
    setBusy(true);
    try {
      const words = note.trim();
      await deliver(messageId, { reason, note: words }, command.key(JSON.stringify([messageId, reason, words])));
      command.settle();
      client.setQueryData<readonly string[]>(key, (ids = NONE) =>
        ids.includes(messageId) ? ids : [...ids, messageId],
      );
      setThanked(messageId);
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
    openFor: (messageId: string) => {
      if (flying.current || messageId === shown) return;
      const again = kept?.messageId === messageId ? kept : null;
      setOpen(messageId);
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

export type ReportFlow = ReturnType<typeof useReport>;

/** A side's words for reporting: the buyer's in tu, the branch's in vous. */
export type ReportWords = {
  label: string;
  spoken: (view: MessageView) => string;
  done: string;
  thanks: { title: string; body: string };
  title: string;
  question: string;
  reason: (reason: ReportReason) => string;
  noteLabel: string;
  noteHint: string;
  privacy: string;
  send: string;
  sending: string;
  cancel: string;
};

const isReason = (value: string): value is ReportReason => (REPORT_REASONS as readonly string[]).includes(value);

/** What the thread screen draws of a report: the buttons, the open panel and its failures. A
 * report in doubt is sent again only by its notice's « Réessayer », its own send held with the rest of
 * the panel (part 3's F38, part 6's F21). */
export function reportView(
  flow: ReportFlow,
  words: ReportWords,
  online: boolean,
  failures: Pick<ReportPanelView, "notice" | "proStopped" | "refusal">,
  onSubmit: () => void,
  onChange: () => void,
): ReportView {
  return {
    label: words.label,
    spoken: words.spoken,
    doneLabel: words.done,
    reported: flow.reported,
    thanked: flow.thanked,
    thanks: words.thanks,
    held: flow.locked,
    onOpen: (messageId) => {
      // Its own panel already open (the button stays above it, part 3's F36): nothing changes.
      if (messageId === flow.open) return;
      onChange();
      flow.openFor(messageId);
    },
    panel:
      flow.open === null
        ? null
        : {
            messageId: flow.open,
            title: words.title,
            question: words.question,
            reasons: REPORT_REASONS.map((value) => ({ value, label: words.reason(value) })),
            reason: flow.reason,
            onReason: (value) => {
              if (!isReason(value)) return;
              onChange();
              flow.choose(value);
            },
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
          },
  };
}
