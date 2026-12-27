import { t } from "../../../../../../src/page-strings.ts";
import { PageLoading } from "../../../../page-loading.tsx";

const Loading = () => <PageLoading words={t("support.account.loading")} shape="record" />;

export default Loading;
