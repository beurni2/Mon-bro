// B02's controller against the contract's answers (src/signin/useSignIn.ts; spec §32, T13, T21):
// the calls it makes, what it keeps on the phone, the server's resend wait and rate-limit waits, and
// the failures, with the contract's own statuses (packages/contracts/src/operations/identity.ts).
import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { SessionProvider, useSession } from "../src/session/SessionProvider.tsx";
import { expectNothingSaid, watchConsole } from "./console.ts";
import { useSignIn } from "../src/signin/useSignIn.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

const challenge = {
  challenge_id: "00000000-0000-4000-8000-000000000001",
  phone_suffix: "27",
  expires_at: "2026-12-08T08:10:00.000Z",
  resend_available_at: "2026-12-08T08:00:42.000Z",
  server_time: "2026-12-08T08:00:00.000Z",
};
const session = {
  access_token: "access-sentinel-7f3a",
  access_expires_at: "2026-12-08T09:00:00.000Z",
  refresh_token: "refresh-sentinel-91c2",
  refresh_expires_at: "2027-01-07T08:00:00.000Z",
};

const urlOf = (input: string | URL | Request) =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

type Call = { url: string; body: unknown };
let calls: Call[];
let answers: (() => Promise<Response>)[];

const json = (status: number, body: unknown) => () =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
const offline = () => Promise.reject(new TypeError("Network request failed"));
/** A network that never answers: only the app's own timeout ends the call. */
let hanging: AbortSignal | null = null;
const hang = () =>
  new Promise<Response>((_, reject) => {
    hanging?.addEventListener("abort", () => {
      reject(new DOMException("Aborted", "AbortError"));
    });
  });

beforeEach(() => {
  SecureStore.__items.clear();
  calls = [];
  answers = [];
  jest.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    calls.push({ url: urlOf(input), body: typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : null });
    hanging = init?.signal ?? null;
    const next = answers.shift();
    if (!next) throw new Error("unexpected call");
    return next();
  });
  watchConsole();
  // The phone's clock is three hours behind the server's: nothing below may depend on it.
  jest.useFakeTimers({ now: new Date("2026-12-08T05:00:00.000Z") });
});

afterEach(() => {
  // Nothing about the number, the code, a token, the installation or the challenge reaches the
  // console (T13).
  expectNothingSaid([
    "00000027",
    "482916",
    session.access_token,
    session.refresh_token,
    "00000000-0000-4000-8000-0000000000aa",
    challenge.challenge_id,
  ]);
  jest.useRealTimers();
  jest.restoreAllMocks();
});

function setup() {
  const onDone = jest.fn();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <SessionProvider initial={{ status: "guest" }}>{children}</SessionProvider>
  );
  return renderHook(() => ({ flow: useSignIn(onDone), session: useSession().session, onDone }), { wrapper });
}

async function settle() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(0);
  });
}

async function toCode() {
  const hook = await setup();
  await settle();
  answers.push(json(202, challenge));
  await act(() => {
    hook.result.current.flow.setPhone("00000027");
  });
  await act(() => {
    hook.result.current.flow.submitPhone();
  });
  await settle();
  return hook;
}

test("asks for a code with the number in +226 form and this installation's id", async () => {
  const { result } = await toCode();
  expect(calls).toEqual([
    {
      url: "https://monbro-api-dev.fly.dev/v1/auth/code",
      body: { phone: "+22600000027", installation_id: "00000000-0000-4000-8000-0000000000aa" },
    },
  ]);
  expect(result.current.flow.state).toMatchObject({ step: "code", challenge, resumed: false });
});

test("the resend wait is the server's 42 seconds, whatever the phone's clock says", async () => {
  const { result } = await toCode();
  expect(result.current.flow.resendIn).toBe(42);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(10_000);
  });
  expect(result.current.flow.resendIn).toBe(32);
  await act(() => {
    result.current.flow.resend();
  });
  expect(calls).toHaveLength(1);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(32_000);
  });
  expect(result.current.flow.resendIn).toBe(0);
});

test("signs in with the code, keeps the tokens in secure storage and drops the verification", async () => {
  const { result } = await toCode();
  expect(SecureStore.__items.has("mb.signin.pending")).toBe(true);
  answers.push(json(200, { step: "signed_in", session }));
  await act(() => {
    result.current.flow.setCode("482916");
  });
  await act(() => {
    result.current.flow.submitCode();
  });
  await settle();
  expect(calls[1]).toEqual({
    url: "https://monbro-api-dev.fly.dev/v1/auth/verify",
    body: {
      challenge_id: challenge.challenge_id,
      code: "482916",
      installation_id: "00000000-0000-4000-8000-0000000000aa",
      client: "app",
    },
  });
  expect(result.current.onDone).toHaveBeenCalledTimes(1);
  expect(result.current.session).toEqual({ status: "signedIn", phoneSuffix: "27" });
  expect(SecureStore.__items.has("mb.signin.pending")).toBe(false);
  const stored = SecureStore.__items.get("mb.session") ?? "";
  expect(JSON.parse(stored)).toEqual({
    ...session,
    phone_suffix: "27",
    api: "https://monbro-api-dev.fly.dev",
    cache_tag: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown,
  });
  expect(stored).not.toContain("00000027");
});

