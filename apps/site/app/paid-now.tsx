import type { ReactNode } from "react";

import type { Plan } from "../src/plan.ts";
import { t } from "../src/strings.ts";
import { Money } from "./said.tsx";

/** One line of a plan's amounts (T38). */
export const Line = ({ words, children }: { readonly words: string; readonly children: ReactNode }) => (
  <div className="row">
    <dt>{words}</dt>
    <dd>{children}</dd>
  </div>
);

/** What is paid online now (T28): the deposit or the whole price; with fees, those apart, and the sum. */
export function PaidNow({ payment }: { readonly payment: Omit<Plan["payment"], "leftAtMostXof"> }) {
  return (
    <>
      <Line words={t(payment.kind === "deposit" ? "plan.deposit" : "plan.full_payment")}>
        <Money xof={payment.nowXof} />
      </Line>
      {payment.feesXof === 0 ? null : (
        <>
          <Line words={t("plan.fees")}>
            <Money xof={payment.feesXof} />
          </Line>
          <Line words={t("plan.total")}>
            <Money xof={payment.totalXof} />
          </Line>
        </>
      )}
    </>
  );
}
