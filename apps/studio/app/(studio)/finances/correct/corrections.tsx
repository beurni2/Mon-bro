// The corrections of Mon Bro's accounts on the page of what they're about, a difference with the partner (S12) or a
// payment it took back (S07; spec §16, §17; ux §20; FQ127; T38, T40): the way to propose one, to decide the one that
// waits, or to give the money back; and each one proposed, under the sums it never changes.
import Link from "next/link";

import {
  effectLines,
  freedLines,
  ownProposal,
  proposedIn,
  type Corrected,
  type Correcting,
  type Correction,
} from "../../../../src/corrections.ts";
import { t } from "../../../../src/page-strings.ts";
import type { YourPart } from "../../../../src/reading.ts";
import { AnotherPerson } from "../../another-person.tsx";
import { Facts, Lines } from "../../facts.tsx";
import { waitsFor } from "./job.ts";
import { Waited } from "./waited.tsx";

/** What may be done now; nothing when nothing may. */
export function CorrectLinks({
  about,
  correcting,
  href,
  giveBackHref,
  said = [],
  viewer = null,
  yourPart = null,
}: {
  readonly about: Corrected;
  readonly correcting: Correcting;
  /** The page that corrects, and the one that gives the money back; null when none of it may go back. */
  readonly href: string;
  readonly giveBackHref: string | null;
  /** What's left to settle, and when it may be. */
  readonly said?: readonly string[];
  /** The operator's own name, on a case: whether the proposal is theirs. */
  readonly viewer?: string | null;
  /** The operator's own part in this money, which another person then settles (FQ150). A case says it for all of its
   * steps at once. */
  readonly yourPart?: YourPart | null;
}) {
  const waiting = proposedIn(correcting);
  const wait = waitsFor(about, correcting);
  if (yourPart !== null && (waiting !== null || giveBackHref !== null || correcting.options.length > 0)) {
    return <AnotherPerson to="difference" part={yourPart} />;
  }
  const button = (to: string, words: string) => (
    <Link className="secondary-button" href={to} prefetch={false}>
      {words}
    </Link>
  );
  if (waiting !== null) {
    const own = ownProposal(about, correcting, waiting, viewer);
    return (
      <section className="stack" aria-labelledby="correct-title">
        <h2 id="correct-title">{t("corrections.decide.pageTitle")}</h2>
        {waiting.canApprove ? (
          <p>{t("corrections.record.waits")}</p>
        ) : wait !== null ? (
          <Waited wait={wait} />
        ) : (
          <p>{t(own ? "corrections.decide.own" : "corrections.decide.notNow")}</p>
        )}
        {button(href, t(`corrections.record.${waiting.canApprove ? "decide" : own ? "own" : "read"}`))}
      </section>
    );
  }
  if (giveBackHref === null && correcting.options.length === 0 && wait === null && said.length === 0) return null;
  return (
    <section className="stack" aria-labelledby="correct-title">
      <h2 id="correct-title">{t(about === "case" ? "corrections.case.recordTitle" : "corrections.record.title")}</h2>
      {said.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {giveBackHref === null ? null : button(giveBackHref, t("corrections.back.pageTitle"))}
      {correcting.options.length === 0
        ? null
        : button(href, t(about === "case" ? "corrections.case.pageTitle" : "corrections.pageTitle"))}
      {wait === null ? null : <Waited wait={wait} />}
    </section>
  );
}

/** Each correction proposed, the last first: what it says happened, what it changes, and who said so (FQ127). */
export function Corrections({
  corrections,
  when,
}: {
  readonly corrections: readonly Correction[];
  readonly when: (at: string) => string;
}) {
  if (corrections.length === 0) return null;
  const who = (name: string, at: string) =>
    t("differences.correction.who", { name: name === "" ? t("refunds.list.team") : name, when: when(at) });
  return (
    <section className="stack" aria-labelledby="corrections-title">
      <h2 id="corrections-title">{t("differences.correction.title")}</h2>
      {corrections.map(({ reference, kind, state, effect, reason, by, proposedAt, decidedBy, decidedAt, note }) => (
        <div key={reference} className="stack">
          <div className="head-line">
            <h3>{t(`differences.correction.kind.${kind}`)}</h3>
            <p className="badge">{t(`differences.correction.state.${state}`)}</p>
          </div>
          <Facts
            facts={[
              // What it would free is said while it may still do so: approved, that money goes its own way.
              {
                label: t(
                  state === "proposed" || state === "approved"
                    ? "corrections.effect.title"
                    : "corrections.effect.proposed",
                ),
                value: (
                  <Lines lines={[...effectLines(kind, effect), ...(state === "proposed" ? freedLines(effect) : [])]} />
                ),
                long: true,
              },
              { label: t("differences.correction.by"), value: who(by, proposedAt) },
              {
                label: t("differences.correction.reason"),
                value: <span className="kept-text">{reason}</span>,
                long: true,
              },
              (state === "approved" || state === "refused" || state === "withdrawn") && decidedAt !== null
                ? { label: t(`differences.correction.decidedBy.${state}`), value: who(decidedBy ?? "", decidedAt) }
                : null,
              note === null
                ? null
                : {
                    label: t("differences.correction.note"),
                    value: <span className="kept-text">{note}</span>,
                    long: true,
                  },
            ]}
          />
        </div>
      ))}
    </section>
  );
}
