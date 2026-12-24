// S14 / Réservé aux administrateurs (handoff 2's F47): what a page or an action shows when the API
// refuses it for want of a role (FORBIDDEN; spec §32; docs/plans/stage-1-web.md, "Shared pieces"),
// under the title "Accès refusé". The session stays signed in: only the overview, which opens to
// every Studio role, signs a refused session out. It says which role is asked, the viewer's own
// roles when known, and who can grant one, then the way back (ux §03), with the refusal's reference
// when the API gave one.
// When the viewer already holds a role that may do it, the refusal isn't about roles (the session,
// or the API's own rule): it says only that the service refused, and to pass on the reference.
import Link from "next/link";
import type { ReactNode } from "react";

import { allows, operationRoles, roleNames, type StudioOperation, type StudioRole } from "../../src/roles.ts";
import { t } from "../../src/strings.ts";
import { Icon } from "../icons.tsx";

export function Refused({
  operation,
  scope,
  roles,
  reference,
  titleId,
  earlier = false,
  children,
}: {
  /** What was refused; for a page that lists others, each thing they read: any one opens it. */
  readonly operation: StudioOperation | readonly StudioOperation[];
  readonly scope: "page" | "action";
  readonly roles: readonly StudioRole[] | null;
  /** The refusal's request id; none when Studio refuses before asking the API, for a viewer whose
   * roles it knows (the merge's first step). */
  readonly reference?: string;
  /** An earlier send had no answer, so it may have been recorded: said here, since the role is refused
   * before anything the API holds of it (src/command.ts settlesDoubt). */
  readonly earlier?: boolean;
  /** The way back; the overview when none is given. */
  readonly children?: ReactNode;
  /** The title's id, for a refusal that takes focus once an action ends (its title then takes it). */
  readonly titleId?: string;
}) {
  const operations = typeof operation === "string" ? [operation] : operation;
  const asked = operationRoles(operations);
  const adminOnly = asked.length === 1 && asked[0] === "admin";
  const page = scope === "page";
  const held = operations.some((one) => allows(roles, one));
  const what = held
    ? t(page ? "refused.otherPage" : "refused.otherAction")
    : adminOnly
      ? t(page ? "refused.adminPage" : "refused.adminAction")
      : t(page ? "refused.page" : "refused.action", { roles: roleNames(asked, "either") });
  const many = roles !== null && roles.length > 1;
  return (
    <>
      <section className="card neutral" aria-labelledby={titleId ?? "refused-what"}>
        <div className="with-circle">
          <span className="circle">
            <Icon name="lock" />
          </span>
          <h2 id={titleId ?? "refused-what"} className="card-lead" tabIndex={titleId === undefined ? undefined : -1}>
            {what}
          </h2>
        </div>
        {roles === null || held ? null : (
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
        )}
        {roles === null ? null : (
          <p className="secondary">
            {t(many ? "refused.activeMany" : "refused.activeOne", { roles: roleNames(roles) })}
          </p>
        )}
        {earlier ? <p className="strong">{t("common.earlier")}</p> : null}
        {reference === undefined ? null : <p className="secondary">{t("common.reference", { reference })}</p>}
      </section>
      <section className="card" aria-labelledby="refused-how">
        <h2 id="refused-how">{t(held ? "refused.otherHowTitle" : "refused.howTitle")}</h2>
        <p>{t(held ? "refused.otherHow" : "refused.how")}</p>
        <div className="decision">
          {children ?? (
            <Link className="secondary-button" href="/a-traiter" prefetch={false}>
              {t("refused.back")}
            </Link>
          )}
        </div>
      </section>
    </>
  );
}
