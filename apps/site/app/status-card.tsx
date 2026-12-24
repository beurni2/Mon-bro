// A page that is only a state, told in one card, as handoff 3's F14 and handoff 4's F49 draw them: an
// outlined icon in a circle, the page's title, and a line.
import type { ReactNode } from "react";

import { Icon, type IconName } from "./icons.tsx";

export function StatusCard({
  icon,
  title,
  children,
}: {
  readonly icon: IconName;
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="card neutral">
      <div className="status-head">
        <span className="circle">
          <Icon name={icon} />
        </span>
        <h1 className="strong">{title}</h1>
      </div>
      {children}
    </div>
  );
}
