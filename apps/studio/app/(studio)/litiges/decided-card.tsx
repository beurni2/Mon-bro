// A decision recorded on a reported review or message, as handoff 4's part 8 draws it (F22, F24,
// F31): its outcome, the reason, and who decided with when, on a card with a forest edge.
export function DecidedCard({
  title,
  outcome,
  reason,
  line,
}: {
  readonly title: string;
  readonly outcome: string;
  readonly reason: string;
  /** Who decided, and when. */
  readonly line: string;
}) {
  return (
    <section className="card confirmed stack" aria-labelledby="decided-title">
      <h2 id="decided-title">{title}</h2>
      <p className="badge">{outcome}</p>
      <p className="kept-text">{reason}</p>
      <p className="strong">{line}</p>
    </section>
  );
}
