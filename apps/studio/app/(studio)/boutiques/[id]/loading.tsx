import { t } from "../../../../src/page-strings.ts";
import { PageLoading } from "../../page-loading.tsx";

const Loading = () => <PageLoading words={t("shops.page.loading")} shape="record" />;

export default Loading;
