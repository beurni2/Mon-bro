"use client";
// Joindre une preuve, to a case about money (S07) or to a difference with the partner (S12; spec §16, §17; T14, T15,
// T54): one file, a photo or a PDF of at most 10 MB, and what it shows,
// attached with one press. The page asks Studio's server where to put the file and puts it there itself
// (../../../../send-file.ts); waits for the worker's check, read every two seconds for half a minute; then attaches it
// with its note. While it runs, neither the file nor the note changes, and a page left asks nothing more.
// - Until the last of these nothing is attached, and the page says so. A press after a stop takes up where it
//   stopped: a file that arrived isn't sent again, and one whose send had no answer goes under the same key.
// - The proof itself is attached once, for good. While a send of it is in doubt, the page holds the file and the note
//   as they were sent: the only press left is the same one, under the same key, whose answer settles it. Each other
//   send is a new proof, under a key of its own.
// - Once it's joined the record is read again, so that the browser's « Retour » shows it there. Left in doubt, the page
//   reached is read again too: the one the browser kept, from before the send, may say that nothing was joined.
// - The ticket lives only in this function's scope while the file is sent: never in the page's state, its address, a
//   cookie or a log. All of it needs the page's scripts, so the button waits for them.
import Link from "next/link";
import { unstable_isUnrecognizedActionError, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from "react";

import { TEXT_MAX } from "../../../../../../src/cases.ts";
import { PROOF_TYPES } from "../../../../../../src/proof.ts";
import { t, type StringKey } from "../../../../../../src/strings.ts";
import { fileProblem } from "../../../../../../src/upload.ts";
import { useHydrated } from "../../../../../use-hydrated.ts";
import { FileField } from "../../../../file-field.tsx";
import { Leave } from "../../../../leave.tsx";
import { Refused } from "../../../../refused.tsx";
import { afterNoAnswer, factsFor, newCommand, putFile, stateToSend } from "../../../../send-file.ts";
import { StatusPanel } from "../../../../status.tsx";
import type { UploadState } from "../../../../upload-steps.ts";
import { TextField } from "../text-field.tsx";
import { attachStep, fileStep, ticketStep } from "./actions.ts";
import type { AttachOutcome, AttachState, RecordKind } from "./steps.ts";

/** What's running, in the button's words. */
type Doing = "sending" | "checking" | "attaching";

/** What's wrong with the file: before it's sent, or once checked. */
const FILE_WORDS = {
  none: "photos.upload.missingFile",
  type: "cases.proofs.badType",
  size: "photos.upload.tooLarge",
  empty: "photos.upload.empty",
  unreadable: "photos.upload.unreadable",
} as const satisfies Readonly<Record<string, StringKey>>;

/** Why the press stopped before the proof was attached, a line under one title. */
const STOPS = {
  notSent: "cases.proofs.notSent",
  noAnswer: "cases.proofs.noAnswer",
  lost: "cases.proofs.lost",
  updated: "interrupted.note",
  checking: "cases.proofs.stillChecking",
  unconfigured: "cases.proofs.unconfigured",
  mismatch: "cases.proofs.unconfigured",
} as const satisfies Readonly<Record<string, StringKey>>;

/** What the record is called: once it's gone, once it has changed, and on the way back to it. */
const RECORD_WORDS = {
  case: {
    goneTitle: "cases.actions.goneTitle",
    gone: "cases.actions.gone",
    changedTitle: "cases.actions.changedTitle",
    back: "cases.decide.toCase",
  },
  difference: {
    goneTitle: "differences.page.notFoundTitle",
    gone: "differences.page.notFound",
    changedTitle: "differences.changedTitle",
    back: "differences.page.back",
  },
} as const satisfies Readonly<Record<RecordKind, Readonly<Record<string, StringKey>>>>;

/** How the last press ended. */
type End =
  | { readonly kind: "stop"; readonly why: keyof typeof STOPS }
  | { readonly kind: "done" }
  | { readonly kind: "maybe" }
  /** In doubt, and Studio was updated since: only the record can tell. */
  | { readonly kind: "check" }
  | { readonly kind: "changed" }
  | { readonly kind: "gone" }
  | { readonly kind: "refused"; readonly reference: string }
  | Omit<Extract<AttachOutcome, { readonly kind: "forbidden" }>, "state">;

/** The file the last press sent: its facts, its upload's command, and its id once it arrived. */
interface SentFile {
  readonly state: UploadState;
  readonly facts: string | null;
  readonly arrived: string | null;
}

/** The proof as it was sent. */
interface SentProof {
  readonly to: RecordKind;
  readonly recordId: string;
  readonly version: number;
  readonly uploadId: string;
  readonly note: string;
}

const EVERY_MS = 2_000;
const FOR_MS = 30_000;
const pause = () => new Promise((resolve) => setTimeout(resolve, EVERY_MS));

/** A step's answer from Studio's server: `lost` with none, `updated` when it no longer knows the page's steps, since
 * Studio was deployed again: nothing was asked then. */
async function asked<T>(step: () => Promise<T>): Promise<T | "lost" | "updated"> {
  try {
    return await step();
  } catch (error) {
    return unstable_isUnrecognizedActionError(error) ? "updated" : "lost";
  }
}

export function AttachProof({
  to,
  recordId,
  version,
  opens,
  back,
  head,
  goneHead,
  unavailable = null,
}: {
  readonly to: RecordKind;
  readonly recordId: string;
  readonly version: number;
  /** Whether the operator may open what they attach (T14). */
  readonly opens: boolean;
  /** The record's page, as it was left. */
  readonly back: string;
  readonly head: ReactNode;
  /** The head of a record gone since it was read, or refused: nothing of it. */
  readonly goneHead: ReactNode;
  /** What the page shows when the record couldn't be read, but for a proof already joined. */
  readonly unavailable?: ReactNode;
}) {
  const hydrated = useHydrated();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  // The file chosen: kept here too, since a record that couldn't be read again takes the field away meanwhile.
  const [picked, setPicked] = useState<File | null>(null);
  const [note, setNote] = useState("");
  // What was chosen and typed before the page's scripts ran.
  useEffect(() => {
    const before = input.current?.files?.[0];
    if (before !== undefined) setPicked(before);
    const typed = document.getElementById("field-note");
    if (typed instanceof HTMLTextAreaElement && typed.value !== "") setNote(typed.value);
  }, []);
  const [fileWrong, setFileWrong] = useState<keyof typeof FILE_WORDS | null>(null);
  const [noteWrong, setNoteWrong] = useState(false);
  const [doing, setDoing] = useState<Doing | null>(null);
  const [end, setEnd] = useState<End | null>(null);
  // The page makes each command's first key itself, once each time it's shown.
  const [first] = useState(() => ({
    file: { state: newCommand(), facts: null, arrived: null } satisfies SentFile,
    proof: newCommand(),
  }));
  const file = useRef<SentFile>(first.file);
  const proof = useRef<AttachState>(first.proof);
  // The proof whose send is in doubt: it may be joined, and only the same send can tell.
  const [held, setHeld] = useState<SentProof | null>(null);
  const doubt = held !== null;
  const unsettled = useRef(false);
  const holds = (sent: SentProof | null) => {
    unsettled.current = sent !== null;
    setHeld(sent);
  };
  // A page left stops there: nothing more of its press is asked. With a send in doubt, the page reached is read again.
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      if (unsettled.current) router.refresh();
    };
  }, [router]);
  const left = () => !here.current;

  // A press that ended takes the focus to what it says, or to the field that lacks something. Each is an object of
  // its own, so the same place asked twice is focused twice; the record's new read may change what's there.
  const [focus, setFocus] = useState<{ readonly id: string } | null>(null);
  const unread = unavailable !== null;
  useEffect(() => {
    if (focus !== null) document.getElementById(focus.id)?.focus();
  }, [focus, unread]);
  const ends = (how: End) => {
    setEnd(how);
    setFocus({ id: "result-title" });
  };
  const wrongFile = (what: keyof typeof FILE_WORDS) => {
    setFileWrong(what);
    setFocus({ id: "field-file" });
  };
  const signIn = (to: string) => {
    // The session ended: the sign-in says why.
    router.replace(to);
  };

  /** Sends the file unless it has arrived: its upload's id, or null once the page says why not. */
  async function send(chosen: File): Promise<string | null> {
    // Read at each press: a file moved or changed on the computer since it was chosen can't be.
    const facts = await factsFor(chosen).catch(() => null);
    if (facts === null) {
      wrongFile("unreadable");
      return null;
    }
    const now = JSON.stringify(facts);
    if (file.current.facts === now && file.current.arrived !== null) return file.current.arrived;
    file.current = { state: stateToSend(file.current.state, file.current.facts, now), facts: now, arrived: null };
    const outcome = await asked(() => ticketStep(file.current.state, facts));
    if (outcome === "updated") {
      ends({ kind: "stop", why: "updated" });
      return null;
    }
    if (left()) return null;
    if (outcome === "lost") {
      file.current = { ...file.current, state: afterNoAnswer(file.current.state) };
      ends({ kind: "stop", why: "noAnswer" });
      return null;
    }
    if (outcome.kind === "ended") {
      signIn(outcome.to);
      return null;
    }
    file.current = { ...file.current, state: outcome.state };
    switch (outcome.kind) {
      case "ticket": {
        const took = await putFile(outcome.ticket, chosen);
        if (took !== true) {
          ends({ kind: "stop", why: took === null ? "noAnswer" : "notSent" });
          return null;
        }
        file.current = { ...file.current, arrived: outcome.ticket.id };
        return outcome.ticket.id;
      }
      case "arrived":
        if (outcome.made === null) {
          again();
          ends({ kind: "stop", why: "lost" });
          return null;
        }
        file.current = { ...file.current, arrived: outcome.made };
        return outcome.made;
      case "file":
        wrongFile(outcome.problem);
        return null;
      case "unknown":
        ends({ kind: "stop", why: "noAnswer" });
        return null;
      case "unconfigured":
      case "mismatch":
        ends({ kind: "stop", why: outcome.kind });
        return null;
      case "refused":
        ends({ kind: "refused", reference: outcome.reference });
        return null;
      case "forbidden":
        ends({ kind: "forbidden", operation: PROOF_UPLOAD, roles: outcome.roles, reference: outcome.reference });
        return null;
    }
  }
  /** The next press sends the file anew, as another upload. */
  const again = () => {
    file.current = { state: newCommand(), facts: null, arrived: null };
  };

  /** Waits for the file's check: whether it can be attached, or false once the page says why not. */
  async function checked(upload: string): Promise<boolean> {
    const start = performance.now();
    for (;;) {
      const outcome = await asked(() => fileStep(upload));
      if (left()) return false;
      if (outcome === "updated") {
        ends({ kind: "stop", why: "updated" });
        return false;
      }
      const kind = outcome === "lost" ? "unknown" : outcome.kind;
      if (outcome !== "lost") {
        switch (outcome.kind) {
          case "ready":
            return true;
          case "waiting":
          case "unknown":
            break;
          case "ended":
            signIn(outcome.to);
            return false;
          case "rejected":
            again();
            wrongFile(outcome.rejection);
            return false;
          case "lost":
            again();
            ends({ kind: "stop", why: "lost" });
            return false;
          case "refused":
            ends({ kind: "refused", reference: outcome.reference });
            return false;
          case "forbidden":
            ends(outcome);
            return false;
        }
      }
      if (performance.now() - start >= FOR_MS) {
        ends({ kind: "stop", why: kind === "waiting" ? "checking" : "noAnswer" });
        return false;
      }
      await pause();
      if (left()) return false;
    }
  }

  async function attach(sent: SentProof): Promise<void> {
    const outcome = await asked(() => attachStep(proof.current, sent));
    if (outcome === "updated") {
      ends(held === null ? { kind: "stop", why: "updated" } : { kind: "check" });
      return;
    }
    if (outcome === "lost") {
      proof.current = afterNoAnswer(proof.current);
      holds(sent);
      ends({ kind: "maybe" });
      return;
    }
    if (outcome.kind === "ended") {
      signIn(outcome.to);
      return;
    }
    proof.current = outcome.state;
    holds(outcome.state.unanswered === undefined ? null : sent);
    switch (outcome.kind) {
      case "note":
        setNoteWrong(true);
        setFocus({ id: "field-note" });
        return;
      case "waiting":
        ends({ kind: "stop", why: "checking" });
        return;
      case "lost":
        again();
        ends({ kind: "stop", why: "lost" });
        return;
      default:
        ends(outcome);
    }
  }

  async function press(): Promise<void> {
    setEnd(null);
    if (held !== null) {
      setDoing("attaching");
      await attach(held);
      return;
    }
    const chosen = input.current?.files?.[0] ?? picked;
    const wrong = fileProblem(chosen, PROOF_TYPES);
    const text = note.trim();
    const noNote = text.length === 0 || text.length > TEXT_MAX;
    setFileWrong(wrong);
    setNoteWrong(noNote);
    if (wrong !== null || chosen === null) {
      setFocus({ id: "field-file" });
      return;
    }
    if (noNote) {
      setFocus({ id: "field-note" });
      return;
    }
    setDoing("sending");
    const uploadId = await send(chosen);
    if (uploadId === null || left()) return;
    setDoing("checking");
    if (!(await checked(uploadId))) return;
    setDoing("attaching");
    proof.current = newCommand();
    await attach({ to, recordId, version, uploadId, note: text });
  }
  const onSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (doing !== null) return;
    void press().finally(() => {
      setDoing(null);
    });
  };

  const words = RECORD_WORDS[to];
  const toRecord = (
    <Link className="secondary-button" href={back} prefetch={false}>
      {t(words.back)}
    </Link>
  );
  if (end?.kind === "forbidden") {
    return (
      <>
        {goneHead}
        <Refused
          operation={end.operation}
          scope="action"
          roles={end.roles}
          reference={end.reference}
          titleId="result-title"
          earlier={doubt}
        />
      </>
    );
  }
  if (end?.kind === "gone") {
    return (
      <>
        {goneHead}
        <StatusPanel tone="neutral" title={t(words.goneTitle)} role="alert" titleId="result-title">
          <p>{t(words.gone)}</p>
          {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
        </StatusPanel>
      </>
    );
  }
  if (end?.kind === "done") {
    return (
      <>
        {head}
        <StatusPanel tone="confirmed" title={t("cases.proofs.doneTitle")} role="status" titleId="result-title">
          <p>{t("cases.proofs.done")}</p>
        </StatusPanel>
        {toRecord}
      </>
    );
  }
  if (unread) return unavailable;
  const busy = doing !== null;
  return (
    <>
      {head}
      {end === null ? null : <EndPanel end={end} doubt={doubt} changedTitle={words.changedTitle} />}
      <form className="edit-form" onSubmit={onSubmit} noValidate aria-label={t("cases.proofs.pageTitle")}>
        <FileField
          label={t("cases.proofs.fileLabel")}
          field={input}
          types={PROOF_TYPES}
          fileName={picked?.name ?? null}
          held={doubt}
          problem={fileWrong === null ? null : t(FILE_WORDS[fileWrong])}
          help={t("cases.proofs.fileHelp")}
          disabled={busy}
          onChoose={(chosen) => {
            setPicked(chosen);
            setFileWrong(null);
          }}
        />
        <div className="fieldbox">
          <TextField
            id="field-note"
            name="note"
            label={t("cases.proofs.noteLabel")}
            missing={
              !noteWrong
                ? null
                : note.trim().length > TEXT_MAX
                  ? t("cases.actions.tooLong", { max: TEXT_MAX })
                  : t("cases.proofs.missingNote")
            }
            value={note}
            readOnly={busy || doubt}
            onChange={(next) => {
              setNote(next);
              setNoteWrong(false);
            }}
          />
        </div>
        <p>
          {t(opens ? "cases.proofs.private" : "cases.proofs.closed")} {t("cases.proofs.forGood")}
        </p>
        {hydrated ? null : (
          <p id="attach-waiting" className="secondary">
            {t("photos.upload.waiting")}
          </p>
        )}
        <p role="status" className="visually-hidden">
          {doing === null ? null : t(`cases.proofs.${doing}`)}
        </p>
        <div className="actions-row">
          {end?.kind === "check" ? null : (
            <button
              type="submit"
              className="primary"
              disabled={!hydrated || busy}
              aria-describedby={hydrated ? undefined : "attach-waiting"}
            >
              {t(doing !== null ? `cases.proofs.${doing}` : doubt ? "common.retry" : "cases.proofs.attach")}
            </button>
          )}
          <Leave href={back} pending={busy} words={doubt ? t(words.back) : null} />
        </div>
      </form>
    </>
  );
}

