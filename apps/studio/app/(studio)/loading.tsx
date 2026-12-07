import { t } from "../../src/strings.ts";

export default function Loading() {
  return (
    <p className="secondary" role="status">
      {t("overview.loading")}
    </p>
  );
}
