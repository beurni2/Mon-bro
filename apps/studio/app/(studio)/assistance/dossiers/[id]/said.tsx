// What each side wrote in a case (spec §14, §17; FQ72, FQ128, FQ140): the statement with its photos, why the shop can't
// supply, and an appeal with its answer. The case's page and the decision's (./decider) show them.
import { aboutMoney, type CaseAppeal, type NotSupplied, type SupportCase } from "../../../../../src/cases.ts";
import { t } from "../../../../../src/page-strings.ts";
import { PhotoLinks } from "./files.tsx";

type When = (at: string) => string;

export function Statement({
  c,
  statement,
  when,
}: {
  readonly c: SupportCase;
  readonly statement: string;
  readonly when: When;
}) {
  return (
    <section className="card stack" aria-labelledby="statement-title">
      <h2 id="statement-title">
        {t(
          c.openedBy === "shop"
            ? "cases.case.statementShop"
            : aboutMoney(c)
              ? "cases.case.statementBuyer"
              : "cases.case.statementTitle",
        )}
      </h2>
      <p className="kept-text">{statement}</p>
      {c.evidence.length > 0 ? (
        <PhotoLinks photos={c.evidence} when={when} />
      ) : c.openedBy === "shop" ? null : (
        <p className="secondary">{t("cases.case.evidenceNone")}</p>
      )}
    </section>
  );
}

/** Why the shop can't supply the purchase, in its own words (FQ140). */
export function WhyNotSupplied({ said, when }: { readonly said: NotSupplied; readonly when: When }) {
  return (
    <section className="card stack" aria-labelledby="not-supplied-title">
      <h2 id="not-supplied-title">{t("cases.shop.notSupplied")}</h2>
      <p className="kept-text">{said.reason}</p>
      <p className="secondary">
        {said.by === null
          ? t("cases.shop.said", { when: when(said.at) })
          : t("cases.shop.saidBy", { name: said.by, when: when(said.at) })}
      </p>
    </section>
  );
}

/** The buyer's appeal, or the shop's, and its answer once given. One that changed the decision has the
 * decision's own words, said there. */
export function Appeal({
  title,
  id,
  appeal,
  changed,
  answered,
  when,
}: {
  readonly title: string;
  readonly id: string;
  readonly appeal: CaseAppeal;
  /** Whether it changed the decision, whose words then answer it. */
  readonly changed: boolean;
  /** Whether its answer is given, and waits with the new decision, said above. */
  readonly answered: boolean;
  readonly when: When;
}) {
  return (
    <section className="card stack" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <p className="kept-text">{appeal.statement}</p>
      <p className="secondary">{t("cases.case.appealSent", { time: when(appeal.sentAt) })}</p>
      {appeal.answer === null ? (
        answered ? null : (
          <p className="strong">{t("cases.case.appealWaiting")}</p>
        )
      ) : (
        <>
          <h3>{t("cases.case.appealAnswer")}</h3>
          <p className="kept-text">{changed ? t("cases.case.appealUpheld") : appeal.answer}</p>
          {appeal.answeredAt === null ? null : (
            <p className="secondary">{t("cases.case.appealAnswered", { time: when(appeal.answeredAt) })}</p>
          )}
        </>
      )}
    </section>
  );
}
