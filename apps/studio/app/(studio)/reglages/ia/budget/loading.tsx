import { t } from "../../../../../src/strings.ts";
import { PageLoading } from "../../../page-loading.tsx";

const Loading = () => <PageLoading words={t("ai.budget.loading")} shape="list" />;

export default Loading;
