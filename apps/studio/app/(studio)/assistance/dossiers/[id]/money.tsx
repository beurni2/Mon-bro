// S07 on a case's page (spec §17; FQ128; T9, T14, T34, T38, T43): « L'argent de ce dossier », what the shop was
// asked and answered, its appeal, and the proofs the team attached. Every sum is the API's. The shop's side
// stands under its own title, since the buyer never reads it, nor the shop the buyer's.
import { formatAmount } from "@monbro/domain/format";
import Link from "next/link";

import {
  saleSaid,
  type CaseRefund,
  type Debt,
  type MoneySide,
  type Proof,
  type Question,
  type ShopSide,
} from "../../../../../src/case-money.ts";
import type { CaseEvent } from "../../../../../src/cases.ts";
import { paymentHref, paymentWords, refundWords } from "../../../../../src/payments.ts";
import { t } from "../../../../../src/page-strings.ts";
import { Icon } from "../../../../icons.tsx";
import { Facts, Lines, type Fact } from "../../../facts.tsx";
import { shareFact } from "../../../finances/share.tsx";
import { FileLink, LinksUntil, PhotoLinks } from "./files.tsx";

type When = (at: string) => string;

/** Where what's still to give back stands: each state once. */
const waits = (open: readonly CaseRefund[]): readonly string[] => [
  ...new Set(open.map((refund) => (refund.awaitingRecovery ? t("cases.money.awaiting") : refundWords(refund)))),
];

export function MoneySection({
  money,
  holds,
  frees,
  payments,
  caseLink,
  when,
}: {
  readonly money: MoneySide;
  /** Whether a case that holds the shop's share is this one, not another beside it (FQ130). */
  readonly holds: boolean;
  /** Whether that share goes its way beside this case, about a sale reported again (FQ145). */
  readonly frees: boolean;
  /** Whether the operator reads the payment's own page (S09). */
  readonly payments: boolean;
  /** A case's address, with the list's filters. */
  readonly caseLink: (id: string) => string;
  readonly when: When;
}) {
  const { debt } = money;
  const sale = saleSaid(money.sale, money.decisionWaits);
  return (
    <section className="card stack" aria-labelledby="money-title">
      <h2 id="money-title">{t("cases.money.title")}</h2>
      <Facts
        facts={[
          {
            label: t("cases.money.payment"),
            value: (
              <>
                <span className="reference">{money.paymentReference}</span> · {paymentWords(money.paymentState)}
                {payments ? (
                  <span className="fact-actions">
                    <Link className="link-button" href={paymentHref(money.paymentId)} prefetch={false}>
                      {t("cases.money.openPayment")}
                    </Link>
                  </span>
                ) : null}
              </>
            ),
          },
          money.receivedXof === null
            ? null
            : { label: t("payments.page.received"), value: formatAmount(money.receivedXof), figure: true },
          money.takenBackXof === null
            ? null
            : { label: t("payments.page.takenBack"), value: formatAmount(money.takenBackXof), figure: true },
          money.backXof === 0
            ? null
            : { label: t("payments.page.refund.confirmed"), value: formatAmount(money.backXof), figure: true },
          money.owedXof === 0
            ? null
            : {
                label: t("payments.page.owedBack"),
                value: (
                  <>
                    <span className="block">{formatAmount(money.owedXof)}</span>
                    <Lines lines={waits(money.open)} />
                  </>
                ),
              },
          counterFact(money),
          sale === null
            ? null
            : shareFact(sale, when, money.takenBackXof !== null, !holds, frees ? [t("cases.money.holdsNothing")] : []),
          ...(debt === null ? [] : debtFacts(debt, caseLink, when)),
        ]}
      />
    </section>
  );
}

/** What was paid at the counter, which stays between the buyer and the shop: no decision gives it back (FQ128). */
export const counterFact = ({ atCounterXof }: Pick<MoneySide, "atCounterXof">): Fact | null =>
  atCounterXof === null || atCounterXof === 0
    ? null
    : {
        label: t("cases.money.counter"),
        value: (
          <>
            <span className="block">{formatAmount(atCounterXof)}</span>
            <span className="block">{t("cases.money.counterNote")}</span>
          </>
        ),
      };

/** What the shop owes, what's left of it once some came back, or when the whole of it did. */
function debtWords(debt: Debt, when: When): { readonly label: string; readonly xof: number; readonly note: string } {
  const { owedXof, leftXof, returnedAt } = debt;
  if (returnedAt !== null) {
    return {
      label: t("cases.money.shopReturned"),
      xof: owedXof,
      note: t("cases.money.returned", { when: when(returnedAt) }),
    };
  }
  return leftXof < owedXof
    ? {
        label: t("cases.money.shopStillOwes"),
        xof: leftXof,
        note: t("cases.money.partReturned", { amount: formatAmount(owedXof) }),
      }
    : { label: t("cases.money.shopOwes"), xof: owedXof, note: t("cases.money.notReturned") };
}

