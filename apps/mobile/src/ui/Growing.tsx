// A long list draws its first cards, and the next ones as the page's foot comes near: a shop with three hundred
// products opens its page as fast as one with twenty (spec §33). Nothing says that more is coming, since it's there
// before the foot is; what was drawn stays, so the page never jumps above the reader. A screen reader's focus scrolls
// the page like a finger does.
import { createContext, Fragment, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

/** How many more cards each time. */
export const STEP = 20;
/** How near the foot is: less than so many times the body's height left under what's seen. */
const NEAR = 2;
/** How long a list that has more to draw since waits for the page to be laid out with it. */
export const LAID_OUT_MS = 150;

/** Asks a list for its next cards: false when it has drawn them all. */
type Grow = () => boolean;
/** Where a body tells its long lists that its foot is near; none outside a `Screen`. */
export const Foot = createContext<((grow: Grow) => () => void) | null>(null);

/** What a body measures, and the lists it tells. `watching` once there is one: where the reader is has to be known the
 * day its list gets longer. */
export function useFoot(): {
  watching: boolean;
  listen: (grow: Grow) => () => void;
  measured: (its: Partial<Record<"y" | "room" | "height", number>>) => void;
} {
  const at = useRef({ y: 0, room: 0, height: 0 });
  const lists = useRef(new Set<Grow>());
  // A list draws its next cards: none is asked again until the page has another height, with them.
  const growing = useRef(false);
  const [watching, setWatching] = useState(false);
  const look = useCallback(() => {
    const { y, room, height } = at.current;
    if (growing.current || lists.current.size === 0 || room <= 0 || height <= 0) return;
    if (height - y - room >= room * NEAR) return;
    for (const grow of lists.current) if (grow()) growing.current = true;
  }, []);
  const measured = useCallback(
    (its: Partial<Record<"y" | "room" | "height", number>>) => {
      const next = { ...at.current, ...its };
      if (next.height !== at.current.height) growing.current = false;
      // A page that gets shorter says nothing of its scroll: the reader is at its foot at most.
      next.y = Math.min(next.y, Math.max(0, next.height - next.room));
      at.current = next;
      look();
    },
    [look],
  );
  const listen = useCallback(
    (grow: Grow) => {
      lists.current.add(grow);
      setWatching(true);
      // Most often its cards have just changed, and the page's height isn't known yet; without a new one, as when more
      // cards were read under the same ones, this look is the only one.
      const looks = setTimeout(look, LAID_OUT_MS);
      return () => {
        clearTimeout(looks);
        lists.current.delete(grow);
        setWatching(lists.current.size > 0);
      };
    },
    [look],
  );
  return { watching, listen, measured };
}

type Props = {
  total: number;
  /** As many of the first cards as must be there wherever the reader is: up to the one that's open. */
  least?: number | undefined;
  children: (shown: number) => ReactNode;
};

/** A list of `total` cards: `children` draws the first `shown` of them. */
export function Growing({ total, least = 0, children }: Props) {
  const listen = useContext(Foot);
  const [asked, setAsked] = useState(STEP);
  const shown = listen === null ? total : Math.min(Math.max(asked, least), total);
  useEffect(() => {
    if (listen === null) return;
    return listen(() => {
      if (shown < total) setAsked(shown + STEP);
      return shown < total;
    });
  }, [listen, shown, total]);
  return <Fragment>{children(shown)}</Fragment>;
}

/** The first `shown` cards of sections read one after the other: no section without a card. */
export function firstOf<Section extends { cards: readonly unknown[] }>(
  sections: readonly Section[],
  shown: number,
): Section[] {
  let left = shown;
  return sections.flatMap((section) => {
    const cards = section.cards.slice(0, Math.max(0, left));
    left -= section.cards.length;
    return cards.length > 0 ? [{ ...section, cards }] : [];
  });
}
