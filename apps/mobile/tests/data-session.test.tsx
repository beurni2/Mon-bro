// The cache follows the session (src/session/SessionProvider.tsx, src/api/client.ts; T13): signing
// out empties it in memory and on the phone before the next screen, signing in empties it so an
// account never sees another's, and a session the server revoked (recovery included, T21) signs the
// phone out and empties it, with no server call. A refresh's tokens go only into the session they
// renew, and the cache saved on the phone is restored only for the session it was saved for.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { persistQueryClientSave } from "@tanstack/react-query-persist-client";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { busterFor, CACHE_KEY, createQueryClient, persistOptions } from "../src/api/cache.ts";
import { appTokens, queryClient } from "../src/api/client.ts";
import { DataProvider } from "../src/api/DataProvider.tsx";
import { keys } from "../src/api/keys.ts";
import { SessionProvider, useSession } from "../src/session/SessionProvider.tsx";
import { clearAccount, readSession, saveSession } from "../src/session/storage.ts";
import { CACHE, filesLeft, putFile, resetFiles } from "./files.ts";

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
  const held = await appTokens.read();
  await act(async () => {
    if (held) await appTokens.ended(held);
  });
  expect(hook.result.current.session.status).toBe("guest");
  expect(await readSession()).toBeNull();
  expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  expect(await AsyncStorage.getItem(CACHE_KEY)).toBeNull();
  expect(global.fetch).not.toHaveBeenCalled();
});

test("a picker's copies left from before are deleted when the app starts, and when the server ends the session", async () => {
  resetFiles();
  putFile(`${CACHE}DocumentPicker/cnib.pdf`, 10);
  await saveSession({ ...stored, api: "https://monbro-api-dev.fly.dev" });
  const hook = await mount();
  await until(hook, "signedIn");
  expect(filesLeft()).toEqual([]);
  putFile(`${CACHE}ImagePicker/facade.jpg`, 10);
  const held = await appTokens.read();
  await act(async () => {
    if (held) await appTokens.ended(held);
  });
  expect(hook.result.current.session.status).toBe("guest");
  expect(filesLeft()).toEqual([]);
});

const fresh = {
  access_token: "access-2",
  access_expires_at: "2026-12-08T09:15:00.000Z",
  refresh_token: "refresh-2",
  refresh_expires_at: "2027-01-07T08:15:00.000Z",
  server_time: "2026-12-08T08:15:00.000Z",
};

test("new tokens from a refresh are saved into the session they renew", async () => {
  await saveSession({ ...stored, api: "https://monbro-api-dev.fly.dev", cache_tag: "tag-a" });
  const held = await appTokens.read();
  expect(held && (await appTokens.save(held, fresh))).toBe(true);
  expect(await readSession()).toEqual({
    access_token: "access-2",
    access_expires_at: "2026-12-08T09:15:00.000Z",
    refresh_token: "refresh-2",
    refresh_expires_at: "2027-01-07T08:15:00.000Z",
    phone_suffix: "27",
    api: "https://monbro-api-dev.fly.dev",
    cache_tag: "tag-a",
  });
});

test("a refresh's tokens never reach a signed-out phone, or another account's session", async () => {
  await saveSession({ ...stored, api: "https://monbro-api-dev.fly.dev" });
  const first = await appTokens.read();
  await clearAccount();
  expect(first && (await appTokens.save(first, fresh))).toBe(false);
  expect(await readSession()).toBeNull();

  await saveSession({ ...stored, api: "https://monbro-api-dev.fly.dev" });
  const again = await appTokens.read();
  const other = { ...stored, access_token: "access-b", refresh_token: "refresh-b", phone_suffix: "42" };
  await saveSession({ ...other, api: "https://monbro-api-dev.fly.dev" });
  expect(again && (await appTokens.save(again, fresh))).toBe(false);
  if (again) await appTokens.ended(again);
  expect(await readSession()).toEqual({ ...other, api: "https://monbro-api-dev.fly.dev" });
});

const withData = ({ children }: { children: ReactNode }) => (
  <SessionProvider>
    <DataProvider>{children}</DataProvider>
  </SessionProvider>
);

async function saveFor(tag: string) {
  const client = createQueryClient();
  client.setQueryData(keys.me(), { data: { id: "me-1", display_name: "Ben" }, at: "2026-12-02T08:40:00.000Z" });
  await persistQueryClientSave({ ...persistOptions, queryClient: client, buster: busterFor(tag) });
  client.clear();
}

test("at launch, the cache saved for this session is restored", async () => {
  await saveSession({ ...stored, api: "https://monbro-api-dev.fly.dev", cache_tag: "tag-a" });
  await saveFor("tag-a");
  await renderHook(() => useSession(), { wrapper: withData });
  await waitFor(() => {
    expect(queryClient.getQueryData(keys.me())).toEqual({
      data: { id: "me-1", display_name: "Ben" },
      at: "2026-12-02T08:40:00.000Z",
    });
  });
});

test("at launch, a cache saved for a session that's gone is dropped on a guest's phone, never shown", async () => {
  await saveFor("tag-a");
  await renderHook(() => useSession(), { wrapper: withData });
  await waitFor(async () => {
    expect(await AsyncStorage.getItem(CACHE_KEY)).toBeNull();
  });
  expect(queryClient.getQueryData(keys.me())).toBeUndefined();
});

test("at launch, a cache saved for another account's session is dropped, never shown", async () => {
  await saveSession({ ...stored, api: "https://monbro-api-dev.fly.dev", cache_tag: "tag-b" });
  await saveFor("tag-a");
  await renderHook(() => useSession(), { wrapper: withData });
  await waitFor(async () => {
    expect(await AsyncStorage.getItem(CACHE_KEY)).toBeNull();
  });
  expect(queryClient.getQueryData(keys.me())).toBeUndefined();
});
