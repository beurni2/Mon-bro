// S11 / Approbation: the last look before every payout to send leaves (../sending.tsx).
import type { Metadata } from "next";

import { t } from "../../../../../src/page-strings.ts";
import { Sending } from "../sending.tsx";

export const metadata: Metadata = { title: t("payouts.send.title") };

const SendAllPage = () => <Sending payoutId={null} />;

export default SendAllPage;
