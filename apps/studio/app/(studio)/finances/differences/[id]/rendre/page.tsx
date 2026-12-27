// S12 / « Rendre cet argent » (spec §17; T35, T39): what no order holds of a debit goes back to whoever paid it
// (../../../correct/difference-page.tsx).
import type { Metadata } from "next";

import { t } from "../../../../../../src/page-strings.ts";
import { CorrectDifference } from "../../../correct/difference-page.tsx";

export const metadata: Metadata = { title: t("corrections.back.pageTitle") };

export default function ReturnDifferencePage(props: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  return <CorrectDifference giveBack {...props} />;
}
