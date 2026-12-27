// S06: cancelling a plan (../act.tsx).
import type { Metadata } from "next";

import { t } from "../../../../../../../src/page-strings.ts";
import { ActPage, type ActPageProps } from "../act.tsx";

export const metadata: Metadata = { title: t("plans.acts.cancel.title") };

const CancelPage = (props: ActPageProps) => <ActPage act="cancel" {...props} />;

export default CancelPage;
