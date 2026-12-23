"use client";
// Sends a form to its step without React's reset after a form action, which would put a chosen
// option back to the first one while the page still holds it: the form's fields are the page's own
// state, kept when a step is refused. The button pressed names the intent. The form also takes the
// step as its `action`, so one pressed before the page's scripts run is a POST to it, never a GET
// with its fields in the address (T13); once they run, this handler sends it and React's own submit,
// seeing it prevented, resets nothing.
import { startTransition, type SyntheticEvent } from "react";

export function sendWith(act: (form: FormData) => void) {
  return (event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget, event.nativeEvent.submitter);
    startTransition(() => {
      act(form);
    });
  };
}
