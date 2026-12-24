import { t } from "../../../src/strings.ts";
import { PageLoading } from "../page-loading.tsx";

const Loading = () => <PageLoading words={t("catalog.submissions.loading")} shape="list" />;

export default Loading;
