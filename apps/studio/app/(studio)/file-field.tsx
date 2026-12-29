"use client";
// The field of a file to send (S07's proof), or of several (S02's photos): the browser's own field lies, unseen, over a
// button in French, so its picker, its focus and a file dropped on it stay the browser's. Under it, one file's name,
// what's wrong, and what may be sent.
import type { ReactNode, Ref } from "react";

import { t } from "../../src/strings.ts";

export function FileField({
  label,
  field,
  types,
  multiple = false,
  fileName,
  held,
  problem,
  help,
  disabled,
  onChoose,
  children,
}: {
  readonly label: string;
  readonly field: Ref<HTMLInputElement>;
  readonly types: readonly string[];
  /** Several at once: the page lists them itself. */
  readonly multiple?: boolean;
  /** The name of the file in the field, as the page shows it. */
  readonly fileName: string | null;
  /** While a send is taken up again, the file stays in the field, named and not to be changed. */
  readonly held: boolean;
  /** What's wrong with the file, in words; null when nothing is. */
  readonly problem: string | null;
  readonly help: string;
  readonly disabled: boolean;
  readonly onChoose: (files: readonly File[]) => void;
  /** More to know before choosing, under the help. */
  readonly children?: ReactNode;
}) {
  return (
    <div className="fieldbox">
      <label id="file-label" htmlFor="field-file">
        {label}
      </label>
      {held ? <p className="code">{fileName}</p> : null}
      <div className="field" hidden={held}>
        <div className={problem === null ? "file-control" : "file-control invalid"}>
          <input
            id="field-file"
            ref={field}
            name="file"
            type="file"
            accept={types.join(",")}
            multiple={multiple}
            aria-labelledby="file-label file-button"
            aria-invalid={problem !== null}
            aria-describedby={multiple ? "file-error file-help" : "file-name file-error file-help"}
            // Its label opens it even hidden.
            disabled={disabled || held}
            onChange={(event) => {
              onChoose(Array.from(event.target.files ?? []));
            }}
          />
          <span id="file-button" className="secondary-button" aria-hidden="true">
            {t(multiple ? "photos.upload.chooseFiles" : "photos.upload.chooseFile")}
          </span>
          {multiple ? null : (
            <span id="file-name" className="secondary code">
              {fileName ?? t("photos.upload.noFile")}
            </span>
          )}
        </div>
        <p id="file-error" className="field-error" role="alert">
          {problem}
        </p>
        <div id="file-help" className="field">
          <p className="secondary">{help}</p>
          {children}
        </div>
      </div>
    </div>
  );
}
