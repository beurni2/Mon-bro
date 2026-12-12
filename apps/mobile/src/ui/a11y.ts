// Errors for TalkBack and VoiceOver (ux §03: "Announce the first invalid field and move focus there
// on submit"): a new error is said once when it appears, keyed on what failed rather than on the
// words, so a wait counting down isn't read out every second; and a field takes focus back when
// its own error appears. When a list or a question closes, focus goes back to what opened it.
import { useEffect, useRef } from "react";
import { AccessibilityInfo } from "react-native";

export function useAnnounce(key: string | null, text: string | undefined) {
  const said = useRef<string | null>(null);
  useEffect(() => {
    if (key === said.current) return;
    said.current = key;
    if (key !== null && text) AccessibilityInfo.announceForAccessibility(text);
  }, [key, text]);
}

/** Focuses the input when an error appears (not on the first render, nor while it stays), unless
 * an earlier field of the form took it (`first` false): the first invalid field has the focus. A
 * form that counts its submits (`attempt`) focuses its first invalid field again on each, an error
 * that was already there included. */
export function useFocusOnError(
  error: string | undefined,
  input: { current: { focus: () => void } | null },
  first = true,
  attempt?: number,
) {
  const had = useRef(Boolean(error));
  const tried = useRef(attempt);
  useEffect(() => {
    const again = attempt !== tried.current;
    tried.current = attempt;
    if (error && first && (!had.current || again)) input.current?.focus();
    had.current = Boolean(error);
  }, [error, input, first, attempt]);
}

/** Gives focus back to `target` when `open` turns false: a list or a question closing returns the
 * reader to what opened it, rather than to the top of the screen. */
export function useFocusOnClose(
  open: boolean,
  target: { current: Parameters<typeof AccessibilityInfo.sendAccessibilityEvent>[0] | null },
) {
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open && target.current) AccessibilityInfo.sendAccessibilityEvent(target.current, "focus");
    wasOpen.current = open;
  }, [open, target]);
}
