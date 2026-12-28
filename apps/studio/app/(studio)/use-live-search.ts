"use client";
// A search sent to Studio's server by its form, never through the address (T13), as its words are typed
// (ADR-081): once they rest a moment and can be searched, and one at a time. The same words aren't sent
// twice by themselves, unless the field was emptied since; Enter sends them again. Without a connection
// it waits, and leaves once the connection is back; one the connection lost (../interrupted.tsx) is given
// up as soon as other words are typed, which leave in its place.
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { opensAnother, useInterruption } from "../use-step.ts";

/** Before anything was sent. */
const NOTHING = {};

export function useLiveSearch({
  words,
  onWords,
  searchable,
  pending,
  pause,
  answer,
  searched = "",
  onSearched,
}: {
  readonly words: string;
  /** Takes the words typed before the page's scripts ran. */
  readonly onWords: (words: string) => void;
  /** Whether they can be searched: enough of a number, say. */
  readonly searchable: boolean;
  /** A step of the page's is on its way. */
  readonly pending: boolean;
  readonly pause: number;
  /** The page's last answer, a new one each time. */
  readonly answer: unknown;
  /** The words the page came with an answer for. */
  readonly searched?: string;
  /** The words a search leaves with. */
  readonly onSearched?: (words: string) => void;
}) {
  // The search's own button (./search-press.tsx).
  const press = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // What was sent last (`left`), and the answer the page showed then: none came for it while that one
  // stands. `words`: those not to send again by themselves.
  const [sent, setSent] = useState<{ readonly words: string; readonly left: string; readonly over: unknown }>(() => ({
    words: searched.trim(),
    left: searched.trim(),
    over: NOTHING,
  }));
  const [offline, setOffline] = useState(false);
  const wanted = words.trim();
  // The field emptied starts over (adjusting state during render, React's own pattern).
  if (wanted === "" && sent.words !== "") setSent({ ...sent, words: "" });
  const waits = searchable && wanted !== sent.words;
  const onItsWay = pending && sent.over === answer;
  const interruption = useInterruption();
  const outdated = onItsWay && wanted !== sent.left;
  useEffect(() => {
    if (outdated && interruption?.sending === false) interruption.settle("giveUp");
  }, [outdated, interruption]);

  const send = useEffectEvent(() => {
    press.current?.form?.requestSubmit(press.current);
  });
  useEffect(() => {
    if (pending || offline || !waits) return;
    timer.current = setTimeout(send, pause);
    return () => {
      clearTimeout(timer.current);
    };
  }, [wanted, waits, offline, pending, pause]);

  // Sent by itself or by Enter. One pressed while a step is on its way, or without a connection, isn't
  // sent: it leaves once that ends.
  const submitted = useEffectEvent((event: SubmitEvent) => {
    if (event.submitter !== press.current) return;
    const cut = waits && !navigator.onLine;
    if (pending || cut) {
      event.preventDefault();
      event.stopImmediatePropagation();
      setOffline(cut);
      return;
    }
    setSent({ words: wanted, left: wanted, over: answer });
    onSearched?.(wanted);
  });
  const early = useEffectEvent((typed: string) => {
    if (typed !== words) onWords(typed);
  });
  useEffect(() => {
    const form = press.current?.form;
    const heard = (event: SubmitEvent) => {
      submitted(event);
    };
    const back = () => {
      setOffline(false);
    };
    // Another page is on its way: it would wait for a search that left after it.
    const leaving = (event: MouseEvent) => {
      if (opensAnother(event)) clearTimeout(timer.current);
    };
    form?.addEventListener("submit", heard);
    document.addEventListener("click", leaving);
    window.addEventListener("online", back);
    const field = form?.querySelector<HTMLInputElement>("input[type=search]");
    if (field != null) early(field.value);
    return () => {
      form?.removeEventListener("submit", heard);
      document.removeEventListener("click", leaving);
      window.removeEventListener("online", back);
    };
  }, []);

  return {
    press,
    /** The search itself is on its way, not another step of the page's. */
    onItsWay,
    /** It waits for the connection. */
    offline: offline && waits,
    /** The page's answer is for the words in the field, not for others typed since. */
    current: wanted !== "" && wanted === sent.words && sent.over !== answer,
  };
}

/** Whether what had the focus is gone or can't take it any more. What a search found is said, and takes
 * the focus only then: whoever goes on typing, there or in another field, keeps it (T51). */
export function focusLost(): boolean {
  const on = document.activeElement;
  return on === null || on === document.body || (on instanceof HTMLButtonElement && on.disabled);
}
