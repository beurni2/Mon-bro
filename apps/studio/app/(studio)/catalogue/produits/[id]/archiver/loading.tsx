import { t } from "../../../../../../src/page-strings.ts";
import { PageLoading } from "../../../../page-loading.tsx";

const Loading = () => <PageLoading words={t("catalog.entries.archive.loading")} shape="record" />;

export default Loading;
