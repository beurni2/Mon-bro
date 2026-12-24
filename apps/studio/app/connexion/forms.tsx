"use client";
// The sign-in steps, each with its title, its line and its card: handoff 2's F21 (the number), F22
// (the SMS code), F23 (the enrolment), F24 (the account locked) and F25 (no access), and handoff 1's
// F46 (the authenticator's code). Each form posts to its server action (./actions.ts) and shows what
// comes back: an inline message tied to its field (aria-describedby), focus moved to the field at fault.
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { countdown } from "../../src/format.ts";
import { PHONE_LENGTH } from "../../src/phone.ts";
import { codeDigits, nextCode, type StepResult } from "../../src/steps.ts";
import { t } from "../../src/strings.ts";
import { StatusPanel } from "../(studio)/status.tsx";
import { Icon } from "../icons.tsx";
import { useHydrated } from "../use-hydrated.ts";
import { useStep } from "../use-step.ts";
import {
  requestCode,
  resendCode,
  restart,
  startEnrolment,
  verifyCode,
  verifySecondFactor,
  type EnrolmentResult,
} from "./actions.ts";
import { Doing } from "../interrupted.tsx";

export type Step = "phone" | "code" | "secondFactor";

const NOTHING: StepResult = {};

/** A step's title and the line under it; the title takes focus when it replaces the step (T51). */
function Head({
  title,
  line,
  lineId,
  focused = false,
}: {
  readonly title: string;
  readonly line?: string;
  /** For the field the line describes. */
  readonly lineId?: string;
  readonly focused?: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focused) heading.current?.focus();
  }, [focused]);
  return (
    <div className="signin-head">
      <h1 ref={heading} tabIndex={-1}>
        {title}
      </h1>
      {line === undefined ? null : (
        <p id={lineId} className="secondary">
          {line}
        </p>
      )}
    </div>
  );
}

/** A question answered in place: no help page exists. */
function Help({ question, children }: { readonly question: string; readonly children: ReactNode }) {
  return (
    <details className="help">
      <summary>{question}</summary>
      <p>{children}</p>
    </details>
  );
}

/** Focuses the field a message belongs to, once the message arrives, its caret after what it holds. */
function useFocusOnError(result: StepResult, ref: React.RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    const element = ref.current;
    if (result.field === undefined || element === null) return;
    element.focus();
    const end = element.value.length;
    element.setSelectionRange(end, end);
  }, [result, ref]);
}

function Message({ id, result }: { readonly id: string; readonly result: StepResult }) {
  return (
    <p id={id} className="field-error" role="alert">
      {result.message ?? null}
    </p>
  );
}

/**
 * The number (F21), or the number asked again after an account without Studio's access (F25): the
 * refusal at the field until something is typed, and who can give the access under the card. The
 * number refused isn't shown back: nothing of a refused sign-in is kept (T21).
 */
