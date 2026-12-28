import { t } from "../../../../../../../src/page-strings.ts";
import { PageLoading } from "../../../../../page-loading.tsx";

const Loading = () => <PageLoading words={t("common.formLoading")} shape="form" />;

export default Loading;
