// The head of S01's geography pages, as F48 draws it: where it is ("Founder Studio · Marchés"), the
// "Démonstration" badge on the contract's mock, then the title and what follows it. The title can
// take focus, so a step that changes the page moves focus there (./flow.tsx).
import type { ReactNode, Ref } from "react";

import { t } from "../../../src/strings.ts";

export function PageHead({
  demo,
  title,
  titleRef,
  children,
}: {
  readonly demo: boolean;
  readonly title: string;
  readonly titleRef?: Ref<HTMLHeadingElement>;
  readonly children?: ReactNode;
}) {
  return (
    <div className="page-head">
      <div className="crumb-row">
        <p className="crumb">{t("geography.section")}</p>
        {demo ? <p className="badge">{t("overview.demo")}</p> : null}
      </div>
      <h1 ref={titleRef} tabIndex={-1}>
        {title}
      </h1>
      {children}
    </div>
  );
}
