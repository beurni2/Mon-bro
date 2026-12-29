"use client";
// A search, or a list's choices, answered without a button (ADR-081; studio §14.3): the words once they
// rest a moment, a choice at once. What is asked goes in the page's address, as the form's own GET puts
// it there before the page's scripts run, with Enter; so the list has its own link, and Back finds it. The words typed stay in the field and the focus with them, whatever is answered
// meanwhile; an address the form didn't ask for (a link, Back) draws its fields again from what the page
// shows. A choice is a step Back undoes, however it comes to be asked for; words aren't, or each letter would be one.
// Enter asks again, even for what the page shows, since a search can fail. Its fields can stand outside it (`form=`). What
// was typed or chosen before the scripts ran is asked for as they start. Without a connection nothing is
// asked, so the page and what's typed stay, and it's asked once the connection is back. Beside a form of
// the page's own (`held`), nothing is asked while its step is on its way, since a search would give up a
// send that waits (../use-step.ts); and Studio is reached first, since a page asked for in vain leaves
// the browser's own error in its place, with everything typed gone.
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useEffectEvent, useRef, useState, useTransition, type ReactNode } from "react";

import { askedBy, PAUSE_MS, stillAsked } from "../../src/live-search.ts";
import { t } from "../../src/strings.ts";
import { opensAnother } from "../use-step.ts";
import { LiveStatus } from "./live-status.tsx";

/** Whether a field holds something else than what the page drew in it. */
function isChanged(field: Element): boolean {
  if (field instanceof HTMLInputElement) return field.type === "search" && field.value !== field.defaultValue;
  if (!(field instanceof HTMLSelectElement)) return false;
  const drawn = [...field.options].find((option) => option.defaultSelected);
  return drawn !== undefined && !drawn.selected;
}

/** How long a search that couldn't reach Studio waits before it tries again. */
const RETRY_MS = 5000;

/** Whether Studio answers, whatever it answers: `navigator.onLine` only knows of the network's own end. */
async function reached(): Promise<boolean> {
  try {
    await fetch("/icon.svg", { method: "HEAD", cache: "no-store" });
    return true;
  } catch {
    return false;
  }
}

