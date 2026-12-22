"use client";
// Who the viewer is and what their roles say on a page, as handoff 4's parts 2, 7 and 8 draw it on
// every Studio page: "Accès Administration" beside the environment's badge in the head (./head.tsx);
// "Ben · Administration" at the rail's foot, and at the page's foot where the rail is a menu (./layout.tsx);
// and, over the button that records a consequential action, who confirms it and when it takes effect
// ("Ben · Administration · à la confirmation"). The name and the roles come from the layout as a promise
// (./viewer-context.tsx), so neither the page nor its skeleton waits for them; roles the overview
// couldn't give say nothing. An operator whose account has no name yet is their roles alone there, and
// the foot, which would only repeat the head, says nothing.
import { Suspense, use } from "react";

import { OPERATION_ROLES, operatorWords, roleNames, type StudioOperation, type StudioRole } from "../../src/roles.ts";
import { t } from "../../src/strings.ts";
import { ViewerContext } from "./viewer-context.tsx";

function Badge() {
  const { roles } = use(use(ViewerContext));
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

function Named({ className }: { readonly className: string }) {
  const { name, roles } = use(use(ViewerContext));
  return name === null || roles === null || roles.length === 0 ? null : (
    <p className={className}>{operatorWords(name, roles)}</p>
  );
}

/** Who is signed in, at the rail's foot or the page's. */
export function ViewerName({ className }: { readonly className: string }) {
  return (
    <Suspense fallback={null}>
      <Named className={className} />
    </Suspense>
  );
}

/** When the action takes effect, in its own frame's words. */
type Effect = "access.confirms" | "access.takesEffect" | "access.decides";

function Confirmed({ operation, effect }: { readonly operation: StudioOperation; readonly effect: Effect }) {
  const { name, roles } = use(use(ViewerContext));
  const permitted: readonly StudioRole[] = OPERATION_ROLES[operation];
  const granted = (roles ?? []).filter((role) => permitted.includes(role));
  return granted.length === 0 ? null : (
    <p className="secondary">{t(effect, { operator: operatorWords(name, granted) })}</p>
  );
}

/** Under a decision's fields, above its button: the viewer, with their roles that may make it. */
export function OperatorLine({
  operation,
  effect = "access.confirms",
}: {
  readonly operation: StudioOperation;
  readonly effect?: Effect;
}) {
  return (
    <Suspense fallback={null}>
      <Confirmed operation={operation} effect={effect} />
    </Suspense>
  );
}
