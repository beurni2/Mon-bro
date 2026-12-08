// Errors for TalkBack and VoiceOver (ux §03: "Announce the first invalid field and move focus there
// on submit"): a new error is said once when it appears, keyed on what failed rather than on the
// words, so a wait counting down isn't read out every second; and a field takes focus back when
// its own error appears.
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

/** Focuses the input when an error appears (not on the first render, nor while it stays). */
export function useFocusOnError(error: string | undefined, input: { current: { focus: () => void } | null }) {
  const had = useRef(Boolean(error));
  useEffect(() => {
    if (error && !had.current) input.current?.focus();
    had.current = Boolean(error);
  }, [error, input]);
}
