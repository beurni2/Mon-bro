import { t } from "../../../../../src/strings.ts";
import { PageLoading } from "../../../page-loading.tsx";

const Loading = () => <PageLoading words={t("catalog.schemas.loadingOne")} shape="record" />;

export default Loading;