test("a wrong code clears the cells and says so", async () => {
  const { result } = await toCode();
  answers.push(json(422, { code: "CODE_INVALID", message: "x", request_id: "r", attempts_left: 4 }));
  await act(() => {
    result.current.flow.setCode("000000");
  });
  await act(() => {
    result.current.flow.submitCode();
  });
  await settle();
  expect(result.current.flow.state).toMatchObject({ step: "code", code: "", error: "invalid" });
  expect(result.current.onDone).not.toHaveBeenCalled();
});

test("offline, the number stays and the screen says so", async () => {
  const { result } = await setup();
  await settle();
  answers.push(offline);
  await act(() => {
    result.current.flow.setPhone("00000027");
  });
  await act(() => {
    result.current.flow.submitPhone();
  });
  await settle();
  expect(result.current.flow.state).toMatchObject({ step: "number", phone: "00000027", busy: false, error: "offline" });
});

async function askWith(answer: () => Promise<Response>) {
  const hook = await setup();
  await settle();
  answers.push(answer);
  await act(() => {
    hook.result.current.flow.setPhone("00000027");
  });
  await act(() => {
    hook.result.current.flow.submitPhone();
  });
  await settle();
  return hook;
}

const limited = (seconds?: number) =>
  json(429, {
    code: "RATE_LIMITED",
    message: "x",
    request_id: "r",
    ...(seconds ? { retry_after_seconds: seconds } : {}),
  });

test("the phone's clock set back an hour, by the network or by hand, lengthens neither wait (T1)", async () => {
  const { result } = await toCode();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(10_000);
  });
  jest.setSystemTime(Date.now() - 3_600_000);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(10_000);
  });
  expect(result.current.flow.resendIn).toBe(22);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(22_000);
  });
  expect(result.current.flow.resendIn).toBe(0);
  answers.push(limited(60));
  await act(() => {
    result.current.flow.resend();
  });
  await settle();
  expect(result.current.flow.waitLeft).toBe(60);
  // « Dernier essai » shows the phone's time of day, as it reads now.
  expect(result.current.flow.state).toMatchObject({ failedAt: Date.now() });
  jest.setSystemTime(Date.now() - 3_600_000);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(60_000);
  });
  expect(result.current.flow.waitLeft).toBe(0);
  expect(result.current.flow.state).toMatchObject({ step: "code", error: null, blockedUntil: null });
});

test("too many tries holds the number until the server's wait has run, then lets it through", async () => {
  const { result } = await askWith(limited(600));
  expect(result.current.flow.state).toMatchObject({ step: "number", error: "rateLimited", busy: false });
  expect(result.current.flow.waitLeft).toBe(600);
  await act(() => {
    result.current.flow.submitPhone();
  });
  expect(calls).toHaveLength(1);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(599_000);
  });
  expect(result.current.flow.waitLeft).toBe(1);
  expect(result.current.flow.state).toMatchObject({ error: "rateLimited" });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1_000);
  });
  expect(result.current.flow.waitLeft).toBe(0);
  expect(result.current.flow.state).toMatchObject({ error: null, blockedUntil: null });
  answers.push(json(202, challenge));
  await act(() => {
    result.current.flow.submitPhone();
  });
  await settle();
  expect(calls).toHaveLength(2);
  expect(result.current.flow.state).toMatchObject({ step: "code" });
});

test("too many tries without a wait blocks nothing and invents none", async () => {
  const { result } = await askWith(limited());
  expect(result.current.flow.state).toMatchObject({ error: "rateLimited", blockedUntil: null });
  expect(result.current.flow.waitLeft).toBe(0);
});

test("a resend refused for too many tries holds the code step too", async () => {
  const { result } = await toCode();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(42_000);
  });
  answers.push(limited(3600));
  await act(() => {
    result.current.flow.resend();
  });
  await settle();
  expect(result.current.flow.state).toMatchObject({ step: "code", resending: false, error: "rateLimited" });
  expect(result.current.flow.waitLeft).toBe(3600);
  await act(() => {
    result.current.flow.setCode("482916");
  });
  await act(() => {
    result.current.flow.submitCode();
  });
  await act(() => {
    result.current.flow.resend();
  });
  expect(calls).toHaveLength(2);
});

test("a new code is asked for once the resend wait is over, for the same number", async () => {
  const { result } = await toCode();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(42_000);
  });
  const next = {
    ...challenge,
    challenge_id: "00000000-0000-4000-8000-000000000002",
    server_time: "2026-12-08T08:00:42.000Z",
    resend_available_at: "2026-12-08T08:01:24.000Z",
  };
  answers.push(json(202, next));
  await act(() => {
    result.current.flow.resend();
  });
  await settle();
  expect(calls[1]).toEqual(calls[0]);
  expect(result.current.flow.state).toMatchObject({ step: "code", challenge: next, resending: false });
  expect(result.current.flow.resendIn).toBe(42);
});

