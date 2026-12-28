"use client";
// What a search that answers by itself says (./live-form.tsx, ./use-live-search.ts): while it's on its
// way, in the corner of its form, so nothing moves; then what it found, to a screen reader alone, whose
// focus stays in the field; and that it waits, without a connection.
import type { ReactNode } from "react";

import { t } from "../../src/strings.ts";
import { Doing } from "../interrupted.tsx";

export function LiveStatus({
  pending,
  offline,
  children,
}: {
  readonly pending: boolean;
  /** It waits for the connection. */
  readonly offline: boolean;
  /** What it found, in words; nothing before the first search. */
  readonly children: ReactNode;
}) {
  return (
    <>
      <span role="status" className="live-status secondary">
        <Doing pending={pending} busy={<span className="live-doing">{t("filters.searching")}</span>}>
          <span className="visually-hidden">{children}</span>
        </Doing>
      </span>
      {offline ? (
        <p role="alert" className="field-error">
          {t("filters.offline")}
        </p>
      ) : null}
    </>
  );
}
