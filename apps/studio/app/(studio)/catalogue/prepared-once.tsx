"use client";
// The catalog's editor comes back to a proposal with the variant it prepared (`?approuver=`), which opens
// the page once: the address loses it, so a reload, or a decision recorded since, opens the proposal
// as it is, never a new approval with a new key.
import { useEffect } from "react";

export function PreparedOnce() {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("approuver")) return;
    url.searchParams.delete("approuver");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, []);
  return null;
}
