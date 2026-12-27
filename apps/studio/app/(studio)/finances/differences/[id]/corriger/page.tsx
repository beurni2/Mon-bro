// S12 / Ajustement (spec §16; ux §20; FQ127): a correction of Mon Bro's accounts for a difference with the partner,
// proposed by one person and approved by another (../../../correct/difference-page.tsx).
import type { Metadata } from "next";

import { t } from "../../../../../../src/page-strings.ts";
import { CorrectDifference } from "../../../correct/difference-page.tsx";

export const metadata: Metadata = { title: t("corrections.pageTitle") };

export default function CorrectDifferencePage(props: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  return <CorrectDifference giveBack={false} {...props} />;
}
