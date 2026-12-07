"use client";
// The sign-in steps' cards and forms (handoff 1's F46). Each form posts to its server action
// (./actions.ts) and shows what comes back: an inline message tied to its field
// (aria-describedby), focus moved to the field at fault.
import { useActionState, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { duration } from "../../src/format.ts";
import { codeDigits, type StepResult } from "../../src/steps.ts";
import { t } from "../../src/strings.ts";
import { Icon } from "../icons.tsx";
import {
  requestCode,
  resendCode,
  restart,
  startEnrolment,
  verifyCode,
  verifySecondFactor,
  type EnrolmentResult,
} from "./actions.ts";

export type Step = "phone" | "code" | "secondFactor";

const NOTHING: StepResult = {};

/** Focuses the field a message belongs to, once the message arrives. */
function useFocusOnError(result: StepResult, ref: React.RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    if (result.field !== undefined) ref.current?.focus();
  }, [result, ref]);
}

const noSubscription = () => () => undefined;

/** True once the page's JavaScript runs: until then the code field is a plain input, so the form
 * works without it. */
function useHydrated(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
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
    <form action={action} className="card step" noValidate>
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

/**
 * The six-digit code: one input, which takes the six digits typed or pasted at once ("123 456"
 * included) and keeps only digits, over six cells that show them (F46; B02's "une seule saisie
 * logique"). The digits show, not dots: a code lasts seconds and works only with the step's token,
 * which Studio's server holds, and seeing them lets the operator check a try that counts towards
 * the lock (docs/plans/stage-0-web-studio-frames.md, D5).
 */
function CodeField({
  label,
  hint,
  instruction = false,
  result,
}: {
  readonly label: string;
  readonly hint?: string;
  /** The label is a sentence that says what to type (F46), set as body text rather than a field name. */
  readonly instruction?: boolean;
  readonly result: StepResult;
}) {
  const input = useRef<HTMLInputElement>(null);
  useFocusOnError(result, input);
  const hydrated = useHydrated();
  const [value, setValue] = useState(() => codeDigits(result.typed ?? ""));
  const invalid = result.field === "code";
  const described = hint === undefined ? "code-error" : "code-hint code-error";
  return (
    <div className="code-field">
      <label htmlFor="code" className={instruction ? undefined : "label"}>
        {label}
      </label>
      {hint === undefined ? null : (
        <p id="code-hint" className="secondary">
          {hint}
        </p>
      )}
      <div className={invalid ? "digits invalid" : "digits"} data-cells={hydrated}>
        <input
          ref={input}
          id="code"
          name="code"
          className="code-input"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={12}
          value={value}
          onChange={(event) => {
            setValue(codeDigits(event.target.value));
          }}
          required
          aria-invalid={invalid}
          aria-describedby={described}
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
  const [result, action, pending] = useActionState(verifyCode, NOTHING);
  return (
    <section className="card step" aria-labelledby="code-title">
      <h2 id="code-title">{t("signin.code.title")}</h2>
      <p className="destination" role="status">
        {t("signin.code.sent", { suffix })}
      </p>
      <form action={action} className="step" noValidate>
        <CodeField label={t("signin.code.label")} hint={t("signin.code.hint")} result={result} />
        <button type="submit" className="primary" disabled={pending}>
          {pending ? t("signin.checking") : t("signin.code.submit")}
        </button>
      </form>
      <Resend initialSeconds={resendInSeconds} />
      <ChangeNumber />
    </section>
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
      <button type="submit" className="secondary-button" disabled={pending || left > 0}>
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

/** "Modifier le numéro": back to the number, forgetting the steps so far. */
function ChangeNumber() {
  return (
    <form action={restart} className="restart">
      <button type="submit" className="link-button">
        {t("signin.code.changeNumber")}
      </button>
    </form>
  );
}

export function SecondFactorStep({ suffix, enrol }: { readonly suffix: string; readonly enrol: boolean }) {
  const [result, action, pending] = useActionState(verifySecondFactor, NOTHING);
  return (
    <>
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
        {enrol ? <Enrolment /> : null}
        <form action={action} className="step" noValidate>
          <CodeField label={t("signin.secondFactor.label")} instruction result={result} />
          <button type="submit" className="primary" disabled={pending}>
            {pending ? t("signin.checking") : t("signin.secondFactor.submit")}
          </button>
        </form>
        <details className="help">
          <summary>{t("signin.secondFactor.help")}</summary>
          <p>{t("signin.secondFactor.helpBody")}</p>
        </details>
      </section>
      <p className="secondary">{t("signin.secondFactor.finish")}</p>
    </>
  );
}

const NO_KEY: EnrolmentResult = {};

function Enrolment() {
  const [result, action, pending] = useActionState(startEnrolment, NO_KEY);
  return (
    <div className="enrol">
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
    </div>
  );
}
