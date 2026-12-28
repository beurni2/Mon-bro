// Errors for TalkBack and VoiceOver (ux §03: "Announce the first invalid field and move focus there
// on submit"): a new error is said once when it appears, keyed on what failed rather than on the
// words, so a wait counting down isn't read out every second; and a field takes focus back when
// its own error appears. A page under another one says nothing until it's back in front (`inFront`). When a list or a question closes, focus goes back to what opened it.
import { createContext, useContext, useEffect, useRef } from "react";
import { AccessibilityInfo } from "react-native";

import { aloud } from "./aloud.ts";

export function useAnnounce(key: string | null, text: string | undefined, inFront = true) {
  const said = useRef<string | null>(null);
  useEffect(() => {
    if (!inFront || key === said.current) return;
    said.current = key;
    if (key !== null && text) AccessibilityInfo.announceForAccessibility(aloud(text));
  }, [inFront, key, text]);
}

/** Says what went wrong with an item of a form that isn't a field: on a try that finds it the first refused
 * (ux §03), and when it appears between two tries (a file just picked that can't be used). Words that become
 * the first ones because another item was put right wait for the next try: nothing is said while typing. */
export function useAnnounceRefusal(error: string | null | undefined, text: string, attempt: number, first: boolean) {
  const seen = useRef<{ error: string | null; attempt: number }>({ error: null, attempt: 0 });
  useEffect(() => {
    const before = seen.current;
    seen.current = { error: error ?? null, attempt };
    if (!error || (before.error === error && before.attempt === attempt)) return;
    if (first || before.attempt === attempt) AccessibilityInfo.announceForAccessibility(aloud(text));
  }, [error, text, attempt, first]);
}

/** Focuses the input when an error appears (not on the first render, nor while it stays), unless
 * an earlier field of the form took it (`first` false): the first invalid field has the focus. A
 * form that counts its submits (`attempt`) focuses its first invalid field on each, an error that was
 * already there included, and only then: an error that comes and goes as another field is typed moves
 * nothing. Drawn again once a submit was refused (the form a server's refusal reopens), it counts as
 * one. */
export function useFocusOnError(
  error: string | undefined,
  input: { current: { focus: () => void } | null },
  first = true,
  attempt?: number,
) {
  const had = useRef(Boolean(error));
  const tried = useRef(0);
  useEffect(() => {
    const submitted = attempt !== undefined && attempt !== tried.current;
    if (attempt !== undefined) tried.current = attempt;
    if (error && first && (attempt === undefined ? !had.current : submitted)) input.current?.focus();
    had.current = Boolean(error);
  }, [error, input, first, attempt]);
}

/** What a screen reader's focus can be moved to: a control that isn't a text input. */
export type Focusable = Parameters<typeof AccessibilityInfo.sendAccessibilityEvent>[0];

/** Set by a screen (src/ui/Screen.tsx): scrolls its body so that a block of it sits at its top. */
export const BringToTop = createContext<((block: Focusable) => void) | null>(null);

/** Brings a block into view and moves the reader to its `target` on each submit that finds it the
 * first refused (ux §03): a group of choices, a box to tick, which take no keyboard focus that would.
 * `block` is what's brought when it's more than the target (its label above it, its edge), and a
 * null `target` moves no focus, for words announced on their own. A form drawn again once a submit
 * was refused counts as one, as `useFocusOnError`'s. */
export function useFocusOnAttempt(
  attempt: number,
  first: boolean,
  target: { current: Focusable | null } | null,
  block: { current: Focusable | null } | null = target,
) {
  const bring = useContext(BringToTop);
  const seen = useRef(0);
  useEffect(() => {
    if (attempt === seen.current) return;
    seen.current = attempt;
    if (!first) return;
    if (block?.current) bring?.(block.current);
    if (target?.current) AccessibilityInfo.sendAccessibilityEvent(target.current, "focus");
  }, [attempt, first, target, block, bring]);
}

/** Gives focus back to `target` when `open` turns false: a list or a question closing returns the
 * reader to what opened it, rather than to the top of the screen. */
export function useFocusOnClose(open: boolean, target: { current: Focusable | null }) {
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open && target.current) AccessibilityInfo.sendAccessibilityEvent(target.current, "focus");
    wasOpen.current = open;
  }, [open, target]);
}
