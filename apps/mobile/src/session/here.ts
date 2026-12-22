// Whether an answer still finds the screen that asked for it: the screen left, or the session ended or
// changed meanwhile, and nothing private is written back into the memory that signing out emptied (T14).
import { useCallback, useEffect, useRef } from "react";

import { useSession } from "./SessionProvider.tsx";

/** Called when a send starts; what it returns says, once the answer is back, whether the same screen is
 * there in the same session. */
export function useHere(): () => () => boolean {
  const { cacheTag } = useSession();
  const at = useRef({ tag: cacheTag, mounted: true });
  useEffect(() => {
    at.current.tag = cacheTag;
  });
  useEffect(() => {
    const screen = at.current;
    screen.mounted = true;
    return () => {
      screen.mounted = false;
    };
  }, []);
  return useCallback(() => {
    const { tag } = at.current;
    return () => at.current.mounted && at.current.tag === tag;
  }, []);
}
