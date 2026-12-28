"use client";
// Sends a form to its step on Studio's server, whatever the connection does (studio §15, "Unknown
// result"; T54). The server says itself when the API didn't answer; this is the other cut, between the
// browser and Studio. React would take the send's failure for the page's own and put an error page in
// its place, with everything typed gone. Here the step waits instead: the page stays as it is,
// ./interrupted.tsx says the connection was cut, and "Renvoyer" sends the very same thing. The form
// carries its press (src/command.ts `Press`), so what the first send may have made is never made twice.
// A page doesn't change while a step runs (React holds the navigation until it ends): a send that waits
// is given up as soon as the operator leaves.
import { unstable_isUnrecognizedActionError, unstable_rethrow } from "next/navigation";
import { useActionState, useMemo, useSyncExternalStore } from "react";

import { PRESS } from "../src/command.ts";

/** A send that didn't come to an end: `lost`, with no answer from Studio, and `failed`, which met a fault
 * of Studio's, both to send again as they were; `updated`, one Studio no longer knows, since it was
 * deployed again while the page was open. */
export interface Interruption {
  readonly kind: "lost" | "failed" | "updated";
  /** A try of it was lost or failed, so it may have been recorded all the same. */
  readonly maybe: boolean;
  /** Being sent again. */
  readonly sending: boolean;
  /** Sends it again, or gives it up. */
  readonly settle: (what: "resend" | "giveUp") => void;
}

/** The sends that wait; the page speaks of the last. */
let waiting: readonly Interruption[] = [];
const listeners = new Set<() => void>();

function change(was: Interruption | null, now: Interruption | null): void {
  if (was === now) return;
  waiting = [...waiting.filter((one) => one !== was), ...(now === null ? [] : [now])];
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The send that waits on this page, if there's one. */
export function useInterruption(): Interruption | null {
  return useSyncExternalStore(
    subscribe,
    () => waiting.at(-1) ?? null,
    () => null,
  );
}

/** The form last submitted: the one a step that starts was sent by. */
let submitted: EventTarget | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("submit", (event) => (submitted = event.target), true);
}

/** Whether a click opens another page here: not in a new tab, nor this one again. */
export function opensAnother(event: MouseEvent): boolean {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  const link = event.target instanceof Element ? event.target.closest("a") : null;
  if (link === null || link.href === "" || !["", "_self"].includes(link.target)) return false;
  return pageOf(link) !== pageOf(location);
}

const pageOf = (at: { readonly pathname: string; readonly search: string }) => at.pathname + at.search;

/** Calls `leave` when the operator opens another page, goes back, or sends another form. */
function onLeaving(leave: () => void): () => void {
  const own = submitted;
  const here = pageOf(location);
  const clicked = (event: MouseEvent) => {
    if (opensAnother(event)) leave();
  };
  const sent = (event: Event) => {
    if (event.target !== own) leave();
  };
  const moved = () => {
    if (pageOf(location) !== here) leave();
  };
  window.addEventListener("click", clicked, true);
  window.addEventListener("submit", sent, true);
  window.addEventListener("popstate", moved);
  return () => {
    window.removeEventListener("click", clicked, true);
    window.removeEventListener("submit", sent, true);
    window.removeEventListener("popstate", moved);
  };
}

/** What it answers is the state; most take any previous one, checking what the browser sent back. */
type Step<S> = (previous: NoInfer<S>, form: FormData) => Promise<S>;

/** Whether Next raised it to change the page: a redirect, which a step's answer can be. */
function changesPage(error: unknown): boolean {
  try {
    unstable_rethrow(error);
    return false;
  } catch {
    return true;
  }
}

/** Whether Studio's server answered with a fault of its own, which Next names by a digest. */
const answered = (error: unknown) => typeof error === "object" && error !== null && "digest" in error;

/** The step, sent again for as long as it takes. */
function lasting<S>(step: Step<S>): Step<S> {
  return async (previous, form) => {
    form.set(PRESS.key, crypto.randomUUID());
    const send = { left: false, maybe: false, shown: null as Interruption | null };
    const show = (next: Interruption | null) => {
      change(send.shown, next);
      send.shown = next;
    };
    const stop = onLeaving(() => {
      send.left = true;
      send.shown?.settle("giveUp");
    });
    try {
      for (;;) {
        try {
          return await step(previous, form);
        } catch (error) {
          if (changesPage(error)) throw error;
          const kind = unstable_isUnrecognizedActionError(error) ? "updated" : answered(error) ? "failed" : "lost";
          if (kind !== "updated") send.maybe = true;
          if (send.left) return previous;
          const { maybe } = send;
          const what = await new Promise<"resend" | "giveUp">((settle) => {
            show({ kind, maybe, sending: false, settle });
          });
          if (what === "giveUp") return previous;
          show({ kind, maybe, sending: true, settle: () => undefined });
          form.set(PRESS.again, "1");
        }
      }
    } finally {
      stop();
      show(null);
    }
  };
}

/**
 * React's `useActionState` for a step of Studio's, whose send outlives a cut connection. On the server
 * the step itself is passed, as a form pressed before the page's scripts run posts to it (T13).
 */
export function useStep<S>(step: Step<S>, initial: S, permalink?: string) {
  const sent = useMemo(() => (typeof window === "undefined" ? step : lasting(step)), [step]);
  // React's own types are for a state that could be a promise, which a step's never is.
  return useActionState<S, FormData>(
    sent as (previous: Awaited<S>, form: FormData) => Promise<S>,
    initial as Awaited<S>,
    permalink,
  );
}
