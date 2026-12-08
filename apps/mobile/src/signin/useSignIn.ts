// B02's controller: the reducer (machine.ts), the API's two calls, the secure storage, and a clock
// that ticks only while the resend waits. A verification left halfway is kept on the phone until
// its code expires, so reopening the app resumes it (B02 / Vérification interrompue).
import { useCallback, useEffect, useReducer, useState } from "react";

import { requestCode, verifyCode } from "../session/api.ts";
import { useSession } from "../session/SessionProvider.tsx";
import { clearPending, installationId, readPending, savePending } from "../session/storage.ts";
import { toE164 } from "../ui/fields.ts";
import { secondsUntil } from "./clock.ts";
import { failureOf, initial, reduce, type Failure } from "./machine.ts";

export function useSignIn(onDone: () => void) {
  const [state, dispatch] = useReducer(reduce, undefined, () => initial());
  const [now, setNow] = useState(() => Date.now());
  const { signedIn } = useSession();

  useEffect(() => {
    let live = true;
    readPending().then(
      (pending) => {
        if (live && pending) {
          dispatch({ type: "phone", phone: pending.phone });
          dispatch({ type: "challenge", challenge: pending.challenge, receivedAt: pending.receivedAt, resumed: true });
        }
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);

  const resendIn = state.step === "code" ? secondsUntil(state.challenge.resend_available_at, state.anchor, now) : 0;

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [resendIn]);

  const fail = useCallback((failure: Failure, retryAfter?: number) => {
    dispatch({ type: "failed", failure, retryAfter: retryAfter ?? null });
  }, []);

  const ask = useCallback(
    async (national: string) => {
      const phone = toE164(national);
      if (!phone) return;
      const result = await requestCode({ phone, installation_id: await installationId() });
      if (!result.ok) {
        if (result.kind === "offline") fail("offline");
        else fail(failureOf(result.error?.code), result.error?.retry_after_seconds);
        return;
      }
      const receivedAt = Date.now();
      setNow(receivedAt);
      await savePending({ phone: national, challenge: result.value, receivedAt });
      dispatch({ type: "challenge", challenge: result.value, receivedAt });
    },
    [fail],
  );

  const submitPhone = useCallback(() => {
    if (state.step !== "number" || state.busy) return;
    dispatch({ type: "submitPhone" });
    if (toE164(state.phone)) void ask(state.phone);
  }, [state, ask]);

  const resend = useCallback(() => {
    if (state.step !== "code" || state.busy || resendIn > 0) return;
    dispatch({ type: "resend" });
    void ask(state.phone);
  }, [state, ask, resendIn]);

  const submitCode = useCallback(async () => {
    if (state.step !== "code" || state.busy || state.code.length !== 6) return;
    dispatch({ type: "submitCode" });
    const result = await verifyCode({
      challenge_id: state.challenge.challenge_id,
      code: state.code,
      installation_id: await installationId(),
      client: "app",
    });
    if (!result.ok) {
      if (result.kind === "offline") fail("offline");
      else fail(failureOf(result.error?.code), result.error?.retry_after_seconds);
      return;
    }
    if (result.value.step !== "signed_in") {
      fail("unavailable");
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
    await clearPending();
    dispatch({ type: "signedIn" });
    onDone();
  }, [state, fail, signedIn, onDone]);

  const changeNumber = useCallback(() => {
    void clearPending();
    dispatch({ type: "changeNumber" });
  }, []);

  return {
    state,
    resendIn,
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
