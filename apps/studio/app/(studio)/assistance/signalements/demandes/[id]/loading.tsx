import { t } from "../../../../../../src/strings.ts";
import { PageLoading } from "../../../../page-loading.tsx";

const Loading = () => <PageLoading words={t("moderation.request.loading")} shape="record" />;

export default Loading;
