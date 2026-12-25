// What a press came to, said in the page's body while the button is in the bar under it: on a small phone, at
// 200 % or with the keyboard up, it could come out of sight. It's brought to the body's top each time a press
// ends with it, the same words again included. A page drawn with it already there moves nothing.
import { useContext, useEffect, useRef, type ComponentRef, type ReactNode } from "react";
import { View } from "react-native";

import { BringToTop, type Focusable } from "./a11y.ts";

/** Asked with the block's own drawing, Android's scroll can run before the body has grown by it, and stop
 * short under the bar: it's asked once the block is laid out. */
export const LAID_OUT_MS = 100;

type Props = {
  said: string | null;
  /** The press is on its way, where the same words can also come from a read made on its own, as a quantity is
   * typed: only the end of a press brings them. Left out where they only ever follow a press, and leave as the
   * next one starts. */
  sending?: boolean;
  children: ReactNode;
};

/** For a block that was there before its news, as a line of a list is: it's brought to the body's top with them,
 * each time `turn` (which press it was; null without any) changes. */
export function useBroughtUp(turn: number | null, block: { current: Focusable | null }) {
  const bring = useContext(BringToTop);
  const brought = useRef(turn);
  useEffect(() => {
    if (turn === null || turn === brought.current) return;
    const laidOut = setTimeout(() => {
      brought.current = turn;
      if (block.current) bring?.(block.current);
    }, LAID_OUT_MS);
    return () => {
      clearTimeout(laidOut);
    };
  }, [turn, block, bring]);
}

export function News({ said, sending, children }: Props) {
  const bring = useContext(BringToTop);
  const block = useRef<ComponentRef<typeof View>>(null);
  const shown = useRef(said);
  /** A press ended, or is on its way, and what it came to hasn't been brought yet. */
  const due = useRef(false);
  useEffect(() => {
    if (sending ?? said !== shown.current) due.current = true;
    shown.current = said;
    if (sending || !due.current) return;
    const laidOut = setTimeout(() => {
      due.current = false;
      if (block.current) bring?.(block.current);
    }, LAID_OUT_MS);
    return () => {
      clearTimeout(laidOut);
    };
  }, [said, sending, bring]);
  return said === null ? null : (
    <View ref={block} collapsable={false}>
      {children}
    </View>
  );
}
