// A state that isn't the page's content, as ux §03 asks: the state, its consequence, a reference
// when there is one, and the safe next action (ux §22). Laid out as handoff 0's "12 / Retours
// d'état" sheet: a panel with a left edge, critical for a failure, forest once something is confirmed
// (part 7's F50). A panel may carry a pictogram
// beside its title, in a cream circle, as handoff 4's part 2 draws F21's "Terme non enregistré".
import type { ReactNode } from "react";

import { Icon, type IconName } from "../icons.tsx";

export function StatusPanel({
  tone,
  title,
  children,
  role,
  titleId = "status-title",
  level = 2,
  icon,
}: {
  readonly tone: "neutral" | "critical" | "confirmed";
  readonly title: string;
  readonly children?: ReactNode;
  readonly role?: "alert" | "status";
  /** The title's id, when a page shows more than one panel. */
  readonly titleId?: string;
  /** The title's level: 3 inside a section that has its own heading. */
  readonly level?: 2 | 3;
  /** A pictogram beside the title, in a cream circle. */
  readonly icon?: IconName | undefined;
}) {
  const Heading = level === 3 ? "h3" : "h2";
  // Focusable, so a step that failed can take the focus there.
  const heading = (
    <Heading id={titleId} tabIndex={-1}>
      {title}
    </Heading>
  );
  return (
    <section className={`panel status ${tone}`} role={role} aria-labelledby={titleId}>
      {icon === undefined ? (
        heading
      ) : (
        <div className="with-circle">
          <span className="circle">
            <Icon name={icon} />
          </span>
          {heading}
        </div>
      )}
      {children}
    </section>
  );
}
