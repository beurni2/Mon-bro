// Android's Back where a screen gives it a meaning of its own: closing a question it asks, a step
// back in a form (B02, B03), leaving a page refused for Boutique (M03 / Accès refusé). Only the screen
// in view answers it: a page left open behind another, or on another tab, keeps its question, whose
// Back isn't the reader's. iOS has no such key: Espace Pro's back arrow does there what this key does (`pressBack`).
import { useIsFocused } from "expo-router";
import { useEffect, useRef } from "react";
import { BackHandler } from "react-native";

/** What the screens in view give Android's Back, the last one first. */
const given: (() => void)[] = [];

/** What Android's Back does here: the screen's own meaning of it, else `leave`. */
export function pressBack(leave: () => void) {
  (given.at(-1) ?? leave)();
}

/** Runs `onBack` in place of Android's own Back while the screen is in view; null leaves it alone. */
export function useAndroidBack(onBack: (() => void) | null) {
  const focused = useIsFocused();
  const latest = useRef(onBack);
  useEffect(() => {
    latest.current = onBack;
  });
  const active = focused && onBack !== null;
  useEffect(() => {
    if (!active) return undefined;
    const run = () => latest.current?.();
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      run();
      return true;
    });
    given.push(run);
    return () => {
      sub.remove();
      given.splice(given.indexOf(run), 1);
    };
  }, [active]);
}
