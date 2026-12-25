// What a shop writes to Mon Bro, and its way there (Stage 4, slice 6; M19; T14, T20, T52, T54;
// docs/plans/stage-4-app-shop-cases.md): an answer or a precision, an appeal, or the first message of a case.
// - What's written stays in this phone's memory alone until it's sent: the page may close before a send's answer comes.
//   It goes with the right to read the shop's cases (src/api/cache.ts `NEEDS`).
// - It goes under one key for every try, and what a try sent stays as it was until its fate is known.
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { retryable } from "../api/query.ts";
import { LONGEST, type Written } from "../api/shopCases.ts";
import { tp } from "../copy/index.ts";
import { failureOf } from "../prefs/save.ts";
import { JUDGED, photoRefused } from "../requests/CaseFormFlow.tsx";
import { useEvidence } from "../requests/evidence.ts";
import { waitText } from "../screens/failures.ts";
import type { SendNotice } from "../screens/Support.tsx";
import { useHere } from "../session/here.ts";
import { useAnnounce } from "../ui/a11y.ts";

/** What became of a send that didn't succeed. `held`: an earlier try's answer is unknown, and only a refusal that
 * judged this one (`JUDGED`) settles it. */
function noticeOf(error: unknown, held: boolean): SendNotice {
  const failure = failureOf(error);
  if (retryable(error) || (held && !JUDGED.includes(failure.kind)))
    return { text: tp("cases.unconfirmed"), wait: true };
  if (failure.kind === "rateLimited")
    return {
      text:
        failure.waitSeconds === null
          ? tp("cases.tooManyLater")
          : tp("cases.tooMany", { time: waitText(failure.waitSeconds) }),
      wait: true,
    };
  if (failure.kind === "rule" && failure.code === "MEDIA_NOT_READY")
    return { text: tp("attach.errors.slow"), wait: true };
  return { text: tp("cases.notSent"), wait: false };
}

/** `lost`: what a send took with it, whose answer isn't known. */
export type Draft = { text: string; uploadId: string | null; lost: (Written & { key: string }) | null };
export const EMPTY: Draft = { text: "", uploadId: null, lost: null };
const bodyOf = ({ text, photoId }: Written) => JSON.stringify([text, photoId]);

/** Words brought to what's already written elsewhere: under them, or null when both can't go together. */
export function joined(there: Draft, { text, photoId }: Written): Draft | null {
  const all = [there.text.trim(), text].filter((one) => one !== "").join("\n\n");
  const twoPhotos = there.uploadId !== null && photoId !== null;
  if (there.lost !== null || twoPhotos || all.length > LONGEST) return null;
  return { text: all, uploadId: there.uploadId ?? photoId, lost: null };
}

export type WritingOptions<T> = {
  /** Where what's written is kept: a key of the branch's `case-draft`. */
  draftKey: readonly unknown[];
  merchantId: string;
  /** Words are needed, a photo or not. */
  wordy?: boolean;
  post: (key: string, written: Written) => Promise<T>;
  /** A try starts: what the page said of the last one leaves. */
  onTry: () => void;
  /** The server has it. `still`: the page is as it was when it left (src/session/here.ts). */
  onSent: (answer: T, still: () => boolean) => Promise<void> | void;
  /** STATE_CONFLICT or NOT_FOUND: things moved on, and the page says so. Whether what's written may still go. */
  onMoved: (still: () => boolean, tried: Written) => Promise<boolean>;
};

export function useWriting<T>(options: WritingOptions<T>) {
  const { draftKey, merchantId, wordy = false, post, onTry, onSent, onMoved } = options;
  const client = useQueryClient();
  const online = useOnline();
  const here = useHere();
  const [kept] = useState(() => client.getQueryData<Draft>(draftKey) ?? EMPTY);
  const [text, setText] = useState(kept.text);
  /** What a try sent, held while its answer is unknown: it goes again as it was. */
  const [lost, setLost] = useState<Written | null>(kept.lost);
  const [notice, setNotice] = useState<SendNotice | null>(null);
  const [tries, setTries] = useState(0);
  const [busy, setBusy] = useState(false);
  const flying = useRef(false);
  const command = useCommand(kept.lost && { key: kept.lost.key, body: bodyOf(kept.lost) });
  const keep = (change: Partial<Draft>) => {
    client.setQueryData<Draft>(draftKey, (was) => ({ ...(was ?? EMPTY), ...change }));
  };
  /** Changed by an answer that may come once the page is closed: never written anew, so nothing comes back into the
   * memory that signing out, or a right taken away, emptied (T14, T20). */
  const amend = (change: Partial<Draft>) => {
    client.setQueryData<Draft>(draftKey, (was) => was && { ...was, ...change });
  };
  const evidence = useEvidence(
    kept.uploadId,
    (uploadId) => {
      (uploadId === null ? amend : keep)({ uploadId });
    },
    merchantId,
  );
  useAnnounce(notice ? `notice:${String(tries)}` : null, notice?.text ?? "");

  // A photo on its way, or that failed, is waited for or taken off: it never goes missing unsaid.
  const settled = evidence.photo.kind === "none" || evidence.photo.kind === "sent" || evidence.photo.kind === "gone";
  const ready = lost !== null || (settled && (text.trim() !== "" || (!wordy && evidence.uploadId !== null)));
  const drop = () => {
    client.removeQueries({ queryKey: draftKey, exact: true });
    setLost(null);
    setText("");
    evidence.remove();
  };

  async function sendIt() {
    if (flying.current || !online || !ready) return;
    const tried: Written = lost ?? { text: text.trim(), photoId: evidence.uploadId };
    flying.current = true;
    setBusy(true);
    setNotice(null);
    onTry();
    setTries((was) => was + 1);
    const still = here();
    const key = command.key(bodyOf(tried));
    keep({ lost: { ...tried, key } });
    try {
      const answer = await post(key, tried);
      command.settle();
      await onSent(answer, still);
      drop();
    } catch (error) {
      const failure = failureOf(error);
      const judged = JUDGED.includes(failure.kind);
      // A refusal that judged nothing leaves a lost try as unknown as it was: its key stays (T54).
      if (lost === null || judged) command.settle(error);
      if (retryable(error)) setLost(tried);
      else if (judged || lost === null) {
        setLost(null);
        amend({ lost: null });
      }
      if (photoRefused(failure)) evidence.lapse();
      else if (failure.kind === "stateConflict" || failure.kind === "missing") {
        // Nothing more can be written there: what was belongs to how things stood before.
        if (!(await onMoved(still, tried))) drop();
      } else {
        // The role changed meanwhile: what it may read is read again, and the page goes with it (T20).
        if (failure.kind === "forbidden") void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
        setNotice(noticeOf(error, lost !== null));
      }
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }

  return {
    /** How many times it was sent from this page: a key for what a send did. */
    tries,
    /** Nothing is written, and nothing waits. */
    blank: lost === null && text === "" && evidence.photo.kind === "none" && evidence.uploadId === null,
    /** The field closes: what it said of the last try leaves with it. */
    hush: () => {
      setNotice(null);
    },
    field: {
      text: lost?.text ?? text,
      onText: (typed: string) => {
        if (lost) return;
        setText(typed);
        keep({ text: typed });
        setNotice(null);
      },
      photo: evidence.photo,
      onPick: evidence.pick,
      onPhotoAgain: evidence.retry,
      onPhotoRemove: evidence.remove,
      notice: notice ?? (lost ? { text: tp("cases.unconfirmed"), wait: true } : null),
      held: lost !== null,
      busy,
      offline: !online,
      ready,
      onSend: () => {
        void sendIt();
      },
    },
  };
}
