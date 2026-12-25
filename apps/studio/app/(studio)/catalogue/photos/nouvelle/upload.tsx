"use client";
// S02 / Photothèque's upload (studio §6.4; cat §4.1, §4.2; ADR-046; T14, T15, T54): one file, JPEG, PNG or WebP, at most 10 MB, said before anything is sent (a hint: the worker
// decides; the field is ../../../file-field.tsx).
// The page works out the file's SHA-256, asks Studio's server where to put it (./actions.ts, with the
// type, the size and the digest only), then `PUT`s the bytes there itself, with exactly the ticket's
// headers (../../../send-file.ts), to the one storage origin its CSP names (T15). Once the file is there, the image's page follows its check.
// A `PUT` that fails offers a retry, which asks again under the same key: a fresh URL for the same
// image while its file hasn't arrived, or the image's page once it has (the contract's replay). Until
// then the file is the one chosen, named and no longer offered to change: another one starts
// from the library. The ticket lives only in this function's scope while it's sent: never in the
// page's state, its address, a cookie or a log. The upload needs the page's scripts, so its button
// waits for them; the file is read from its field at each send, so one chosen before the scripts ran
// is the one sent.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type SyntheticEvent } from "react";

import { CONTENT_TYPES } from "../../../../../src/photos.ts";
import { t } from "../../../../../src/strings.ts";
import { fileProblem } from "../../../../../src/upload.ts";
import { FileField } from "../../../file-field.tsx";
import { Leave } from "../../../leave.tsx";
import { useHydrated } from "../../../../use-hydrated.ts";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { afterNoAnswer, factsFor, newCommand, putFile, stateToSend } from "../../../send-file.ts";
import type { UploadState } from "../../../upload-steps.ts";
import { ticketStep, type PageOutcome } from "./actions.ts";

type Phase =
  | { readonly kind: "idle" }
  | { readonly kind: "preparing" }
  | { readonly kind: "sending" }
  /** The `PUT` failed (its image, and whether its file may have arrived, are PhotoUpload's own). */
  | { readonly kind: "putFailed" }
  | Exclude<PageOutcome, { readonly kind: "ticket" | "arrived" | "file" | "ended" }>;

/** The photo whose file isn't known to have arrived. */
interface Interrupted {
  readonly image: string;
  /** Its `PUT` got no answer: the file may have arrived. */
  readonly maybe: boolean;
}

const PROBLEM_WORDS = {
  none: "photos.upload.missingFile",
  type: "photos.upload.badType",
  size: "photos.upload.tooLarge",
  empty: "photos.upload.empty",
  unreadable: "photos.upload.unreadable",
} as const;

export function PhotoUpload() {
  const hydrated = useHydrated();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<keyof typeof PROBLEM_WORDS | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  // The image whose file didn't reach storage, while its send can be taken up again.
  const [interrupted, setInterrupted] = useState<Interrupted | null>(null);
  // The name of the file in the field, as the page shows it: the field itself holds the file, one
  // chosen before the page's scripts ran included.
  const [fileName, setFileName] = useState<string | null>(null);
  useEffect(() => {
    const chosen = input.current?.files?.[0];
    if (chosen !== undefined) setFileName(chosen.name);
  }, []);
  // The key and the image it made: kept for this page while the file is the same (../../../upload-steps.ts). The
  // page makes its first key itself, once each time it's shown (one shown again from the browser's
  // history starts over), so a send whose answer never came back goes again under the same key.
  const [first] = useState<UploadState>(newCommand);
  const command = useRef<UploadState>(first);
  // The file last sent under that key.
  const sentFile = useRef<string | null>(null);
  const busy = phase.kind === "preparing" || phase.kind === "sending";

  // A send that ended takes the focus to what it says; a file refused, to its field. Each request is
  // its own object, so the same target asked twice is focused twice.
  const [focus, setFocus] = useState<{ readonly on: "result" | "file" } | null>(null);
  const setFocusOn = (on: "result" | "file") => {
    setFocus({ on });
  };
  useEffect(() => {
    if (focus !== null) document.getElementById(focus.on === "result" ? "result-title" : "field-file")?.focus();
  }, [focus]);

  async function send(): Promise<void> {
    const file = input.current?.files?.[0] ?? null;
    const wrong = fileProblem(file, CONTENT_TYPES);
    if (wrong !== null || file === null) {
      setInterrupted(null);
      setProblem(wrong ?? "none");
      setFocusOn("file");
      return;
    }
    setProblem(null);
    setPhase({ kind: "preparing" });
    // Moved or changed on the computer since it was chosen, a file can't be read: nothing is asked.
    const facts = await factsFor(file).catch(() => null);
    if (facts === null) {
      setInterrupted(null);
      setPhase({ kind: "idle" });
      setProblem("unreadable");
      setFocusOn("file");
      return;
    }
    const now = JSON.stringify(facts);
    command.current = stateToSend(command.current, sentFile.current, now);
    sentFile.current = now;
    let outcome: PageOutcome;
    try {
      outcome = await ticketStep(command.current, facts);
    } catch {
      // Studio's own server didn't answer: the send may have made an image, and stays in doubt; the
      // same file sends the same key.
      command.current = afterNoAnswer(command.current);
      setInterrupted(null);
      setPhase({ kind: "unknown", state: command.current });
      setFocusOn("result");
      return;
    }
    if (outcome.kind === "ended") {
      // The session ended: nothing was asked, and the sign-in says why.
      router.replace(outcome.to);
      return;
    }
    command.current = outcome.state;
    switch (outcome.kind) {
      case "ticket": {
        setPhase({ kind: "sending" });
        const image = outcome.ticket.id;
        const took = await putFile(outcome.ticket, file);
        if (took === true) {
          router.push(imageHref(image));
          return;
        }
        setInterrupted({ image, maybe: took === null });
        setPhase({ kind: "putFailed" });
        setFocusOn("result");
        return;
      }
      case "arrived":
        router.push(outcome.made === null ? "/catalogue/photos" : imageHref(outcome.made));
        return;
      case "file":
        setInterrupted(null);
        setPhase({ kind: "idle" });
        setProblem(outcome.problem);
        setFocusOn("file");
        return;
      default:
        setInterrupted(null);
        setPhase(outcome);
        setFocusOn("result");
    }
  }

  const onSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!busy) void send();
  };
  const label =
    phase.kind === "preparing"
      ? "photos.upload.preparing"
      : phase.kind === "sending"
        ? "photos.upload.sending"
        : interrupted === null
          ? "photos.upload.submit"
          : "photos.upload.retry";
  // A photo was created, or may have been: leaving no longer cancels it.
  const started = interrupted !== null || ("state" in phase && phase.state.unanswered !== undefined);

  return (
    <>
      <ResultPanel phase={phase} interrupted={interrupted} />
      <form className="edit-form" onSubmit={onSubmit} noValidate aria-label={t("photos.upload.title")}>
        <FileField
          label={t("photos.upload.fileLabel")}
          field={input}
          types={CONTENT_TYPES}
          fileName={fileName}
          held={interrupted !== null}
          problem={problem === null ? null : t(PROBLEM_WORDS[problem])}
          help={t("photos.upload.fileHelp")}
          disabled={busy}
          onChoose={(chosen) => {
            setFileName(chosen?.name ?? null);
            setProblem(null);
            if (!busy) setPhase({ kind: "idle" });
          }}
        >
          <p>{t("photos.upload.rightsNote")}</p>
        </FileField>
        {hydrated ? null : (
          <p id="upload-waiting" className="secondary">
            {t("photos.upload.waiting")}
          </p>
        )}
        <div className="actions-row">
          <button
            type="submit"
            className="primary"
            disabled={!hydrated || busy}
            aria-describedby={hydrated ? undefined : "upload-waiting"}
          >
            {t(label)}
          </button>
          {interrupted === null ? null : (
            <Link className="secondary-button" href={imageHref(interrupted.image)} prefetch={false}>
              {t("photos.upload.seeImage")}
            </Link>
          )}
          <Leave href="/catalogue/photos" pending={busy} words={started ? t("photos.upload.back") : null} />
        </div>
      </form>
    </>
  );
}

