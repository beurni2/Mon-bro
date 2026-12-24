import { t } from "../../../../../src/strings.ts";
import { PageLoading } from "../../../page-loading.tsx";

const Loading = () => <PageLoading words={t("switches.history.loading")} shape="list" />;

export default Loading;