const PROOF_UPLOAD = "createStudioProofUpload";

/** How the last press ended, over the form. */
function EndPanel({
  end,
  doubt,
  changedTitle,
}: {
  readonly end: Exclude<End, { readonly kind: "forbidden" | "gone" | "done" }>;
  readonly doubt: boolean;
  readonly changedTitle: StringKey;
}) {
  const earlier = doubt ? <p className="strong">{t("common.earlier")}</p> : null;
  switch (end.kind) {
    case "stop": {
      const ours = end.why === "unconfigured" || end.why === "mismatch";
      return (
        <StatusPanel
          tone={ours ? "critical" : "neutral"}
          title={t(end.why === "updated" ? "interrupted.updatedTitle" : "cases.proofs.stoppedTitle")}
          role="alert"
          titleId="result-title"
        >
          <p>{t(STOPS[end.why])}</p>
          {earlier}
          {ours ? <p className="secondary">{t("common.help")}</p> : null}
        </StatusPanel>
      );
    }
    case "maybe":
    case "check":
      return (
        <StatusPanel tone="neutral" title={t("cases.proofs.maybeTitle")} role="alert" titleId="result-title">
          <p>{t(`cases.proofs.${end.kind}`)}</p>
        </StatusPanel>
      );
    case "changed":
      return (
        <StatusPanel tone="neutral" title={t(changedTitle)} role="alert" titleId="result-title">
          <p>{t("cases.proofs.changed")}</p>
        </StatusPanel>
      );
    case "refused":
      return (
        <StatusPanel
          tone="critical"
          title={t(doubt ? "review.notTakenTitle" : "cases.proofs.stoppedTitle")}
          role="alert"
          titleId="result-title"
        >
          {earlier ?? <p>{t("common.unchangedRefused")}</p>}
          <p className="secondary">{t("common.reference", { reference: end.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </StatusPanel>
      );
  }
}
