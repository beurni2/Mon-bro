import { t } from "../../../../../../../src/page-strings.ts";
import { PageLoading } from "../../../../../page-loading.tsx";

const Loading = () => <PageLoading words={t("plans.page.loading")} shape="record" />;

export default Loading;
