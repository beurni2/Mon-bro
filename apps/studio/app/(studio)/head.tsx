// The head of a Studio page (studio §4.1): its title, then one line when it's needed and what it
// holds beside it. Where the page stands is above it, in the frame (./wayfinding.tsx); the
// environment and the operator are in the header (./layout.tsx). The title can take focus, so a step
// that changes the page moves focus there. Its box is the query container that decides whether an
// action fits beside the title (globals.css, `.head-action`).
import type { ReactNode, Ref } from "react";

export function PageHead({
  title,
  titleRef,
  children,
}: {
  /** Words, or words with a reference kept on one line (./assistance/masked.tsx). */
  readonly title: ReactNode;
  readonly titleRef?: Ref<HTMLHeadingElement>;
  readonly children?: ReactNode;
}) {
  return (
    <div className="page-head-box">
      <div className="page-head">
        <h1 ref={titleRef} tabIndex={-1}>
          {title}
        </h1>
        {children}
      </div>
    </div>
  );
}
