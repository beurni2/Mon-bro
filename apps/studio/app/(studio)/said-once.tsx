"use client";
// What was just done, over a record's actions (studio §15): a type saved, a category created. Said
// once: it takes the focus, and the address loses what said it, so a reload or a link shared doesn't
// say it again.
import { useEffect, type ReactNode } from "react";

import { StatusPanel } from "./status.tsx";

export function SaidOnce({
  href,
  title,
  children,
}: {
  /** The page's address without it. */
  readonly href: string;
  readonly title: string;
  readonly children?: ReactNode;
}) {
  useEffect(() => {
    document.getElementById("done-title")?.focus();
    window.history.replaceState(null, "", href);
    // Another thing done on the same page is said in its turn.
  }, [href, title]);
  return (
    <StatusPanel tone="confirmed" role="status" titleId="done-title" title={title} level={3}>
      {children}
    </StatusPanel>
  );
}
