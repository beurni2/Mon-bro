// The cache follows the session (src/session/SessionProvider.tsx, src/api/client.ts; T13): signing
// out empties it in memory and on the phone before the next screen, signing in empties it so an
// account never sees another's, and a session the server revoked (recovery included, T21) signs the
// phone out and empties it, with no server call.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook, waitFor } from "@testing-library/react-native";

import { CACHE_KEY } from "../src/api/cache.ts";
import { appTokens, queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { SessionProvider, useSession } from "../src/session/SessionProvider.tsx";
import { readSession, saveSession } from "../src/session/storage.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

const stored = {
  access_token: "access-sentinel-7f3a",
  access_expires_at: "2026-12-08T09:00:00.000Z",
  refresh_token: "refresh-sentinel-91c2",
  refresh_expires_at: "2027-01-07T08:00:00.000Z",
  phone_suffix: "27",
};

const mount = () => renderHook(() => useSession(), { wrapper: SessionProvider });
type Hook = Awaited<ReturnType<typeof mount>>;
async function until(hook: Hook, status: string) {
  await waitFor(() => {
    expect(hook.result.current.session.status).toBe(status);
  });
}

async function seed() {
  queryClient.setQueryData(keys.me(), { data: { id: "me-1" }, at: null });
  await AsyncStorage.setItem(CACHE_KEY, '{"clientState":{"queries":[{"queryKey":["me"]}]}}');
}

beforeEach(async () => {
  SecureStore.__items.clear();
  queryClient.clear();
  await AsyncStorage.clear();
  global.fetch = jest.fn(() => Promise.reject(new TypeError("Network request failed")));
});

test("signing out empties the cache in memory and on the phone", async () => {
  await saveSession({ ...stored, api: "https://monbro-api-dev.fly.dev" });
  const hook = await mount();
  await until(hook, "signedIn");
  await seed();
  await act(async () => {
    await hook.result.current.signOut();
  });
  expect(hook.result.current.session.status).toBe("guest");
  expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  expect(await AsyncStorage.getItem(CACHE_KEY)).toBeNull();
});

test("signing in empties the cache first, so an account never sees what was there before", async () => {
  const hook = await mount();
  await until(hook, "guest");
  await seed();
  await act(async () => {
    await hook.result.current.signedIn(stored);
  });
  expect(hook.result.current.session.status).toBe("signedIn");
  expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  expect(await AsyncStorage.getItem(CACHE_KEY)).toBeNull();
});

test("a session the server revoked signs the phone out and empties the cache, with no call to sign out", async () => {
  await saveSession({ ...stored, api: "https://monbro-api-dev.fly.dev" });
  const hook = await mount();
  await until(hook, "signedIn");
  await seed();
  await act(async () => {
    await appTokens.ended();
  });
  expect(hook.result.current.session.status).toBe("guest");
  expect(await readSession()).toBeNull();
  expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  expect(await AsyncStorage.getItem(CACHE_KEY)).toBeNull();
  expect(global.fetch).not.toHaveBeenCalled();
});

test("new tokens from a refresh are saved into the stored session, never into a signed-out phone", async () => {
  await saveSession({ ...stored, api: "https://monbro-api-dev.fly.dev" });
  const fresh = {
    access_token: "access-2",
    access_expires_at: "2026-12-08T09:15:00.000Z",
    refresh_token: "refresh-2",
    refresh_expires_at: "2027-01-07T08:15:00.000Z",
    server_time: "2026-12-08T08:15:00.000Z",
  };
  await appTokens.save(fresh);
  expect(await readSession()).toEqual({
    access_token: "access-2",
    access_expires_at: "2026-12-08T09:15:00.000Z",
    refresh_token: "refresh-2",
    refresh_expires_at: "2027-01-07T08:15:00.000Z",
    phone_suffix: "27",
    api: "https://monbro-api-dev.fly.dev",
  });
  SecureStore.__items.clear();
  await appTokens.save(fresh);
  expect(await readSession()).toBeNull();
});