/** The search of a form, whose element takes `form`. */
export function useLiveForm({
  action,
  shown,
  says = null,
  held,
}: {
  /** The page it searches, without a query. */
  readonly action: string;
  /** What the page shows, as this form asks it (src/live-search.ts askedBy, of the fields as drawn). */
  readonly shown: string;
  /** What a screen reader hears once the page shows what was asked: that it's up to date, unless the
   * search failed or found nothing. */
  readonly says?: string | null;
  /** On a page with a form of its own beside the search: whether its step is on its way. */
  readonly held?: boolean | undefined;
}) {
  const beside = held !== undefined;
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [pending, startTransition] = useTransition();
  const [offline, setOffline] = useState(false);
  // What the form asked for and the page doesn't show yet.
  const [asked, setAsked] = useState<readonly string[]>([]);
  const [answered, setAnswered] = useState(false);
  const [drawn, setDrawn] = useState(0);
  // The page shows something else (adjusting state during render, React's own pattern).
  const [seen, setSeen] = useState(shown);
  // A choice not asked for yet; and whether what is on its way is a step: what is asked for meanwhile takes its place,
  // and is the step in its turn.
  const chose = useRef(false);
  const step = useRef(false);
  if (seen !== shown) {
    setSeen(shown);
    const left = stillAsked(asked, shown);
    setAsked(left ?? []);
    setAnswered(left !== null);
    if (left === null) setDrawn(drawn + 1);
  }

  // `again`: even what the page shows already, since a search can fail.
  const ask = useEffectEvent((again = false, there = true) => {
    clearTimeout(timer.current);
    if (held === true || form.current === null) return;
    const wanted = askedBy(new FormData(form.current));
    const same = wanted === ((pending ? asked.at(-1) : undefined) ?? shown);
    if (same) chose.current = false;
    const waits = (!same || again) && !(there && navigator.onLine);
    setOffline(waits);
    if (waits || (same && !again)) return;
    step.current = chose.current || (pending && step.current);
    chose.current = false;
    if (same) {
      setAnswered(true);
      startTransition(() => {
        router.refresh();
      });
      return;
    }
    setAsked([...asked, wanted]);
    const how = step.current ? "push" : "replace";
    startTransition(() => {
      router[how](wanted === "" ? action : `${action}?${wanted}`, { scroll: false });
    });
  });

  const waitsForConnection = useEffectEvent(() => offline);

  // The words typed or chosen while a step ran.
  const wasHeld = useRef(held);
  useEffect(() => {
    if (wasHeld.current === true && held === false) ask();
    wasHeld.current = held;
  }, [held]);
  const refusesEnter = useEffectEvent((event: KeyboardEvent) => {
    if (held === true && event.key === "Enter") event.preventDefault();
  });

  useEffect(() => {
    const field = (target: EventTarget | null) =>
      (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) && target.form === form.current
        ? target
        : null;
    // The last that left to reach Studio: another since takes its place.
    let turn = 0;
    const start = (again = false) => {
      clearTimeout(timer.current);
      if (!beside) {
        ask(again);
        return;
      }
      const own = (turn += 1);
      void reached().then((there) => {
        if (own !== turn) return;
        ask(again, there);
        if (there) return;
        timer.current = setTimeout(() => {
          start(again);
        }, RETRY_MS);
      });
    };
    const wait = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        start();
      }, PAUSE_MS);
    };
    const typed = (event: Event) => {
      if (field(event.target) instanceof HTMLInputElement) wait();
    };
    const chosen = (event: Event) => {
      if (!(field(event.target) instanceof HTMLSelectElement)) return;
      chose.current = true;
      start();
    };
    const pressed = (event: KeyboardEvent) => {
      if (field(event.target) !== null) refusesEnter(event);
    };
    const submitted = (event: SubmitEvent) => {
      if (event.target !== form.current) return;
      event.preventDefault();
      start(true);
    };
    const back = () => {
      if (waitsForConnection()) start(true);
    };
    // Another page is on its way: a search that left after it would take its place.
    const leaving = (event: MouseEvent) => {
      if (!opensAnother(event)) return;
      turn += 1;
      clearTimeout(timer.current);
    };
    document.addEventListener("click", leaving);
    document.addEventListener("input", typed);
    document.addEventListener("change", chosen);
    document.addEventListener("keydown", pressed);
    document.addEventListener("submit", submitted);
    window.addEventListener("online", back);
    // Asked for after the same pause, a choice too: the page's fields may still be typed in as its scripts start.
    const early = [...(form.current?.elements ?? [])].filter(isChanged);
    chose.current = early.some((one) => one instanceof HTMLSelectElement);
    if (early.length > 0) wait();
    return () => {
      turn += 1;
      clearTimeout(timer.current);
      document.removeEventListener("click", leaving);
      document.removeEventListener("input", typed);
      document.removeEventListener("change", chosen);
      document.removeEventListener("keydown", pressed);
      document.removeEventListener("submit", submitted);
      window.removeEventListener("online", back);
    };
  }, [beside]);

  return {
    form,
    /** Another number each time its fields are to be drawn again, as their key. */
    drawn,
    /** What it says, in the row of its field. */
    status: (
      <LiveStatus pending={pending} offline={offline}>
        {answered ? (says ?? t("filters.updated")) : null}
      </LiveStatus>
    ),
  };
}

export function LiveForm({
  action,
  shown,
  says = null,
  held,
  children,
  ...attributes
}: Parameters<typeof useLiveForm>[0] & {
  readonly children: ReactNode;
  readonly id?: string;
  readonly className?: string;
  readonly role?: "search";
  readonly "aria-label"?: string;
  readonly "aria-labelledby"?: string;
}) {
  const { form, drawn, status } = useLiveForm({ action, shown, says, held });
  return (
    <form ref={form} method="get" action={action} {...attributes}>
      <Fragment key={drawn}>{children}</Fragment>
      {status}
    </form>
  );
}
