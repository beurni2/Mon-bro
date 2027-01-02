import type { ReactNode } from "react";

/** How many Plans d'offre show at once. */
export const PLANS_SHOWN = 3;

/** Cards, the first `shown` of them at once; the others open in place, without a script. */
export function Listed({
  rows,
  shown,
  all,
  end = null,
  wide = false,
}: {
  readonly rows: readonly ReactNode[];
  readonly shown: number;
  readonly all: string;
  /** What to say after the last card: under it, or once they're all open. */
  readonly end?: string | null;
  /** One to a row on a phone, for cards that say more. */
  readonly wide?: boolean;
}) {
  const kind = wide ? "cards wide" : "cards";
  return (
    <>
      <ul className={kind} role="list">
        {rows.slice(0, shown)}
      </ul>
      {rows.length <= shown ? (
        end === null ? null : (
          <p className="sub">{end}</p>
        )
      ) : (
        <details className="others">
          <summary>{all}</summary>
          <ul className={kind} role="list">
            {rows.slice(shown)}
          </ul>
          {end === null ? null : <p className="sub">{end}</p>}
        </details>
      )}
    </>
  );
}
