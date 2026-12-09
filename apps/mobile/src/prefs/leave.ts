// Leaving a screen with changes not saved (handoff 1's F17): while there are changes, leaving it,
// by its chevron, Android's Back, iOS's swipe or its tab pressed again, is held (Expo Router's
// `usePreventRemove`) and the screen asks. Then "Enregistrer et quitter" saves and goes on with
// the leave it held, "Quitter sans enregistrer" drops the changes and goes on with it, and
// "Continuer à modifier", or Android's Back (F17's annotation), closes the question. Moving to
// another tab removes nothing, so it asks nothing and the changes stay on the screen.
//
// While a save is under way, a leave is held too, and asks nothing: the save decides. Android's
// Back then does nothing, so the question can't close under "Enregistrer et quitter" and leave the
// screen after all once the save answers. The question closes by itself if nothing is left to ask
// about.
import { usePreventRemove } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { BackHandler } from "react-native";

export function useLeaveGuard(changed: boolean, busy = false) {
  /** The leave that was held, to go on with. */
  const held = useRef<(() => void) | null>(null);
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const disable = usePreventRemove((changed || busy) && !leaving, ({ repeat }) => {
    if (busy || !changed) return;
    held.current = repeat;
    setAsking(true);
  });

  // Nothing left to ask about (the changes saved or undone elsewhere): the question closes.
  if (asking && !changed && !busy) setAsking(false);

  useEffect(() => {
    if (!asking) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!busy) setAsking(false);
      return true;
    });
    return () => {
      sub.remove();
    };
  }, [asking, busy]);

  return {
    /** The question is showing. */
    asking,
    /** "Continuer à modifier", or a save from the question that didn't go through: the question
     * closes, the changes stay. */
    stay: () => {
      setAsking(false);
    },
    /** Goes on with the leave that was held, the changes dropped or saved. */
    go: () => {
      const repeat = held.current;
      held.current = null;
      setLeaving(true);
      setAsking(false);
      repeat?.();
    },
    /** Leaves somewhere of the screen's own choosing, once its changes are saved. */
    leave: (navigate: () => void) => {
      setLeaving(true);
      disable();
      navigate();
    },
  };
}
