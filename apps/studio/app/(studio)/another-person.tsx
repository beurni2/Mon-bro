// What stands in place of a step about money, or about a Plan d'offre, that whoever reads has a part in themselves (FQ150;
// the contract's `your_part`): they made that purchase or have a place in that plan, or they work in that shop. They read
// it all; another person decides, and the API refuses it to them.
import type { ReactNode } from "react";

import { t } from "../../src/page-strings.ts";
import type { YourPart } from "../../src/reading.ts";
import { StatusPanel } from "./status.tsx";

export function AnotherPerson({
  to,
  part,
  level = 2,
  children,
}: {
  /** What that person has to settle. */
  readonly to: "refund" | "payout" | "difference" | "case" | "plan";
  readonly part: YourPart;
  /** The title's level: 3 inside a section that has its own heading. */
  readonly level?: 2 | 3;
  /** The way back, on a page that holds nothing else. */
  readonly children?: ReactNode;
}) {
  return (
    <StatusPanel tone="neutral" title={t(`anotherPerson.${to}`)} titleId="another-person-title" level={level}>
      <p>{t(to === "plan" && part === "buyer" ? "anotherPerson.place" : `anotherPerson.${part}`)}</p>
      {children}
    </StatusPanel>
  );
}
