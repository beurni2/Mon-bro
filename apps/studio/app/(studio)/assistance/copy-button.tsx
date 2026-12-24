"use client";
// "Copier" beside an account's reference, or "Copier la référence" where the reference stands apart
// from it: the reference is random and never a secret (the contract's StudioAccountMatch), copied for
// support's own notes (spec §24). The button names the reference for assistive technology, and says it
// was copied, or that it couldn't be (no clipboard outside a secure page): its words are emptied first,
// so a second copy is heard again.
import { useState } from "react";

import { t } from "../../../src/strings.ts";
import { Icon } from "../../icons.tsx";

export function CopyButton({ reference, named = false }: { readonly reference: string; readonly named?: boolean }) {
  const [said, setSaid] = useState<"done" | "failed" | null>(null);
  return (
    <span className="copy">
      <button
        type="button"
        className="link-button"
        aria-label={t("support.copy.label", { reference })}
        onClick={() => {
          setSaid(null);
          let writing: Promise<void>;
          try {
            writing = navigator.clipboard.writeText(reference);
          } catch (error) {
            writing = Promise.reject(error instanceof Error ? error : new Error("clipboard"));
          }
          writing.then(
            () => {
              setSaid("done");
            },
            () => {
              setSaid("failed");
            },
          );
        }}
      >
        <Icon name="copy" />
        {t(named ? "support.copy.named" : "support.copy.button")}
      </button>
      <span role="status" className="secondary">
        {said === null ? null : t(said === "done" ? "support.copy.done" : "support.copy.failed", { reference })}
      </span>
    </span>
  );
}
