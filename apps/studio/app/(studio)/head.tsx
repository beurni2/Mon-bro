// The head of a Studio page, as handoff 1's F48 and handoff 2's frames draw it: where it is
// ("Founder Studio · Marchés"), the environment's badge on `dev` (handoff 2's check, D2: from the
// overview's `environment`, src/viewer.ts), then the title and what follows it. The title can take
// focus, so a step that changes the page moves focus there.
import type { ReactNode, Ref } from "react";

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
    <div className="page-head">
      <div className="crumb-row">
        <p className="crumb">{section}</p>
        {badge === null ? null : <p className="badge">{badge}</p>}
      </div>
      <h1 ref={titleRef} tabIndex={-1}>
        {title}
      </h1>
      {children}
    </div>
  );
}
