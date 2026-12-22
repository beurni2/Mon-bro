"use client";
// S02 / Photothèque's upload (handoff 4's part 7, F46 and F47; cat §4.1, §4.2; ADR-046; T14, T15,
// T54): one file, JPEG, PNG or WebP, at most 10 MB, said before anything is sent (a hint: the worker
// decides). The browser's own field lies, unseen, over a button in French, so its picker, its focus
// and a file dropped on it stay the browser's.
// The page works out the file's SHA-256, asks Studio's server where to put it (./actions.ts, with the
// type, the size and the digest only), then `PUT`s the bytes there itself, with exactly the ticket's
// headers, no credentials and no referrer: the only call Studio makes to Supabase (T15), to the one
// storage origin its CSP names. Once the file is there, the image's page follows its check.
// A `PUT` that fails offers a retry, which asks again under the same key: a fresh URL for the same
// image while its file hasn't arrived, or the image's page once it has (the contract's replay). Until
// then the file is the one chosen, named and no longer offered to change (F47): another one starts
// from the library. The ticket lives only in this function's scope while it's sent: never in the
// page's state, its address, a cookie or a log. The upload needs the page's scripts, so its button
// waits for them; the file is read from its field at each send, so one chosen before the scripts ran
// is the one sent.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type SyntheticEvent } from "react";

import { unansweredAfter, unansweredOf } from "../../../../../src/command.ts";
import { CONTENT_TYPES, fileProblem, type FileProblem, type Ticket } from "../../../../../src/photos.ts";
import { t } from "../../../../../src/strings.ts";
import { Icon } from "../../../../icons.tsx";
import { useHydrated } from "../../../../use-hydrated.ts";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { ticketStep, type PageOutcome } from "./actions.ts";
import type { UploadState } from "./steps.ts";

type Phase =
  | { readonly kind: "idle" }
  | { readonly kind: "preparing" }
  | { readonly kind: "sending" }
  /** The `PUT` failed: its file may or may not have arrived (the image is PhotoUpload's own). */
  | { readonly kind: "putFailed" }
  | Exclude<PageOutcome, { readonly kind: "ticket" | "arrived" | "file" | "ended" }>;

const PROBLEM_WORDS = {
  none: "photos.upload.missingFile",
  type: "photos.upload.badType",
  size: "photos.upload.tooLarge",
  empty: "photos.upload.empty",
} as const;

