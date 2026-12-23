"use client";
// When the queues were last read, and, once a refresh fails, when they were before (studio §5.1:
// "“Impossible d’actualiser les files. Réessayez.” and the previous timestamp"). The line is kept in
// this tab's memory alone: a page opened afresh that fails has no earlier time, and shows none.
import { useEffect, useSyncExternalStore } from "react";

let last: string | null = null;

export function Refreshed({ words }: { readonly words: string }) {
  useEffect(() => {
    last = words;
  }, [words]);
  return <p className="secondary">{words}</p>;
}

const never = () => () => undefined;

export function LastRefreshed() {
  const words = useSyncExternalStore(
    never,
    () => last,
    () => null,
  );
  return words === null ? null : <p className="secondary">{words}</p>;
}
