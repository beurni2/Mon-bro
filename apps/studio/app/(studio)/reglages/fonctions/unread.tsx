// What a Fonctions page shows when its read failed: a role it isn't for (403) gets the refused state and
// keeps its session; anything else says so, with the way to try again.
import Link from "next/link";

import type { ApiResult } from "../../../../src/api.ts";
import type { StudioOperation, StudioRole } from "../../../../src/roles.ts";
import { t } from "../../../../src/page-strings.ts";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";

export function Unread({
  result,
  operation,
  roles,
  title,
  unavailable,
  again,
}: {
  readonly result: Exclude<ApiResult<unknown>, { ok: true }>;
  readonly operation: StudioOperation;
  readonly roles: readonly StudioRole[] | null;
  /** The page's own title. */
  readonly title: string;
  readonly unavailable: string;
  /** The page's address, to read it again. */
  readonly again: string;
}) {
  if (result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused operation={operation} scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  return (
    <>
      <PageHead title={title} />
      <StatusPanel tone="critical" title={unavailable} role="alert">
        {result.kind === "error" ? (
          <>
            <p>{t("common.refusedRequest")}</p>
            <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
          </>
        ) : (
          <p>{t("common.unavailable")}</p>
        )}
        <p className="secondary">{t("common.help")}</p>
        <Link className="link-button" href={again} prefetch={false}>
          {t("common.retry")}
        </Link>
      </StatusPanel>
    </>
  );
}
