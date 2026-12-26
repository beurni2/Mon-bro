// B02's controller: the reducer (machine.ts), the API's two calls, the secure storage, and a clock
// that ticks only while the resend or a rate limit's wait runs. A verification left halfway is kept
// on the phone until its code expires, so reopening the app resumes it (B02 / Vérification
// interrompue). Whatever goes wrong underneath (storage, a crash in a call), a step that was sent
// always settles: on its answer, or on "Le service ne répond pas".
import { useCallback, useEffect, useReducer, useState } from "react";

import { requestCode, verifyCode, type Result } from "../session/api.ts";
import { useSession } from "../session/SessionProvider.tsx";
import { clearPending, installationId, readPending, savePending } from "../session/storage.ts";
import { toE164 } from "../ui/fields.ts";
import { secondsLeft, secondsUntil, stopwatch } from "./clock.ts";
import { failureOf, initial, reduce, type Failure } from "./machine.ts";

/** `onDone` runs once signed in, with the step still busy, so it can read what it needs before the
 * screen leaves (the profile, for B03). */
export function useSignIn(onDone: () => void | Promise<void>) {
  const [state, dispatch] = useReducer(reduce, undefined, () => initial());
  const [now, setNow] = useState(stopwatch);
  const { signedIn } = useSession();

  useEffect(() => {
    let live = true;
    readPending().then(
      (pending) => {
        if (!live || !pending) return;
        // Kept by the time of day (storage.ts): what passed since then is taken off the stopwatch.
        const at = stopwatch();
        setNow(at);
        dispatch({ type: "resume", ...pending, receivedAt: at - (Date.now() - pending.receivedAt) });
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);

  const resendIn = state.step === "code" ? secondsUntil(state.challenge.resend_available_at, state.anchor, now) : 0;
  const waitLeft = state.step === "done" ? 0 : secondsLeft(state.blockedUntil, now);
  const waitRuns = state.step !== "done" && state.blockedUntil !== null;

  useEffect(() => {
    if (resendIn <= 0 && !waitRuns) return;
    const timer = setInterval(() => {
      setNow(stopwatch());
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [resendIn, waitRuns]);

  useEffect(() => {
    if (waitRuns && waitLeft === 0) dispatch({ type: "waitOver", at: now });
  }, [waitRuns, waitLeft, now]);

  const fail = useCallback((failure: Failure, waitSeconds?: number) => {
    const at = stopwatch();
    setNow(at);
    dispatch({ type: "failed", failure, waitSeconds: waitSeconds ?? null, at, failedAt: Date.now() });
  }, []);

  const refused = useCallback(
    (result: Exclude<Result<unknown>, { ok: true }>) => {
      if (result.kind === "offline") fail("offline");
      else fail(failureOf(result.error?.code), result.error?.retry_after_seconds);
    },
    [fail],
  );

  const ask = useCallback(
    async (national: string) => {
      const phone = toE164(national);
      if (!phone) return;
      try {
        const result = await requestCode({ phone, installation_id: await installationId() });
        if (!result.ok) {
          refused(result);
          return;
        }
        const receivedAt = stopwatch();
        setNow(receivedAt);
        // Kept with the time of day: the next launch counts from there (storage.ts).
        await savePending({ phone: national, challenge: result.value, receivedAt: Date.now() }).catch(() => undefined);
        dispatch({ type: "challenge", phone: national, challenge: result.value, receivedAt });
      } catch {
        fail("unavailable");
      }
    },
    [fail, refused],
  );

  const submitPhone = useCallback(() => {
    const at = stopwatch();
    if (state.step !== "number" || state.busy || secondsLeft(state.blockedUntil, at) > 0) return;
    dispatch({ type: "submitPhone", at });
    if (toE164(state.phone)) void ask(state.phone);
  }, [state, ask]);

  const resend = useCallback(() => {
    const at = stopwatch();
    if (state.step !== "code" || state.busy || state.resending || resendIn > 0) return;
    if (secondsLeft(state.blockedUntil, at) > 0) return;
    dispatch({ type: "resend", at });
    void ask(state.phone);
  }, [state, ask, resendIn]);

  const submitCode = useCallback(async () => {
    const at = stopwatch();
    if (state.step !== "code" || state.busy || state.resending) return;
    if (secondsLeft(state.blockedUntil, at) > 0) return;
    dispatch({ type: "submitCode", at });
    if (state.code.length !== 6) return;
    try {
      const result = await verifyCode({
        challenge_id: state.challenge.challenge_id,
        code: state.code,
        installation_id: await installationId(),
        client: "app",
      });
      if (!result.ok) {
        refused(result);
        return;
      }
      const { session } = result.value;
      await signedIn({
        access_token: session.access_token,
        access_expires_at: session.access_expires_at,
        refresh_token: session.refresh_token,
        refresh_expires_at: session.refresh_expires_at,
        phone_suffix: state.challenge.phone_suffix,
      });
    } catch {
      fail("unavailable");
      return;
    }
    await clearPending().catch(() => undefined);
    await Promise.resolve()
      .then(onDone)
      .catch(() => undefined);
    dispatch({ type: "signedIn" });
  }, [state, fail, refused, signedIn, onDone]);

  const changeNumber = useCallback(() => {
    if (state.step !== "code" || state.busy || state.resending) return;
    void clearPending().catch(() => undefined);
    dispatch({ type: "changeNumber" });
  }, [state]);

  return {
    state,
    resendIn,
    waitLeft,
    setPhone: (phone: string) => {
      dispatch({ type: "phone", phone });
    },
    setCode: (code: string) => {
      dispatch({ type: "code", code });
    },
    submitPhone,
    submitCode: () => void submitCode(),
    resend,
    changeNumber,
  };
}
