"use client";
// What the viewer's roles say on a page, as handoff 4's part 8 draws it on every Studio page (and
// parts 2 and 7 on theirs): "Accès Administration" beside the environment's badge in the head
// (./head.tsx), and, beside the button that records a consequential action, who confirms it and
// when it takes effect ("Administration · à la confirmation"). The roles come from the layout as a
// promise (./nav-roles.tsx), so neither the page nor its skeleton waits for them; roles the overview
// couldn't give say nothing. The frames write the operator's name first ("Ben · Administration · à la
// confirmation"): it comes with the overview's field the api lane adds next.
import { Suspense, use } from "react";

import { OPERATION_ROLES, roleNames, type StudioOperation, type StudioRole } from "../../src/roles.ts";
import { t } from "../../src/strings.ts";
import { NavRoles } from "./nav-roles.tsx";

function Badge() {
  const roles = use(use(NavRoles));
  return roles === null || roles.length === 0 ? null : (
    <p className="badge">{t("access.badge", { roles: roleNames(roles) })}</p>
  );
}

/** The viewer's access, in the page's head. */
export function AccessBadge() {
  return (
    <Suspense fallback={null}>
      <Badge />
    </Suspense>
  );
}

function Confirmed({ operation }: { readonly operation: StudioOperation }) {
  const roles = use(use(NavRoles));
  const permitted: readonly StudioRole[] = OPERATION_ROLES[operation];
  const granted = (roles ?? []).filter((role) => permitted.includes(role));
  return granted.length === 0 ? null : (
    <p className="secondary">{t("access.confirms", { roles: roleNames(granted) })}</p>
  );
}

/** Under a decision's fields, above its button: the viewer's roles that may make it. */
export function OperatorLine({ operation }: { readonly operation: StudioOperation }) {
  return (
    <Suspense fallback={null}>
      <Confirmed operation={operation} />
    </Suspense>
  );
}
