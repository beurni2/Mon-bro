"use client";
// The sign-in steps' forms. Each posts to its server action (./actions.ts) and shows what comes
// back: an inline message tied to its field (aria-describedby), focus moved to the field at fault.
import { useActionState, useEffect, useRef, useState } from "react";

import { t } from "../../src/strings.ts";
import { duration } from "../../src/format.ts";
import {
  requestCode,
  resendCode,
  restart,
  startEnrolment,
  verifyCode,
  verifySecondFactor,
  type EnrolmentResult,
  type StepResult,
} from "./actions.ts";

const NOTHING: StepResult = {};

export function Steps({ current }: { readonly current: "phone" | "code" | "secondFactor" }) {
  const order = ["phone", "code", "secondFactor"] as const;
  const at = order.indexOf(current);
  return (
    <ol className="steps" aria-label={t("signin.steps.label")}>
      {order.map((step, index) => (
        <li key={step} className={index === at ? "current" : index < at ? "done" : undefined}>
          <span aria-hidden="true" className="step-mark">
            {index < at ? "\u2713" : index + 1}
          </span>
          <span>{t(`signin.steps.${step}`)}</span>
          <span className="visually-hidden">
            {index === at ? t("signin.steps.current") : index < at ? t("signin.steps.done") : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Focuses the field a message belongs to, once the message arrives. */
function useFocusOnError(result: StepResult, ref: React.RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    if (result.field !== undefined) ref.current?.focus();
  }, [result, ref]);
}

function Message({ id, result }: { readonly id: string; readonly result: StepResult }) {
  return (
    <p id={id} className="field-error" role="alert">
      {result.message ?? null}
    </p>
  );
}

export function PhoneStep() {
  const [result, action, pending] = useActionState(requestCode, NOTHING);
  const input = useRef<HTMLInputElement>(null);
  useFocusOnError(result, input);
  const invalid = result.field === "phone";
  return (
    <form action={action} className="step" noValidate>
      <label htmlFor="phone" className="label">
        {t("signin.phone.label")}
      </label>
      <p id="phone-hint" className="secondary">
        {t("signin.phone.hint")}
      </p>
      <div className={invalid ? "phone-field invalid" : "phone-field"}>
        <span id="phone-prefix" className="prefix">
          <span aria-hidden="true">{t("signin.phone.prefix")}</span>
          <span className="visually-hidden">{t("signin.phone.prefixLabel")}</span>
        </span>
        <input
          ref={input}
          id="phone"
          name="phone"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          maxLength={14}
          defaultValue={result.typed}
          required
          aria-invalid={invalid}
          aria-describedby="phone-prefix phone-hint phone-error"
          autoFocus
        />
      </div>
      <Message id="phone-error" result={result} />
      <button type="submit" className="primary" disabled={pending}>
        {pending ? t("signin.sending") : t("signin.phone.submit")}
      </button>
    </form>
  );
}

function CodeField({ label, result }: { readonly label: string; readonly result: StepResult }) {
  const input = useRef<HTMLInputElement>(null);
  useFocusOnError(result, input);
  const invalid = result.field === "code";
  return (
    <>
      <label htmlFor="code" className="label">
        {label}
      </label>
      <input
        ref={input}
        id="code"
        name="code"
        className={invalid ? "code-input invalid" : "code-input"}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={12}
        defaultValue={result.typed}
        required
        aria-invalid={invalid}
        aria-describedby="code-error"
        autoFocus
      />
      <Message id="code-error" result={result} />
    </>
  );
}

export function CodeStep({ suffix, resendInSeconds }: { readonly suffix: string; readonly resendInSeconds: number }) {
  const [result, action, pending] = useActionState(verifyCode, NOTHING);
  return (
    <>
      <form action={action} className="step" noValidate>
        <h2>{t("signin.code.title")}</h2>
        <p className="destination" role="status">
          {t("signin.code.sent", { suffix })}
        </p>
        <CodeField label={t("signin.code.label")} result={result} />
        <button type="submit" className="primary" disabled={pending}>
          {pending ? t("signin.checking") : t("signin.code.submit")}
        </button>
      </form>
      <Resend initialSeconds={resendInSeconds} />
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

/** "Recevoir un nouveau code", unlocked when the server's resend time comes. */
function Resend({ initialSeconds }: { readonly initialSeconds: number }) {
  const [result, action, pending] = useActionState(resendAgain, FIRST);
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
      <ResendButton
        key={`${String(initialSeconds)}:${String(result.round)}`}
        seconds={initialSeconds}
        pending={pending}
      />
    </form>
  );
}

/** The count starts from the wait the server gave (T1); the browser's clock only measures the
 * seconds since. A new wait or a new answer mounts a new count (Resend's key). */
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
      <button type="submit" className="text-button" disabled={pending || left > 0}>
        {t("signin.code.resend")}
      </button>
      {left > 0 ? (
        <p className="secondary" aria-live="off">
          {t("signin.code.resendIn", { time: duration(left) })}
        </p>
      ) : null}
    </>
  );
}

export function SecondFactorStep({ enrol }: { readonly enrol: boolean }) {
  const [result, action, pending] = useActionState(verifySecondFactor, NOTHING);
  return (
    <>
      <h2>{enrol ? t("signin.enrol.title") : t("signin.secondFactor.title")}</h2>
      {enrol ? <Enrolment /> : null}
      <form action={action} className="step" noValidate>
        {enrol ? null : <p className="secondary">{t("signin.secondFactor.intro")}</p>}
        <CodeField label={t("signin.secondFactor.label")} result={result} />
        <button type="submit" className="primary" disabled={pending}>
          {pending ? t("signin.checking") : t("signin.secondFactor.submit")}
        </button>
      </form>
    </>
  );
}

const NO_KEY: EnrolmentResult = {};

function Enrolment() {
  const [result, action, pending] = useActionState(startEnrolment, NO_KEY);
  return (
    <section className="enrol">
      <p>{t("signin.enrol.intro")}</p>
      {result.qrSvg !== undefined && result.secret !== undefined ? (
        <div className="enrol-key">
          <div
            className="qr"
            role="img"
            aria-label={t("signin.enrol.qr")}
            dangerouslySetInnerHTML={{ __html: result.qrSvg }}
          />
          <p>{t("signin.enrol.manual")}</p>
          <p className="secret">
            <code>{result.secret}</code>
          </p>
          {result.until !== undefined ? (
            <p className="secondary">{t("signin.enrol.until", { time: result.until })}</p>
          ) : null}
          <p className="secondary">{t("signin.enrol.once")}</p>
        </div>
      ) : (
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
      )}
    </section>
  );
}

export function RestartButton({ changeNumber }: { readonly changeNumber: boolean }) {
  return (
    <form action={restart} className="restart">
      <button type="submit" className="text-button">
        {changeNumber ? t("signin.code.changeNumber") : t("signin.restart")}
      </button>
    </form>
  );
}
