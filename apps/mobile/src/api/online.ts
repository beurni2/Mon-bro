// Whether the phone is online, from expo-network, for TanStack's onlineManager: offline, queries
// keep what they have and wait, and a screen disables its commands with the reason (T52). A network
// that says it's connected but can't reach the internet counts as offline. Requests still decide
// for themselves: one that fails is `offline` (src/api/http.ts).
import { onlineManager } from "@tanstack/react-query";
import * as Network from "expo-network";
import { useSyncExternalStore } from "react";

type State = { isConnected?: boolean; isInternetReachable?: boolean };
const online = (state: State) => state.isConnected !== false && state.isInternetReachable !== false;

/** Starts listening; returns the function that stops. */
export function watchNetwork(): () => void {
  onlineManager.setEventListener((setOnline) => {
    Network.getNetworkStateAsync().then(
      (state) => {
        setOnline(online(state));
      },
      () => undefined,
    );
    const subscription = Network.addNetworkStateListener((state) => {
      setOnline(online(state));
    });
    return () => {
      subscription.remove();
    };
  });
  return () => {
    onlineManager.setEventListener(() => undefined);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    (listener) => onlineManager.subscribe(listener),
    () => onlineManager.isOnline(),
  );
}
