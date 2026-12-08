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
    // The first reading is used only if no change has been heard before it arrives.
    let heard = false;
    Network.getNetworkStateAsync().then(
      (state) => {
        if (!heard) setOnline(online(state));
      },
      () => undefined,
    );
    const subscription = Network.addNetworkStateListener((state) => {
      heard = true;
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

// One subscribe function for every render: a new one each time would make React unsubscribe and
// subscribe again, and onlineManager tears its listener down when it has none left.
const subscribe = (listener: () => void) => onlineManager.subscribe(listener);
const isOnline = () => onlineManager.isOnline();

export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, isOnline);
}
