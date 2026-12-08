// A state that isn't the page's content, as ux §03 asks: the state, its consequence, a reference
// when there is one, and the safe next action (ux §22). Laid out as handoff 0's "12 / Retours
// d'état" sheet: a panel with a left edge, critical for a failure. Its pictograms wait for handoff
// 0's delivery to reach design/reference/claude-design/ (app lane, slice 12).
import type { ReactNode } from "react";

export function StatusPanel({
  tone,
  title,
  children,
  role,
  titleId = "status-title",
  level = 2,
}: {
  readonly tone: "neutral" | "critical";
  readonly title: string;
  readonly children: ReactNode;
  readonly role?: "alert" | "status";
  /** The title's id, when a page shows more than one panel. */
  readonly titleId?: string;
  /** The title's level: 3 inside a section that has its own heading. */
  readonly level?: 2 | 3;
}) {
  const Heading = level === 3 ? "h3" : "h2";
  return (
    <section className={`panel status ${tone}`} role={role} aria-labelledby={titleId}>
      {/* Focusable, so a step that failed can take the focus there. */}
      <Heading id={titleId} tabIndex={-1}>
        {title}
      </Heading>
      {children}
    </section>
  );
}
