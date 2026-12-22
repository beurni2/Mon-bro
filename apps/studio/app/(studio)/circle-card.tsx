// A card with a pictogram in a cream circle beside its title, as handoff 2's F52 draws its status
// cards and F30, F35 and F36 their outcomes; its tone is its left edge (globals.css, ".card.warn").
// Its title takes focus from code (tabIndex -1), as a step's outcome moves focus to it (T51).
import type { ReactNode } from "react";

import { Icon, type IconName } from "../icons.tsx";

export function CircleCard({
  id,
  icon,
  tone,
  title,
  level = 2,
  role,
  children,
}: {
  readonly id: string;
  readonly icon: IconName;
  readonly tone: "confirmed" | "neutral" | "warn";
  readonly title: string;
  /** The title's level: 3 inside a card that has its own heading. */
  readonly level?: 2 | 3;
  /** "alert" when a step's refusal brings the card, "status" when its outcome does. */
  readonly role?: "alert" | "status";
  readonly children?: ReactNode;
}) {
  const Heading = level === 3 ? "h3" : "h2";
  return (
    <section className={`card ${tone}`} role={role} aria-labelledby={id}>
      <div className="with-circle">
        <span className="circle">
          <Icon name={icon} />
        </span>
        <Heading id={id} className="card-lead" tabIndex={-1}>
          {title}
        </Heading>
      </div>
      {children}
    </section>
  );
}
