// S06: stopping a plan's new places (../act.tsx).
import type { Metadata } from "next";

import { t } from "../../../../../../../src/page-strings.ts";
import { ActPage, type ActPageProps } from "../act.tsx";

export const metadata: Metadata = { title: t("plans.acts.stop.title") };

const StopPage = (props: ActPageProps) => <ActPage act="stop" {...props} />;

export default StopPage;
