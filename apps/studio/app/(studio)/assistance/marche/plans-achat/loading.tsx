import { t } from "../../../../../src/page-strings.ts";
import { PageLoading } from "../../../page-loading.tsx";

const Loading = () => <PageLoading words={t("buyingPlans.list.loading")} shape="list" />;

export default Loading;