export function PhoneStep({ notice, refused = false }: { readonly notice?: string; readonly refused?: boolean }) {
  const [result, action, pending] = useStep(requestCode, NOTHING);
  const [typing, setTyping] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useFocusOnError(result, input);
  // A number typed before the page's JavaScript ran, or kept by the browser on a reload, isn't the one refused.
  const attach = useCallback((element: HTMLInputElement | null) => {
    input.current = element;
    if (element !== null && element.value !== "") setTyping(true);
  }, []);
  const refusal = refused && !typing && result.message === undefined;
  const invalid = refusal || result.field === "phone";
  return (
    <>
      <Head title={t("signin.title")} line={t("signin.stepOf.phone")} />
      {notice === undefined ? null : (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <form action={action} className="card step" noValidate>
        <label htmlFor="phone" className="label">
          {t("signin.phone.label")}
        </label>
        <div className={invalid ? "phone-field invalid" : "phone-field"}>
          <span id="phone-prefix" className="prefix">
            {t("signin.phone.prefix")}
          </span>
          <input
            ref={attach}
            id="phone"
            name="phone"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            maxLength={PHONE_LENGTH}
            defaultValue={result.typed}
            required
            aria-invalid={invalid}
            aria-describedby="phone-prefix phone-error"
            onInput={() => {
              setTyping(true);
            }}
            autoFocus
          />
        </div>
        <Message id="phone-error" result={refusal ? { message: t("signin.notStaff") } : result} />
        <button type="submit" className="primary" disabled={pending}>
          <Doing pending={pending} busy={t("signin.sending")}>
            {t("signin.phone.submit")}
          </Doing>
        </button>
      </form>
      {refused ? (
        <p className="secondary">{t("signin.phone.helpBody")}</p>
      ) : (
        <div className="signin-help">
          <Help question={t("signin.phone.help")}>{t("signin.phone.helpBody")}</Help>
        </div>
      )}
    </>
  );
}

/** Keeps the caret at the end of the code, so that a click on a cell can't edit a digit in the
 * middle while the cells show another (the input lies unseen over them). */
function caretToEnd(element: HTMLInputElement) {
  const end = element.value.length;
  if (element.selectionStart !== end || element.selectionEnd !== end) element.setSelectionRange(end, end);
}

/** Writes the field's new digits back into it and gives them to the cells. */
function keepDigits(element: HTMLInputElement, previous: string): string {
  const next = nextCode(previous, element.value);
  if (element.value !== next) element.value = next;
  return next;
}

/**
 * The six-digit code: one input, which takes the six digits typed or pasted at once ("123 456"
 * included) and keeps only digits, over six cells that show them (F46; B02's "une seule saisie
 * logique"). The digits show, not dots: a code lasts seconds and works only with the step's token,
 * which Studio's server holds, and seeing them lets the operator check a try that counts towards
 * the lock (docs/plans/stage-0-web-studio-frames.md, D5).
 * - The input holds its own value and the cells follow it, so digits typed before the page's
 *   JavaScript ran stay when it does.
 * - The caret stays at the end, and digits typed or pasted into a full field start a new code
 *   (src/steps.ts, nextCode): after a wrong code, the next one goes straight in.
 */
function CodeField({
  label,
  instruction = false,
  describedBy,
  result,
}: {
  readonly label: string;
  /** The label is a sentence that says what to type (F46), set as body text rather than a field name. */
  readonly instruction?: boolean;
  /** The id of a line that says more about the code, read with the field. */
  readonly describedBy?: string;
  readonly result: StepResult;
}) {
  const input = useRef<HTMLInputElement>(null);
  useFocusOnError(result, input);
  const hydrated = useHydrated();
  const [value, setValue] = useState(() => codeDigits(result.typed ?? ""));
  // Once the page's JavaScript runs, the cells show what the field already holds.
  const attach = useCallback((element: HTMLInputElement | null) => {
    input.current = element;
    if (element !== null) setValue(keepDigits(element, ""));
  }, []);
  const invalid = result.field === "code";
  return (
    <div className="code-field">
      <label htmlFor="code" className={instruction ? undefined : "label"}>
        {label}
      </label>
      <div className={invalid ? "digits invalid" : "digits"} data-cells={hydrated}>
        <input
          ref={attach}
          id="code"
          name="code"
          className="code-input"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={64}
          defaultValue={codeDigits(result.typed ?? "")}
          onChange={(event) => {
            setValue(keepDigits(event.currentTarget, value));
            caretToEnd(event.currentTarget);
          }}
          onSelect={(event) => {
            caretToEnd(event.currentTarget);
          }}
          required
          aria-invalid={invalid}
          aria-describedby={describedBy === undefined ? "code-error" : `${describedBy} code-error`}
          autoFocus
        />
        {hydrated
          ? [0, 1, 2, 3, 4, 5].map((index) => (
              <span
                key={index}
                className="digit"
                aria-hidden="true"
                data-next={index === value.length ? "" : undefined}
              >
                {value[index] ?? ""}
              </span>
            ))
          : null}
      </div>
      <Message id="code-error" result={result} />
    </div>
  );
}

export function CodeStep({ suffix, resendInSeconds }: { readonly suffix: string; readonly resendInSeconds: number }) {
  const [result, action, pending] = useStep(verifyCode, NOTHING);
  return (
    <>
      <Head title={t("signin.code.title")} line={t("signin.stepOf.code", { suffix })} lineId="code-sent" />
      <div className="card step">
        <form action={action} className="step" noValidate>
          <CodeField label={t("signin.code.label")} describedBy="code-sent" result={result} />
          <button type="submit" className="primary" disabled={pending}>
            <Doing pending={pending} busy={t("signin.checking")}>
              {t("signin.code.submit")}
            </Doing>
          </button>
        </form>
        <Resend initialSeconds={resendInSeconds} />
        <ChangeNumber />
      </div>
    </>
  );
}

/** Each resend's answer, numbered so that its countdown starts again. */
interface Round extends StepResult {
  readonly round: number;
}

const FIRST: Round = { round: 0 };

async function resendAgain(previous: Round): Promise<Round> {
  return { ...(await resendCode()), round: previous.round + 1 };
}

/** "Recevoir un nouveau code", unlocked when the server's resend time comes: the page's, or the one a
 * refused resend gave. A resend that failed otherwise can be asked again at once. */
function Resend({ initialSeconds }: { readonly initialSeconds: number }) {
  const [result, action, pending] = useStep(resendAgain, FIRST);
  const seconds = result.message === undefined ? initialSeconds : (result.retryAfter ?? 0);
  return (
    <form action={action} className="resend">
      {result.notice !== undefined ? (
        <p className="notice" role="status">
          {result.notice}
        </p>
      ) : null}
      {result.message !== undefined ? (
        <p className="field-error" role="alert">
          {result.message}
        </p>
      ) : null}
      <ResendButton key={`${String(initialSeconds)}:${String(result.round)}`} seconds={seconds} pending={pending} />
    </form>
  );
}

/** The count starts from the wait the server gave (T1); the browser's clock only measures the
 * seconds since. A new wait or a new answer mounts a new count (Resend's key). While it runs the
 * button is disabled as F22 draws it: dashed, with its clock and the time left. */
function ResendButton({ seconds, pending }: { readonly seconds: number; readonly pending: boolean }) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    if (seconds <= 0) return;
    const start = performance.now();
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil(seconds - (performance.now() - start) / 1000));
      setLeft(remaining);
      if (remaining === 0) clearInterval(timer);
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [seconds]);
  return (
    <>
      <button type="submit" className="secondary-button" disabled={pending || left > 0}>
        {left > 0 ? <Icon name="clock" /> : null}
        {left > 0 ? t("signin.code.resendIn", { time: countdown(left) }) : t("signin.code.resend")}
      </button>
      {left > 0 ? <p className="secondary">{t("signin.code.resendNote")}</p> : null}
    </>
  );
}

