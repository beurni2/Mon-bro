import { t } from "../../../../../src/page-strings.ts";
import { PageLoading } from "../../../page-loading.tsx";

const Loading = () => <PageLoading words={t("priceChecks.list.loading")} shape="list" />;

export default Loading;
