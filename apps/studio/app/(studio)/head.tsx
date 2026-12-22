// The head of a Studio page, as handoff 1's F48, handoff 2's and handoff 4's frames draw it: where
// it is ("Founder Studio · Marchés"), the environment's badge on `dev` (handoff 2's check, D2: from
// the overview's `environment`, src/viewer.ts) and the viewer's access (./viewer-access.tsx; handoff
// 4's parts 2, 7 and 8), the destination's pages when it has several (./destination-tabs.tsx; the same
// parts), then the title and what follows it. The title can take focus, so a step that changes the
// page moves focus there. Its box is the query container that decides whether an action fits beside
// the title (globals.css, `.head-action`).
import { Suspense, type ReactNode, type Ref } from "react";

import { DestinationTabs } from "./destination-tabs.tsx";
import { AccessBadge } from "./viewer-access.tsx";

export function PageHead({
  section,
  badge,
  title,
  titleRef,
  children,
}: {
  /** Where the page is: "Founder Studio · Marchés". */
  readonly section: string;
  /** The environment's name, on `dev`; null on `prod` or when the overview couldn't say. */
  readonly badge: string | null;
  readonly title: string;
  readonly titleRef?: Ref<HTMLHeadingElement>;
  readonly children?: ReactNode;
}) {
  return (
    <div className="page-head-box">
      <div className="page-head">
        <div className="crumb-row">
          <p className="crumb">{section}</p>
          <div className="head-badges">
            {badge === null ? null : <p className="badge">{badge}</p>}
            <AccessBadge />
          </div>
        </div>
        <Suspense fallback={null}>
          <DestinationTabs />
        </Suspense>
        <h1 ref={titleRef} tabIndex={-1}>
          {title}
        </h1>
        {children}
      </div>
    </div>
  );
}
