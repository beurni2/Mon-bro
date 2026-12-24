import { t } from "../../../../src/strings.ts";
import { PageLoading } from "../../page-loading.tsx";

const Loading = () => <PageLoading words={t("catalog.merge.loading")} shape="form" />;

export default Loading;
