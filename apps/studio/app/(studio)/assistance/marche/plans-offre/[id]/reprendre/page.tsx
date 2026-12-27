// S06: opening a plan to new buyers again (../act.tsx).
import type { Metadata } from "next";

import { t } from "../../../../../../../src/page-strings.ts";
import { ActPage, type ActPageProps } from "../act.tsx";

export const metadata: Metadata = { title: t("plans.acts.resume.title") };

const ResumePage = (props: ActPageProps) => <ActPage act="resume" {...props} />;

export default ResumePage;
