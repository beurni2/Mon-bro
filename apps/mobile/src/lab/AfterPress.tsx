// A Lab state that shows what a press came to as a phone does it: the page with the press on its way, then the
// same page answered, its news brought into view (src/ui/News.tsx). Drawn answered from the start, it would
// prove nothing of that. The ready mark is held until it's still.
import { useContext, useEffect, useState, type ReactNode } from "react";

import { InLab, STILL_MS } from "../ui/Screen.tsx";

export function AfterPress({ pressed, answered }: { pressed: ReactNode; answered: ReactNode }) {
  const hold = useContext(InLab);
  const [done, setDone] = useState(false);
  useEffect(() => {
    const letGo = hold?.();
    const answer = setTimeout(() => {
      setDone(true);
    }, STILL_MS);
    const still = setTimeout(() => letGo?.(), 3 * STILL_MS);
    return () => {
      clearTimeout(answer);
      clearTimeout(still);
      letGo?.();
    };
  }, [hold]);
  return done ? answered : pressed;
}
