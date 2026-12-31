"use client";
// The page says once that someone opened it, so that the shop knows how many did (« Mon audience »; ADR-099, ADR-101).
// From the browser, once the page is on the screen: neither a messenger's robot, which only reads the page, nor a page
// the browser prepared ahead is a visit; nor is coming back to it from another page, or refreshing it. It carries
// nothing, keeps nothing on the phone, and is never sent again.
import { useEffect } from "react";

/** The page this script already spoke of: the site's own links come back to it without loading it again. */
let said = "";

const opened = () => {
  const [load] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
  return load?.type !== "back_forward" && load?.type !== "reload";
};

export function Visit({ to }: { readonly to: string }) {
  useEffect(() => {
    const seen = () => {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", seen);
      if (said === to) return;
      said = to;
      if (opened()) navigator.sendBeacon(to);
    };
    document.addEventListener("visibilitychange", seen);
    seen();
    return () => {
      document.removeEventListener("visibilitychange", seen);
    };
  }, [to]);
  return null;
}
