// S11 / Approbation: the last look before one payout leaves (../../sending.tsx).
import type { Metadata } from "next";

import { idOf } from "../../../../../../src/reading.ts";
import { t } from "../../../../../../src/page-strings.ts";
import { PageHead } from "../../../../head.tsx";
import { Sending } from "../../sending.tsx";

export const metadata: Metadata = { title: t("payouts.send.titleOne") };

export default async function SendOnePage({ params }: { readonly params: Promise<{ readonly id: string }> }) {
  const payoutId = idOf((await params).id);
  return payoutId === null ? (
    <PageHead title={t("payouts.page.notFoundTitle")}>
      <p>{t("payouts.page.notFound")}</p>
    </PageHead>
  ) : (
    <Sending key={payoutId} payoutId={payoutId} />
  );
}
