// S14 / Réservé aux administrateurs (handoff 2's F47): what a page or an action shows when the API
// refuses it for want of a role (FORBIDDEN; spec §32; docs/plans/stage-1-web.md, "Shared pieces"),
// under the title "Accès refusé". The session stays signed in: only the overview, which opens to
// every Studio role, signs a refused session out. It says which role is asked, the viewer's own
// roles when known, and who can grant one, then the way back (ux §03).
import Link from "next/link";
import type { ReactNode } from "react";

import { OPERATION_ROLES, roleNames, type StudioOperation, type StudioRole } from "../../src/roles.ts";
import { t } from "../../src/strings.ts";
import { Icon } from "../icons.tsx";

export function Refused({
  operation,
  scope,
  roles,
  children,
}: {
  readonly operation: StudioOperation;
  readonly scope: "page" | "action";
  readonly roles: readonly StudioRole[] | null;
  /** The way back; the overview when none is given. */
  readonly children?: ReactNode;
}) {
  const asked: readonly StudioRole[] = OPERATION_ROLES[operation];
  const adminOnly = asked.length === 1 && asked[0] === "admin";
  const what = adminOnly
    ? t(scope === "page" ? "refused.adminPage" : "refused.adminAction")
    : t(scope === "page" ? "refused.page" : "refused.action", { roles: roleNames(asked, "either") });
  const many = roles !== null && roles.length > 1;
  const page = scope === "page";
  return (
    <>
      <section className="card neutral" aria-labelledby="refused-what">
        <div className="with-circle">
          <span className="circle">
            <Icon name="lock" />
          </span>
          <h2 id="refused-what" className="card-lead">
            {what}
          </h2>
        </div>
        {roles === null ? null : (
          <>
            <p>
              {t(
                page
                  ? many
                    ? "refused.yoursPageMany"
                    : "refused.yoursPageOne"
                  : many
                    ? "refused.yoursActionMany"
                    : "refused.yoursActionOne",
                { roles: roleNames(roles) },
              )}
            </p>
            <p className="secondary">
              {t(many ? "refused.activeMany" : "refused.activeOne", { roles: roleNames(roles) })}
            </p>
          </>
        )}
      </section>
      <section className="card" aria-labelledby="refused-how">
        <h2 id="refused-how">{t("refused.howTitle")}</h2>
        <p>{t("refused.how")}</p>
        <div className="decision">
          {children ?? (
            <Link className="secondary-button" href="/" prefetch={false}>
              {t("refused.back")}
            </Link>
          )}
        </div>
      </section>
    </>
  );
}