const imageHref = (id: string) => `/catalogue/photos/${encodeURIComponent(id)}`;

/** How the last send ended, when it didn't go to the image: over the form. A send
 * taken up again keeps what became of its file until it ends. */
function ResultPanel({ phase, interrupted }: { readonly phase: Phase; readonly interrupted: Interrupted | null }) {
  switch (phase.kind) {
    case "idle":
      return null;
    case "preparing":
    case "sending":
    case "putFailed":
      return interrupted === null ? null : (
        <StatusPanel
          tone={interrupted.maybe ? "neutral" : "critical"}
          title={t(interrupted.maybe ? "catalog.entries.problem.unknownTitle" : "photos.upload.putFailedTitle")}
          role="alert"
          titleId="result-title"
        >
          <p>{t(interrupted.maybe ? "photos.upload.putUnknown" : "photos.upload.putFailed")}</p>
        </StatusPanel>
      );
    case "unknown":
      return (
        <StatusPanel tone="neutral" title={t("photos.upload.unknownTitle")} role="alert" titleId="result-title">
          <p>{t("photos.upload.unknown")}</p>
        </StatusPanel>
      );
    case "refused":
      return (
        <StatusPanel
          tone="critical"
          title={t(phase.state.unanswered === undefined ? "photos.upload.failedTitle" : "review.notTakenTitle")}
          role="alert"
          titleId="result-title"
        >
          {phase.state.unanswered === undefined ? (
            <p>{t("common.unchangedRefused")}</p>
          ) : (
            <p className="strong">{t("common.earlier")}</p>
          )}
          <p className="secondary">{t("common.reference", { reference: phase.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </StatusPanel>
      );
    case "mismatch":
      return (
        <StatusPanel tone="critical" title={t("photos.upload.putFailedTitle")} role="alert" titleId="result-title">
          <p>{t("photos.upload.mismatch")}</p>
          <p className="secondary">{t("common.help")}</p>
          {phase.made === null ? null : (
            <Link className="secondary-button" href={imageHref(phase.made)} prefetch={false}>
              {t("photos.upload.seeImage")}
            </Link>
          )}
        </StatusPanel>
      );
    case "unconfigured":
      return (
        <StatusPanel tone="critical" title={t("photos.upload.unconfiguredTitle")} role="alert" titleId="result-title">
          <p>{t("photos.upload.unconfigured")}</p>
          <p className="secondary">{t("common.help")}</p>
        </StatusPanel>
      );
    case "forbidden":
      return (
        <Refused
          operation="createStudioCatalogUpload"
          scope="action"
          roles={phase.roles}
          reference={phase.reference}
          titleId="result-title"
          earlier={phase.state.unanswered !== undefined}
        >
          <Link className="secondary-button" href="/catalogue/photos" prefetch={false}>
            {t("photos.upload.back")}
          </Link>
        </Refused>
      );
  }
}