function debtFacts(debt: Debt, caseLink: (id: string) => string, when: When): readonly Fact[] {
  const { label, xof, note } = debtWords(debt, when);
  return [
    {
      label,
      value: (
        <>
          <span className="block">{formatAmount(xof)}</span>
          <span className="block">{note}</span>
          {debt.caseId === null ? null : (
            <span className="fact-actions">
              <Link className="link-button" href={caseLink(debt.caseId)} prefetch={false}>
                {t("cases.money.openRecovery")}
              </Link>
            </span>
          )}
        </>
      ),
    },
    {
      label: t(debt.returnedAt === null ? "cases.money.giveReference" : "cases.money.returnedReference"),
      value: <span className="reference">{debt.reference}</span>,
    },
  ];
}

/** Whether the shop's side says more than its name: a question, or photos. */
export const shopSays = (shop: ShopSide): boolean => shop.question !== null || shop.photos.length > 0;

/** Where the shop's answer stands: awaited, late, given, or never given before the decision. */
function answerStands(question: Question, when: When): string {
  if (question.answeredAt !== null) return t("cases.shop.answered", { when: when(question.answeredAt) });
  if (!question.waits) return t("cases.shop.unanswered");
  return t(question.late ? "cases.shop.late" : "cases.shop.waits", { when: when(question.answerBy) });
}

/** What the shop was asked and answered. */
export function ShopSection({
  shop,
  answer,
  when,
}: {
  readonly shop: ShopSide;
  readonly answer: CaseEvent | null;
  readonly when: When;
}) {
  const { question, photos } = shop;
  return (
    <section className="card stack" aria-labelledby="shop-title">
      <h2 id="shop-title">{t("cases.shop.title")}</h2>
      <Facts
        facts={[
          question === null
            ? null
            : {
                label: t("cases.shop.question"),
                value: (
                  <>
                    <span className="kept-text block">{question.text}</span>
                    <span className={question.waits ? "strong block" : "secondary block"}>
                      {answerStands(question, when)}
                    </span>
                  </>
                ),
                long: true,
              },
          answer === null
            ? null
            : {
                label: t("cases.shop.answer"),
                value:
                  answer.text === null ? t("cases.shop.photosOnly") : <span className="kept-text">{answer.text}</span>,
                long: true,
              },
        ]}
      />
      {photos.length === 0 ? null : <PhotoLinks photos={photos} whose="cases.shop.photoLabel" when={when} />}
    </section>
  );
}

/** What the team attached. Support reads that it's there; finance and administration alone open it (T14). */
export function ProofsSection({
  proofs,
  attachHref,
  when,
}: {
  readonly proofs: readonly Proof[];
  /** The page that attaches another; null for who can't. */
  readonly attachHref: string | null;
  readonly when: When;
}) {
  const name = (proof: Proof, index: number) => (
    <>
      {proof.pdf ? null : <Icon name="photo" />}
      {t(proof.pdf ? "cases.proofs.pdf" : "cases.proofs.photo", { number: index + 1 })}
    </>
  );
  return (
    <section className="card stack" aria-labelledby="proofs-title">
      <h2 id="proofs-title">{t("cases.proofs.title")}</h2>
      <p className="secondary">
        {t(
          proofs.length === 0
            ? "cases.proofs.none"
            : proofs.some(({ file }) => file === null)
              ? "cases.proofs.closed"
              : "cases.proofs.private",
        )}
      </p>
      {proofs.length === 0 ? null : (
        <ul className="evidence">
          {proofs.map((proof, index) => (
            // The order never changes, and the page needs no id of a file.
            <li key={index}>
              {proof.file === null ? (
                <span className="strong">{name(proof, index)}</span>
              ) : (
                <FileLink
                  file={proof.file}
                  label={t(proof.pdf ? "cases.proofs.pdfLabel" : "cases.proofs.photoLabel", { number: index + 1 })}
                >
                  {name(proof, index)}
                </FileLink>
              )}
              <span className="secondary">
                {t("cases.case.eventLine", {
                  who: proof.by === "" ? t("cases.case.byTeam") : t("cases.case.by", { name: proof.by }),
                  when: when(proof.addedAt),
                })}
              </span>
            </li>
          ))}
        </ul>
      )}
      <LinksUntil files={proofs.flatMap(({ file }) => (file === null ? [] : [file]))} when={when} />
      {attachHref === null ? null : (
        <Link className="secondary-button" href={attachHref} prefetch={false}>
          {t("cases.proofs.pageTitle")}
        </Link>
      )}
    </section>
  );
}
