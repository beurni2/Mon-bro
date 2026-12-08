// "Accès à la décision", the operator's access beside a consequential action, as handoff 1's F48 and
// F53 draw it (docs/plans/stage-1-web.md, the consequential-action panel): the viewer's roles that
// may make the decision, and what every decision keeps. Shown only when the viewer holds one.
import { OPERATION_ROLES, roleNames, type StudioOperation, type StudioRole } from "../../src/roles.ts";
import { t } from "../../src/strings.ts";

export function AccessCard({
  operation,
  roles,
}: {
  readonly operation: StudioOperation;
  /** The viewer's roles; null when the overview couldn't say. */
  readonly roles: readonly StudioRole[] | null;
}) {
  const permitted: readonly StudioRole[] = OPERATION_ROLES[operation];
  const granted = (roles ?? []).filter((role) => permitted.includes(role));
  if (granted.length === 0) return null;
  return (
    <section className="card" aria-labelledby="access">
      <h2 id="access">{t("access.title")}</h2>
      <p>{t("access.granted", { roles: roleNames(granted) })}</p>
      <p className="secondary">{t("access.kept")}</p>
    </section>
  );
}
