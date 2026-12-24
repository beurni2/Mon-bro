"use client";
// The key of a command its form sends for the first time (T54). Before the page's scripts run, the
// browser itself sends the form, once per press, and Studio's server would make a key each time: two
// presses, two commands. The form holds one instead, made with the page. Once the scripts run, each send
// carries its own (app/use-step.ts), so the browser's needn't be the server's.
import { useState } from "react";

import { PRESS } from "../../src/command.ts";

export function PressKey() {
  const [key] = useState(() => crypto.randomUUID());
  return <input type="hidden" name={PRESS.key} value={key} suppressHydrationWarning />;
}
