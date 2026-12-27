// The decision recorded on a report (S04 / Avis signalé, Message signalé; studio §8.4: "If already
// decided, show the existing decision, actor and time"), in the place of its form: what was decided,
// by whom and when, and the reason.
import { t } from "../../../../src/page-strings.ts";

export function Decided({
  outcome,
  reason,
  line,
}: {
  readonly outcome: string;
  readonly reason: string;
  /** Who decided, and when. */
  readonly line: string;
}) {
  return (
    <div className="stack">
      <p className="strong">{outcome}</p>
      <p className="secondary">{line}</p>
      <div>
        <h3>{t("reviews.decision.reasonLabel")}</h3>
        <p className="kept-text">{reason}</p>
      </div>
    </div>
  );
}
