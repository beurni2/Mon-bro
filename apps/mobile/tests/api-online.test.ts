// The network's state (src/api/online.ts; T52): expo-network's changes reach TanStack's
// onlineManager, which `useOnline` gives the screens; a network that says it's connected but can't
// reach the internet counts as offline.
import { onlineManager } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react-native";
import * as Network from "expo-network";

import { useOnline, watchNetwork } from "../src/api/online.ts";

type State = { isConnected?: boolean; isInternetReachable?: boolean };

afterEach(() => {
  onlineManager.setOnline(true);
});

test("expo-network's changes reach the screens, and connected without the internet is offline", async () => {
  const stop = watchNetwork();
  const listen = jest.mocked(Network.addNetworkStateListener).mock.calls.at(-1)?.[0] as
    ((state: State) => void) | undefined;
  expect(listen).toBeDefined();
  const hook = await renderHook(() => useOnline());
  expect(hook.result.current).toBe(true);
  await act(() => {
    listen?.({ isConnected: true, isInternetReachable: false });
  });
  expect(hook.result.current).toBe(false);
  await act(() => {
    listen?.({ isConnected: true, isInternetReachable: true });
  });
  expect(hook.result.current).toBe(true);
  await act(() => {
    listen?.({ isConnected: false });
  });
  expect(hook.result.current).toBe(false);
  stop();
});