/** Back to the number, forgetting the steps so far. */
function Restart({ form, button, words }: { readonly form: string; readonly button: string; readonly words: string }) {
  const [, action] = useStep(restart, null);
  return (
    <form action={action} className={form}>
      <button type="submit" className={button}>
        {words}
      </button>
    </form>
  );
}

/** "Modifier le numéro", under a step's form. */
const ChangeNumber = () => <Restart form="restart" button="link-button" words={t("signin.code.changeNumber")} />;

/** The third step: the authenticator's code (F46), or the authenticator added first when the account
 * has none (F23). Its last wrong code locks the account, which ends the step (F24). */
export function SecondFactorStep({ suffix, enrol }: { readonly suffix: string; readonly enrol: boolean }) {
  const [result, action, pending] = useStep(verifySecondFactor, NOTHING);
  if (result.locked === true) return <Locked />;
  if (enrol) {
    return (
      <>
        <Head title={t("signin.enrol.title")} line={t("signin.stepOf.enrol")} />
        <div className="card step">
          <Enrolment />
          <form action={action} className="step" noValidate>
            <CodeField label={t("signin.enrol.code")} result={result} />
            <button type="submit" className="primary" disabled={pending}>
              <Doing pending={pending} busy={t("signin.checking")}>
                {t("signin.enrol.submit")}
              </Doing>
            </button>
          </form>
          <ChangeNumber />
        </div>
      </>
    );
  }
  return (
    <>
      <Head title={t("signin.verifyTitle")} line={t("signin.stepOf.secondFactor")} />
      <section className="card verified" aria-labelledby="verified-title">
        <h2 id="verified-title" className="with-icon">
          <Icon name="check" />
          {t("signin.code.verified")}
        </h2>
        <p className="secondary">{t("signin.code.sent", { suffix })}</p>
        <ChangeNumber />
      </section>
      <section className="card step" aria-labelledby="second-factor-title">
        <h2 id="second-factor-title">{t("signin.secondFactor.card")}</h2>
        <form action={action} className="step" noValidate>
          <CodeField label={t("signin.secondFactor.label")} instruction result={result} />
          <button type="submit" className="primary" disabled={pending}>
            <Doing pending={pending} busy={t("signin.checking")}>
              {t("signin.secondFactor.submit")}
            </Doing>
          </button>
        </form>
        <Help question={t("signin.secondFactor.help")}>{t("signin.secondFactor.helpBody")}</Help>
      </section>
      <p className="secondary">{t("signin.secondFactor.finish")}</p>
    </>
  );
}

