// The server's wait after too many tries, counted down on the screen (handoff 4's part 1, F09, for the
// guidance; part 3, F17, F20 and F24, for a conversation, a suggestion and a publication; part 6, F43,
// for a handover): the notice shows what's left, what it holds stays held until it ends, then `onEnd`.
// The wait runs from when it's drawn, in the seconds the server gave, ticking only while it runs: the
// phone measures it and decides nothing (T1).
import { useEffect, useRef, useState } from "react";

import { secondsLeft, stopwatch } from "../signin/clock.ts";

/** The seconds left of `notice.wait`, or null with no notice or no wait; `onEnd` once it has ended. */
export function useWaitDown<T extends { wait?: number | null | undefined }>(
  notice: T | null,
  onEnd?: (ended: T) => void,
) {
  const [left, setLeft] = useState<{ of: T; left: number } | null>(null);
  const end = useRef(onEnd);
  useEffect(() => {
    end.current = onEnd;
  });
  useEffect(() => {
    if (notice?.wait == null) return;
    const ends = stopwatch() + notice.wait * 1000;
    const timer = setInterval(() => {
      const now = secondsLeft(ends, stopwatch());
      setLeft({ of: notice, left: now });
      if (now > 0) return;
      clearInterval(timer);
      end.current?.(notice);
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [notice]);
  if (notice?.wait == null) return null;
  return left?.of === notice ? left.left : notice.wait;
}
