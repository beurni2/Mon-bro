import { t } from "../../../../src/page-strings.ts";
import { PageLoading } from "../../page-loading.tsx";

const Loading = () => <PageLoading words={t("catalog.proposal.loading")} shape="record" />;

export default Loading;
