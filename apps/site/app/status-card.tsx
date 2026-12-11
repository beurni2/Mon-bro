// A state told in a card, as handoff 3's part 3 draws them (F13 to F15): an outlined icon in a
// circle, a title, a line, and a border on the left, forest for what Mon Bro confirms and grey
// otherwise. The title's level is the page's to choose, so the outline of headings stays whole.
import type { ReactNode } from "react";

import { Icon, type IconName } from "./icons.tsx";

export function StatusCard({
  icon,
  title,
  level,
  confirmed = false,
  children,
}: {
  readonly icon: IconName;
  readonly title: string;
  readonly level: 1 | 2 | 3;
  readonly confirmed?: boolean;
  readonly children: ReactNode;
}) {
  const Heading = `h${String(level)}` as "h1" | "h2" | "h3";
  return (
    <div className={`card status ${confirmed ? "confirmed" : "neutral"}`}>
      <div className="status-head">
        <span className="circle">
          <Icon name={icon} />
        </span>
        <Heading className="strong">{title}</Heading>
      </div>
      {children}
    </div>
  );
}
