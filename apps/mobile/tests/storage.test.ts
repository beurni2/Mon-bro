// What the app keeps on the phone (src/session/storage.ts; TECH-DESIGN section 4; T13): every entry
// on this phone only, an installation id that is a UUID, a session used only with the API that
// issued it, a verification kept no longer than its code or 15 minutes; and the addresses a build
// may point at (src/session/address.ts).
import { addressOf } from "../src/session/address.ts";
import {
  installationId,
  KEEP,
  readPending,
  readSession,
  saveRevocation,
  saveSession,
  savePending,
} from "../src/session/storage.ts";

const SecureStore = jest.requireMock<{
  __items: Map<string, string>;
  setItemAsync: jest.Mock;
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: number;
}>("expo-secure-store");

const challenge = {
  challenge_id: "00000000-0000-4000-8000-000000000001",
  phone_suffix: "27",
  expires_at: "2026-12-08T09:00:00.000Z",
  resend_available_at: "2026-12-08T08:00:42.000Z",
  server_time: "2026-12-08T08:00:00.000Z",
};
const session = {
  access_token: "access-sentinel-7f3a",
  access_expires_at: "2026-12-08T09:00:00.000Z",
  refresh_token: "refresh-sentinel-91c2",
  refresh_expires_at: "2027-01-07T08:00:00.000Z",
  phone_suffix: "27",
  api: "https://monbro-api-dev.fly.dev",
};

beforeEach(() => {
  SecureStore.__items.clear();
  SecureStore.setItemAsync.mockClear();
});

test("every entry is written to stay on this phone, never in a backup or on a new phone", async () => {
  await installationId();
  await saveSession(session);
  await savePending({ phone: "00000027", challenge, receivedAt: 0 });
  await saveRevocation(session);
  expect(KEEP).toEqual({ keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
  expect(SecureStore.setItemAsync.mock.calls.map((call: unknown[]) => [call[0], call[2]])).toEqual([
    ["mb.installation", KEEP],
    ["mb.session", KEEP],
    ["mb.signin.pending", KEEP],
    ["mb.signout.pending", KEEP],
  ]);
});

test("a stored installation id that isn't a UUID is replaced, never sent", async () => {
  SecureStore.__items.set("mb.installation", "not-an-id");
  expect(await installationId()).toBe("00000000-0000-4000-8000-0000000000aa");
  expect(SecureStore.__items.get("mb.installation")).toBe("00000000-0000-4000-8000-0000000000aa");
});

test("a session issued by another API is never used, and is deleted", async () => {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, api: "https://elsewhere.example" }));
  expect(await readSession()).toBeNull();
  expect(SecureStore.__items.has("mb.session")).toBe(false);
  SecureStore.__items.set("mb.session", JSON.stringify(session));
  expect(await readSession()).toEqual(session);
});

test("a verification is kept no longer than 15 minutes, whatever the server's times say", async () => {
  // This challenge's code lives an hour by the server's two times.
  await savePending({ phone: "00000027", challenge, receivedAt: 0 });
  expect(await readPending(15 * 60 * 1000 - 1)).not.toBeNull();
  expect(await readPending(15 * 60 * 1000)).toBeNull();
  expect(SecureStore.__items.has("mb.signin.pending")).toBe(false);
});

test("a build may point at https, or at a mock on this machine, and nothing else", () => {
  const fallback = "https://monbro-api-dev.fly.dev";
  expect(addressOf(undefined, fallback)).toBe(fallback);
  expect(addressOf("", fallback)).toBe(fallback);
  expect(addressOf("https://api.example/", fallback)).toBe("https://api.example");
  expect(addressOf("http://localhost:4010", fallback)).toBe("http://localhost:4010");
  expect(addressOf("http://10.0.2.2:4010", fallback)).toBe("http://10.0.2.2:4010");
  expect(addressOf("http://api.example", fallback)).toBeNull();
  expect(addressOf("http://localhost.example", fallback)).toBeNull();
  expect(addressOf("ftp://api.example", fallback)).toBeNull();
});
