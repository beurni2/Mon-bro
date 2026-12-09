// Leaving a screen with changes not saved (handoff 1's F17): while there are changes, leaving it,
// by its chevron, Android's Back, iOS's swipe or its tab pressed again, is held (Expo Router's
// `usePreventRemove`) and the screen asks. Then "Enregistrer et quitter" saves and goes on with
// the leave it held, "Quitter sans enregistrer" drops the changes and goes on with it, and
// "Continuer à modifier", or Android's Back (F17's annotation), closes the question. Moving to
// another tab removes nothing, so it asks nothing and the changes stay on the screen.
import { usePreventRemove } from "expo-router";
import { useEffect, useState } from "react";
import { BackHandler } from "react-native";

export function useLeaveGuard(changed: boolean) {
  const [held, setHeld] = useState<{ repeat: () => void } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const disable = usePreventRemove(changed && !leaving, ({ repeat }) => {
    setHeld({ repeat });
  });

  useEffect(() => {
    if (!held) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setHeld(null);
      return true;
    });
    return () => {
      sub.remove();
    };
  }, [held]);

  return {
    /** The question is showing. */
    asking: held !== null,
    /** "Continuer à modifier": the question closes, the changes stay. */
    stay: () => {
      setHeld(null);
    },
    /** Goes on with the leave that was held, the changes dropped or saved. */
    go: () => {
      setLeaving(true);
      setHeld(null);
      held?.repeat();
    },
    /** Leaves somewhere of the screen's own choosing, once its changes are saved. */
    leave: (navigate: () => void) => {
      setLeaving(true);
      disable();
      navigate();
    },
  };
}
