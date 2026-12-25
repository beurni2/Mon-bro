"use client";
// A text an operator writes in a case, for the buyer, the shop or the team (spec §19; T9).
import { TEXT_MAX } from "../../../../../src/cases.ts";

/** A text the operator writes: its label, which says who reads it, and what it lacks once sent. */
export function TextField({
  id,
  name,
  label,
  help = null,
  missing,
  value,
  readOnly = false,
  onChange,
}: {
  readonly id: string;
  readonly name: string;
  readonly label: string;
  /** What never to write there. */
  readonly help?: string | null;
  /** What it lacks, after a send without it; null otherwise. */
  readonly missing: string | null;
  readonly value: string;
  /** While it's being sent, or held as it was sent. */
  readonly readOnly?: boolean;
  readonly onChange: (value: string) => void;
}) {
  return (
    <>
      <label htmlFor={id} className="card-lead">
        {label}
      </label>
      {help === null ? null : <p id={`${id}-help`}>{help}</p>}
      <textarea
        id={id}
        name={name}
        rows={4}
        maxLength={TEXT_MAX}
        className={missing === null ? "reason-field" : "reason-field invalid"}
        aria-invalid={missing !== null}
        aria-describedby={help === null ? `${id}-error` : `${id}-help ${id}-error`}
        value={value}
        readOnly={readOnly}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      <p id={`${id}-error`} className="field-error" role="alert">
        {missing}
      </p>
    </>
  );
}
