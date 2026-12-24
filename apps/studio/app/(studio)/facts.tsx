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

/** Several things under one label, one a line. */
export function Lines({ lines }: { readonly lines: readonly string[] }) {
  return lines.map((line, index) => (
    // Two shops may bear one name: their order is the key.
    <span key={index} className="block">
      {line}
    </span>
  ));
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
        .map((fact, index) => (
          // Two facts may bear one label (an attribute, and a detail the shop added): their order is the key.
          <div key={index} className={fact.long === true ? "long" : undefined}>
            <dt>{fact.label}</dt>
            <dd className={fact.figure === true ? "figure" : undefined}>{fact.value}</dd>
          </div>
        ))}
    </dl>
  );
}
