"use client";
// The seconds a preview has left (T1): what the API's answer gave it, counted since with the
// browser's monotonic clock, never against the browser's date. A page keys its preview's view by the
// preview's id, so a failed attempt at the same preview keeps the count.
import { useEffect, useState } from "react";

export function useSecondsLeft(total: number): number {
  const [left, setLeft] = useState(total);
  useEffect(() => {
    if (total <= 0) return;
    const start = performance.now();
    const timer = setInterval(() => {
      const remaining = Math.max(0, total - (performance.now() - start) / 1000);
      setLeft(remaining);
      if (remaining === 0) clearInterval(timer);
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [total]);
  return left;
}