/** Too many wrong codes: nothing more to type, who can unlock the account, and the way back (F24). */
function Locked() {
  return (
    <>
      <Head title={t("signin.secondFactor.lockedTitle")} focused />
      <StatusPanel tone="critical" role="alert" titleId="locked-title" title={t("signin.secondFactor.locked")}>
        <p>{t("signin.secondFactor.lockedNext")}</p>
      </StatusPanel>
      <Restart form="stack" button="secondary-button wide" words={t("signin.secondFactor.lockedBack")} />
    </>
  );
}

const NO_KEY: EnrolmentResult = {};

/** The authenticator's key, shown once, on the operator's ask (F23): the QR code beside the key, its
 * time limit and what to do with it. */
function Enrolment() {
  const [result, action, pending] = useStep(startEnrolment, NO_KEY);
  // The key takes the place of the button that asked for it, and the focus with it (T51).
  const key = useRef<HTMLParagraphElement>(null);
  const shown = result.secret !== undefined;
  useEffect(() => {
    if (shown) key.current?.focus();
  }, [shown]);
  if (result.qrSvg !== undefined && result.secret !== undefined) {
    return (
      <div className="enrol-key">
        <div
          className="qr"
          role="img"
          aria-label={t("signin.enrol.qr")}
          dangerouslySetInnerHTML={{ __html: result.qrSvg }}
        />
        <div className="enrol-text">
          <p ref={key} tabIndex={-1} className="label">
            {t("signin.enrol.key")}
          </p>
          <p className="secret">
            <code>
              {result.secret.split(" ").map((group, index) => (
                <Fragment key={index}>
                  {index > 0 ? " " : null}
                  <span>{group}</span>
                </Fragment>
              ))}
            </code>
          </p>
          {result.until === undefined ? null : <p>{t("signin.enrol.until", { time: result.until })}</p>}
          <p>{t("signin.enrol.once")}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="enrol">
      <p>{t("signin.enrol.intro")}</p>
      <form action={action}>
        {result.message !== undefined ? (
          <p className="field-error" role="alert">
            {result.message}
          </p>
        ) : null}
        <button type="submit" className="secondary-button" disabled={pending}>
          {t("signin.enrol.start")}
        </button>
      </form>
    </div>
  );
}
