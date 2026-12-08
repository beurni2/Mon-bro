// True once the page's JavaScript runs. Until then a form works as plain HTML, so a control that
// only JavaScript can bring back to life (a disabled button waiting for a reason, the code field's
// cells) stays usable without it.
import { useSyncExternalStore } from "react";

const noSubscription = () => () => undefined;

export function useHydrated(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
}
