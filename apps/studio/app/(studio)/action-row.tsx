"use client";
// An action a record offers, closed until it's chosen (studio §4.4, "Action section"; §12, FS-04:
// "Editors open only on selection"): its name on a line of its own, its form under it once opened.
// The browser's own disclosure, so it opens before the page's scripts run; those of one `group` open
// one at a time.
import type { ReactNode } from "react";

import { Icon } from "../icons.tsx";

export function ActionRow({
  group,
  title,
  open,
  onOpen,
  children,
}: {
  readonly group: string;
  readonly title: ReactNode;
  readonly open: boolean;
  /** The operator opened it, or closed it. */
  readonly onOpen: (open: boolean) => void;
  readonly children: ReactNode;
}) {
  return (
    <details
      className="action"
      name={group}
      open={open}
      onToggle={(event) => {
        onOpen(event.currentTarget.open);
      }}
    >
      <summary>
        <span>{title}</span>
        <Icon name="chevron" />
      </summary>
      {children}
    </details>
  );
}
