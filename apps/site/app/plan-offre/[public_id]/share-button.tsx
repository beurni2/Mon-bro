"use client";
// « Partager » opens the phone's own share sheet with the page's address. Where there is none, or no
// script, the button isn't there: nothing on the page depends on it (T16).
import { useSyncExternalStore } from "react";

const never = () => () => undefined;
const canShare = () => typeof navigator.share === "function";

export function ShareButton({ label, title }: { readonly label: string; readonly title: string }) {
  const shown = useSyncExternalStore(never, canShare, () => false);
  if (!shown) return null;
  return (
    <button
      type="button"
      className="primary-button"
      onClick={() => {
        // Closing the sheet rejects the promise: nothing to say.
        navigator.share({ title, url: `${window.location.origin}${window.location.pathname}` }).catch(() => undefined);
      }}
    >
      {label}
    </button>
  );
}
