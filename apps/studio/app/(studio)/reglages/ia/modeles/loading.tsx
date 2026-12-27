import { t } from "../../../../../src/page-strings.ts";
import { PageLoading } from "../../../page-loading.tsx";

const Loading = () => <PageLoading words={t("ai.models.loading")} shape="list" />;

export default Loading;
