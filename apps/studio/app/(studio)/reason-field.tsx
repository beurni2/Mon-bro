"use client";
// The reason's field of the decisions S02 and S03 take: its label, its help, and what it
// lacks once the operator left it empty or sent it without one (F49's marked field), announced by
// its alert. Its id is "field-reason", which a form focuses when a send lacked the reason.
import { REASON_MAX } from "../../src/command.ts";

/** The reason's field, with its help and what it lacks. */
export function ReasonField({
  label,
  help,
  missing,
  placeholder,
  value,
  required,
  invalid,
  onChange,
  onBlur,
}: {
  readonly label: string;
  readonly help: string;
  readonly missing: string;
  readonly placeholder: string;
  readonly value: string;
  readonly required: boolean;
  readonly invalid: boolean;
  readonly onChange: (value: string) => void;
  readonly onBlur: () => void;
}) {
  return (
    <>
      <label htmlFor="field-reason" className="card-lead">
        {label}
      </label>
      <textarea
        id="field-reason"
        name="reason"
        rows={3}
        maxLength={REASON_MAX}
        required={required}
        className={invalid ? "reason-field invalid" : "reason-field"}
        placeholder={placeholder}
        aria-invalid={invalid}
        aria-describedby="reason-help reason-error"
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        onBlur={onBlur}
      />
      <p id="reason-help" className="secondary">
        {help}
      </p>
      <p id="reason-error" className="field-error" role="alert">
        {invalid ? missing : null}
      </p>
    </>
  );
}
