"use client";
// The reason's field of the decisions S02 and S03 take: its label, its help, and what it
// lacks once the operator left it empty or sent it without one (F49's marked field), announced by
// its alert. Its id is "field-reason", which a form focuses when a send lacked the reason; another
// text a decision takes (S02's message to the shop, S05's note on a check) is the same field by another
// name ("field-message", "field-note"). Where a page has several forms, each names its own ("field-reject-reason").
import { REASON_MAX } from "../../src/command.ts";

/** The reason's field, with its help and what it lacks. */
export function ReasonField({
  name = "reason",
  form,
  label,
  help,
  missing,
  placeholder,
  value,
  required,
  readOnly = false,
  max = REASON_MAX,
  invalid,
  onChange,
  onBlur,
}: {
  /** The form's field: "reason" unless said. */
  readonly name?: "reason" | "message" | "note";
  /** The page's form it stands in, when the page has several. */
  readonly form?: string;
  readonly label: string;
  readonly help: string;
  readonly missing: string;
  readonly placeholder?: string;
  readonly value: string;
  readonly required: boolean;
  /** Sent and still without an answer: read, no longer typed (part 7's F56). */
  readonly readOnly?: boolean;
  /** The characters it takes, when the contract asks fewer than for a reason. */
  readonly max?: number;
  readonly invalid: boolean;
  readonly onChange: (value: string) => void;
  readonly onBlur?: () => void;
}) {
  const id = form === undefined ? name : `${form}-${name}`;
  return (
    <>
      <label htmlFor={`field-${id}`} className="card-lead">
        {label}
      </label>
      <textarea
        id={`field-${id}`}
        name={name}
        rows={3}
        maxLength={max}
        required={required}
        readOnly={readOnly}
        className={invalid ? "reason-field invalid" : "reason-field"}
        placeholder={placeholder}
        aria-invalid={invalid}
        aria-describedby={`${id}-help ${id}-error`}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        onBlur={onBlur}
      />
      <p id={`${id}-help`} className="secondary">
        {help}
      </p>
      <p id={`${id}-error`} className="field-error" role="alert">
        {invalid ? missing : null}
      </p>
    </>
  );
}
