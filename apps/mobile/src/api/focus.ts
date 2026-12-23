// Whether the app is in front, from React Native's AppState, for TanStack's focusManager: once the
// app comes back in front, the queries of the screens it holds whose copy is older than their stale
// time (src/api/cache.ts, half a minute) are read again, as after a reconnection (src/api/online.ts),
// so a list left open overnight shows today's (T52: what it shows says when it was read). Going to
// the background reads nothing. iOS's « inactive » (a call, the control centre) counts as away.
import { focusManager } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";

/** Starts listening; returns the function that stops. */
export function watchFocus(): () => void {
  focusManager.setEventListener((setFocused) => {
    // Started in the background (a notification woke it), the app counts as away until it's in front.
    if (AppState.currentState === "background") setFocused(false);
    const subscription = AppState.addEventListener("change", (status) => {
      setFocused(status === "active");
    });
    return () => {
      subscription.remove();
    };
  });
  return () => {
    focusManager.setEventListener(() => undefined);
  };
}

const subscribe = (listener: () => void) => focusManager.subscribe(listener);
const isInFront = () => focusManager.isFocused();

/** Whether the app is in front now: a page it shows is one the person can see. */
export const useInFront = (): boolean => useSyncExternalStore(subscribe, isInFront, isInFront);
