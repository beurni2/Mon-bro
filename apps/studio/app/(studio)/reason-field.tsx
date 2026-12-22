"use client";
// The reason's field of the decisions S02 and S03 take: its label, its help, and what it
// lacks once the operator left it empty or sent it without one (F49's marked field), announced by
// its alert. Its id is "field-reason", which a form focuses when a send lacked the reason; another
// text a decision takes (S02's message to the shop) is the same field by another name
// ("field-message").
import { REASON_MAX } from "../../src/command.ts";

/** The reason's field, with its help and what it lacks. */
export function ReasonField({
  name = "reason",
  label,
  help,
  missing,
  placeholder,
  value,
  required,
  readOnly = false,
  invalid,
  onChange,
  onBlur,
}: {
  /** The form's field: "reason" unless said. */
  readonly name?: "reason" | "message";
  readonly label: string;
  readonly help: string;
  readonly missing: string;
  readonly placeholder: string;
  readonly value: string;
  readonly required: boolean;
  /** Sent and still without an answer: read, no longer typed (part 7's F56). */
  readonly readOnly?: boolean;
  readonly invalid: boolean;
  readonly onChange: (value: string) => void;
  readonly onBlur: () => void;
}) {
  return (
    <>
      <label htmlFor={`field-${name}`} className="card-lead">
        {label}
      </label>
      <textarea
        id={`field-${name}`}
        name={name}
        rows={3}
        maxLength={REASON_MAX}
        required={required}
        readOnly={readOnly}
        className={invalid ? "reason-field invalid" : "reason-field"}
        placeholder={placeholder}
        aria-invalid={invalid}
        aria-describedby={`${name}-help ${name}-error`}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        onBlur={onBlur}
      />
      <p id={`${name}-help`} className="secondary">
        {help}
      </p>
      <p id={`${name}-error`} className="field-error" role="alert">
        {invalid ? missing : null}
      </p>
    </>
  );
}