/** The file's SHA-256, in lowercase hexadecimal. */
async function sha256Of(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Puts the file at the ticket's URL with exactly its headers; true once storage took it. */
async function put(ticket: Ticket, file: File): Promise<boolean> {
  try {
    const response = await fetch(ticket.url, {
      method: "PUT",
      headers: Object.fromEntries(ticket.headers.map((header) => [header.name, header.value])),
      body: file,
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** The file's facts as Studio's server is told them. */
interface SentFile {
  readonly type: string;
  readonly size: number;
  readonly sha256: string;
}

const sameFile = (a: SentFile, b: SentFile) => a.type === b.type && a.size === b.size && a.sha256 === b.sha256;

export function PhotoUpload() {
  const hydrated = useHydrated();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<FileProblem | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  // The image whose file didn't reach storage, while its send can be taken up again (F47).
  const [interrupted, setInterrupted] = useState<string | null>(null);
  // The name of the file in the field, as the page shows it: the field itself holds the file, one
  // chosen before the page's scripts ran included.
  const [fileName, setFileName] = useState<string | null>(null);
  useEffect(() => {
    const chosen = input.current?.files?.[0];
    if (chosen !== undefined) setFileName(chosen.name);
  }, []);
  // The key and the image it made: kept for this page while the file is the same (./steps.ts). The
  // page makes its first key itself, once each time it's shown (one shown again from the browser's
  // history starts over), so a send whose answer never came back goes again under the same key.
  const [first] = useState<UploadState>(() => ({ command: { key: crypto.randomUUID(), sentFor: null } }));
  const command = useRef<UploadState>(first);
  // The file last sent under that key. Another file takes a new key here: a send whose answer never
  // came back leaves the key unmarked (Studio's server marks it only in its answer, keyFor).
  const sentFile = useRef<SentFile | null>(null);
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
    const wrong = fileProblem(file);
    if (wrong !== null || file === null) {
      setInterrupted(null);
      setProblem(wrong ?? "none");
      setFocusOn("file");
      return;
    }
    setProblem(null);
    setPhase({ kind: "preparing" });
    let outcome: PageOutcome;
    let sentWith: string | undefined;
    try {
      const facts = { type: file.type, size: file.size, sha256: await sha256Of(file) };
      if (sentFile.current !== null && !sameFile(sentFile.current, facts)) {
        const { unanswered } = command.current;
        command.current = {
          command: { key: crypto.randomUUID(), sentFor: null },
          ...(unanswered === undefined ? {} : { unanswered }),
        };
      }
      sentFile.current = facts;
      sentWith = command.current.command?.key;
      outcome = await ticketStep(command.current, facts);
    } catch {
      // Studio's own server didn't answer: the send may have made an image, and stays in doubt; the
      // same file sends the same key.
      if (sentWith !== undefined) {
        const doubt = unansweredAfter(command.current.unanswered, sentWith, false);
        command.current = { ...command.current, ...unansweredOf(doubt) };
      }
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
        const image = outcome.ticket.imageId;
        if (await put(outcome.ticket, file)) {
          router.push(`/catalogue/photos/${encodeURIComponent(image)}`);
          return;
        }
        setInterrupted(image);
        setPhase({ kind: "putFailed" });
        setFocusOn("result");
        return;
      }
      case "arrived":
        router.push(
          outcome.image === null ? "/catalogue/photos" : `/catalogue/photos/${encodeURIComponent(outcome.image)}`,
        );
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

  return (
    <>
      <ResultPanel phase={phase} interrupted={interrupted !== null} />
      <form className="recordgrid" onSubmit={onSubmit} noValidate aria-label={t("photos.upload.title")}>
        <div className="stack">
          <div className="card stack">
            <h2 className="card-lead">
              <label id="file-label" htmlFor="field-file">
                {t("photos.upload.fileLabel")}
              </label>
            </h2>
            {interrupted === null ? null : <p className="code">{fileName}</p>}
            {/* Kept while a send is taken up again: the file stays in the field. */}
            <div className="field" hidden={interrupted !== null}>
              <div className={problem === null ? "file-control" : "file-control invalid"}>
                <input
                  id="field-file"
                  ref={input}
                  name="file"
                  type="file"
                  accept={CONTENT_TYPES.join(",")}
                  aria-labelledby="file-label file-button"
                  aria-invalid={problem !== null}
                  aria-describedby="file-name file-error file-help"
                  disabled={busy}
                  onChange={(event) => {
                    setFileName(event.target.files?.[0]?.name ?? null);
                    setProblem(null);
                    if (!busy) setPhase({ kind: "idle" });
                  }}
                />
                <span id="file-button" className="secondary-button" aria-hidden="true">
                  {t("photos.upload.chooseFile")}
                </span>
                <span id="file-name" className="secondary code">
                  {fileName ?? t("photos.upload.noFile")}
                </span>
              </div>
              <p id="file-error" className="field-error" role="alert">
                {problem === null ? null : t(PROBLEM_WORDS[problem])}
              </p>
              <p id="file-help" className="secondary">
                {t("photos.upload.fileHelp")}
              </p>
            </div>
            {interrupted === null ? (
              <p className="panel status neutral with-icon">
                <Icon name="lock" />
                <span>{t("photos.upload.rightsNote")}</span>
              </p>
            ) : null}
          </div>
        </div>
        <div className="stack">
          <button
            type="submit"
            className="primary wide-button"
            disabled={!hydrated || busy}
            aria-describedby={hydrated ? undefined : "upload-waiting"}
          >
            {t(label)}
          </button>
          {hydrated ? null : (
            <p id="upload-waiting" className="secondary">
              {t("photos.upload.waiting")}
            </p>
          )}
          {interrupted === null ? null : (
            <Link className="secondary-button" href={imageHref(interrupted)} prefetch={false}>
              {t("photos.upload.seeImage", { id: interrupted })}
            </Link>
          )}
          <Link
            className={interrupted === null ? "secondary-button" : "link-button centred-link"}
            href="/catalogue/photos"
            prefetch={false}
          >
            {t("photos.upload.back")}
          </Link>
        </div>
      </form>
    </>
  );
}

const imageHref = (id: string) => `/catalogue/photos/${encodeURIComponent(id)}`;

/** How the last send ended, when it didn't go to the image: across the page, over the columns. A send
 * taken up again keeps "Fichier non envoyé" until it ends. */
function ResultPanel({ phase, interrupted }: { readonly phase: Phase; readonly interrupted: boolean }) {
  switch (phase.kind) {
    case "idle":
      return null;
    case "preparing":
    case "sending":
    case "putFailed":
      return interrupted ? (
        <StatusPanel
          tone="critical"
          icon="warning"
          title={t("photos.upload.putFailedTitle")}
          role="alert"
          titleId="result-title"
        >
          <p>{t("photos.upload.putFailed")}</p>
        </StatusPanel>
      ) : null;
    case "unknown":
      return (
        <StatusPanel
          tone="critical"
          icon="clock"
          title={t("photos.upload.unknownTitle")}
          role="alert"
          titleId="result-title"
        >
          <p>{t("photos.upload.unknown")}</p>
        </StatusPanel>
      );
    case "refused":
      return (
        <StatusPanel
          tone="critical"
          icon="warning"
          title={t("photos.upload.failedTitle")}
          role="alert"
          titleId="result-title"
        >
          <p>{t(phase.state.unanswered === undefined ? "common.unchangedRefused" : "common.notTaken")}</p>
          {phase.state.unanswered === undefined ? null : <p className="strong">{t("common.earlier")}</p>}
          <p className="secondary">{t("common.reference", { reference: phase.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </StatusPanel>
      );
    case "mismatch":
      return (
        <StatusPanel
          tone="critical"
          icon="warning"
          title={t("photos.upload.putFailedTitle")}
          role="alert"
          titleId="result-title"
        >
          <p>{t("photos.upload.mismatch")}</p>
          <p className="secondary">{t("common.help")}</p>
          {phase.image === null ? null : (
            <Link className="secondary-button wide" href={imageHref(phase.image)} prefetch={false}>
              {t("photos.upload.seeImage", { id: phase.image })}
            </Link>
          )}
        </StatusPanel>
      );
    case "unconfigured":
      return (
        <StatusPanel
          tone="critical"
          icon="warning"
          title={t("photos.upload.unconfiguredTitle")}
          role="alert"
          titleId="result-title"
        >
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
        >
          <Link className="secondary-button" href="/catalogue/photos" prefetch={false}>
            {t("photos.upload.back")}
          </Link>
        </Refused>
      );
  }
}
