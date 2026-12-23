// A record's facts (studio §4.4, "Description list"): each label with its value beside it, or under
// it where the line is too short. A fact there is nothing to say of isn't listed.
import type { ReactNode } from "react";

export interface Fact {
  readonly label: string;
  readonly value: ReactNode;
  /** An amount or a count, its digits aligned. */
  readonly figure?: boolean;
  /** Words someone wrote: under their label on a phone, where beside it they'd be a narrow column. */
  readonly long?: boolean;
}

export function Facts({
  facts,
  stacked = false,
}: {
  readonly facts: readonly (Fact | null)[];
  readonly stacked?: boolean;
}) {
  return (
    <dl className={stacked ? "facts stacked" : "facts"}>
      {facts
        .filter((fact) => fact !== null)
        .map((fact) => (
          <div key={fact.label} className={fact.long === true ? "long" : undefined}>
            <dt>{fact.label}</dt>
            <dd className={fact.figure === true ? "figure" : undefined}>{fact.value}</dd>
          </div>
        ))}
    </dl>
  );
}
