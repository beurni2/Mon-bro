"use client";
// The price drops, a line each, and the one thing to do with them (S05; ADR-099; T51, T54): « Montrer aux abonnés », for
// an administrator. A line leaves the list once it's shown. How the last press ended stands over the lines, with the
// product and the shop it was for, and takes the focus: the button pressed may be gone.
import { type ReactNode, useEffect, useRef, useState } from "react";

import { t } from "../../../../../src/strings.ts";
import { Doing } from "../../../../interrupted.tsx";
import { useStep } from "../../../../use-step.ts";
import { PressKey } from "../../../press-key.tsx";
import { Refused } from "../../../refused.tsx";
import { sendWith } from "../../../send-with.ts";
import { StatusPanel } from "../../../status.tsx";
import { showStep } from "./actions.ts";
import type { ShowState } from "./steps.ts";

/** What a line shows, in words. */
export interface DropLine {
  readonly id: string;
  readonly version: number;
  readonly shop: string;
  readonly zone: string;
  readonly product: string;
  readonly pack: string | null;
  readonly before: string;
  readonly now: string;
  readonly since: string;
  /** « la baisse de Riz parfumé chez Alimentation Wend, Pissy »: which one the button shows, for a screen reader. */
  readonly spoken: string;
  /** « Riz parfumé, Alimentation Wend »: which one a press was for, over the lines. */
  readonly name: string;
}

type Ended = NonNullable<ShowState["ended"]>;
/** The page's words, written on the server: no other page downloads them. */
export interface DropWords {
  readonly caption: string;
  readonly columns: Readonly<Record<"shop" | "product" | "before" | "now" | "since" | "action", string>>;
  readonly show: string;
  readonly showing: string;
  readonly ended: Readonly<Record<Exclude<Ended, "refused">, { readonly title: string; readonly line?: string }>>;
}

export function Drops({
  lines,
  words,
  canShow,
  empty,
}: {
  readonly lines: readonly DropLine[];
  readonly words: DropWords;
  readonly canShow: boolean;
  /** In the lines' place when there's none. */
  readonly empty: ReactNode;
}) {
  const [state, act, pending] = useStep<ShowState>(showStep, {});
  const [pressed, setPressed] = useState<DropLine | null>(null);
  const shown = useRef(state);
  useEffect(() => {
    if (shown.current === state) return;
    shown.current = state;
    document.getElementById("result-title")?.focus();
  }, [state]);
  const { columns } = words;
  return (
    <>
      {/* Not while another is on its way: what's said is the last one's, by its name. */}
      {pending ? null : <Ending state={state} words={words} of={pressed?.name} />}
      {lines.length === 0 ? (
        empty
      ) : (
        <table className="datatable worklist" aria-label={words.caption}>
          <thead>
            <tr>
              <th scope="col">{columns.shop}</th>
              <th scope="col">{columns.product}</th>
              <th scope="col">{columns.before}</th>
              <th scope="col">{columns.now}</th>
              <th scope="col">{columns.since}</th>
              {canShow ? (
                <th scope="col">
                  <span className="visually-hidden">{columns.action}</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr key={line.id}>
                <th scope="row">
                  <span className="strong block">{line.shop}</span>
                  <span className="cell-line secondary">{line.zone}</span>
                </th>
                <td data-label={columns.product}>
                  {line.product}
                  {line.pack === null ? null : <span className="cell-line secondary">{line.pack}</span>}
                </td>
                <td className="figure" data-label={columns.before}>
                  {line.before}
                </td>
                <td className="figure" data-label={columns.now}>
                  <strong>{line.now}</strong>
                </td>
                <td className="when" data-label={columns.since}>
                  {line.since}
                </td>
                {canShow ? (
                  <td className="open">
                    <form
                      action={act}
                      onSubmit={(event) => {
                        setPressed(line);
                        sendWith(act)(event);
                      }}
                    >
                      <PressKey />
                      <input type="hidden" name="drop" value={line.id} />
                      <input type="hidden" name="version" value={String(line.version)} />
                      <button type="submit" className="link-button" disabled={pending}>
                        <span>
                          <Doing pending={pending && pressed?.id === line.id} busy={words.showing}>
                            {words.show}
                          </Doing>
                          <span className="visually-hidden"> {line.spoken}</span>
                        </span>
                      </button>
                    </form>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function Ending({
  state,
  words,
  of,
}: {
  readonly state: ShowState;
  readonly words: DropWords;
  /** The drop it was for; unknown to a page sent before its scripts ran. */
  readonly of: string | undefined;
}) {
  if (state.ended === undefined) return null;
  if (state.ended === "refused") {
    return (
      <Refused
        operation="showStudioPriceDrop"
        scope="action"
        roles={state.roles}
        reference={state.reference}
        titleId="result-title"
      />
    );
  }
  const { title, line } = words.ended[state.ended];
  const [tone, role] = (
    { shown: ["confirmed", "status"], failed: ["critical", "alert"] } as Partial<
      Record<Ended, ["confirmed" | "critical", "status" | "alert"]>
    >
  )[state.ended] ?? ["neutral", "alert"];
  return (
    <StatusPanel tone={tone} role={role} title={title} titleId="result-title">
      {of === undefined ? null : <p className="strong">{of}</p>}
      {line === undefined ? null : <p>{line}</p>}
      {state.ended === "failed" ? (
        <>
          <p className="secondary">{t("common.reference", { reference: state.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </>
      ) : null}
    </StatusPanel>
  );
}