test("an expired code reads like a wrong one (F06)", async () => {
  const { result } = await toCode();
  answers.push(json(422, { code: "CODE_EXPIRED", message: "x", request_id: "r" }));
  await act(() => {
    result.current.flow.setCode("482916");
  });
  await act(() => {
    result.current.flow.submitCode();
  });
  await settle();
  expect(result.current.flow.state).toMatchObject({ step: "code", code: "", error: "invalid" });
});

test("a captive portal's page with status 200 is the service failing, not a crash", async () => {
  const { result } = await askWith(() =>
    Promise.resolve(new Response("<html>Wi-Fi</html>", { status: 200, headers: { "content-type": "text/html" } })),
  );
  expect(result.current.flow.state).toMatchObject({ step: "number", busy: false, error: "unavailable" });
});

test("fewer than six digits says so and sends nothing", async () => {
  const { result } = await toCode();
  await act(() => {
    result.current.flow.setCode("48291");
  });
  await act(() => {
    result.current.flow.submitCode();
  });
  expect(result.current.flow.state).toMatchObject({ step: "code", busy: false, error: "incomplete" });
  expect(calls).toHaveLength(1);
});

test("a 2xx answer of another shape is refused too", async () => {
  const { result } = await toCode();
  answers.push(json(200, { step: "second_factor", token: "x" }));
  await act(() => {
    result.current.flow.setCode("482916");
  });
  await act(() => {
    result.current.flow.submitCode();
  });
  await settle();
  expect(result.current.flow.state).toMatchObject({ step: "code", busy: false, error: "unavailable" });
  expect(result.current.onDone).not.toHaveBeenCalled();
});

test("a network that never answers gives up after 20 seconds, as offline", async () => {
  const { result } = await askWith(hang);
  expect(result.current.flow.state).toMatchObject({ busy: true });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(20_000);
  });
  expect(result.current.flow.state).toMatchObject({ step: "number", busy: false, error: "offline" });
});

test("a failure under the call still settles the step", async () => {
  const store = jest.requireMock<{ getItemAsync: jest.Mock }>("expo-secure-store");
  const { result } = await setup();
  await settle();
  store.getItemAsync.mockRejectedValueOnce(new Error("keystore"));
  await act(() => {
    result.current.flow.setPhone("00000027");
  });
  await act(() => {
    result.current.flow.submitPhone();
  });
  await settle();
  expect(result.current.flow.state).toMatchObject({ step: "number", busy: false, error: "unavailable" });
  expect(calls).toHaveLength(0);
});

test("the number can't be changed while the code is being checked", async () => {
  const { result } = await toCode();
  answers.push(hang);
  await act(() => {
    result.current.flow.setCode("482916");
  });
  await act(() => {
    result.current.flow.submitCode();
  });
  await act(() => {
    result.current.flow.changeNumber();
  });
  expect(result.current.flow.state).toMatchObject({ step: "code", busy: true });
  expect(SecureStore.__items.has("mb.signin.pending")).toBe(true);
});

test("an answer that isn't JSON is the service failing, not a crash", async () => {
  const { result } = await setup();
  await settle();
  answers.push(() => Promise.resolve(new Response("<html>502</html>", { status: 502 })));
  await act(() => {
    result.current.flow.setPhone("00000027");
  });
  await act(() => {
    result.current.flow.submitPhone();
  });
  await settle();
  expect(result.current.flow.state).toMatchObject({ error: "unavailable" });
});

test("a verification resumed keeps what's left of its wait, though the phone's clock was set back before it (T1)", async () => {
  // The app is open, its clock already read, when the network sets the time back; then a code is asked for.
  await setup();
  jest.setSystemTime(Date.now() - 3_600_000);
  await toCode();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(10_000);
  });
  const { result } = await setup();
  await settle();
  expect(result.current.flow.state).toMatchObject({ step: "code", resumed: true });
  expect(result.current.flow.resendIn).toBe(32);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(32_000);
  });
  expect(result.current.flow.resendIn).toBe(0);
});

test("a verification left halfway resumes, until its code expires", async () => {
  const receivedAt = Date.now();
  SecureStore.__items.set("mb.signin.pending", JSON.stringify({ phone: "00000027", challenge, receivedAt }));
  const { result } = await setup();
  await settle();
  expect(result.current.flow.state).toMatchObject({ step: "code", resumed: true });

  // Ten minutes later (the code's life, by the server's two times), it's gone.
  jest.setSystemTime(receivedAt + 10 * 60 * 1000);
  const later = await setup();
  await settle();
  expect(later.result.current.flow.state).toMatchObject({ step: "number" });
  expect(SecureStore.__items.has("mb.signin.pending")).toBe(false);
});
