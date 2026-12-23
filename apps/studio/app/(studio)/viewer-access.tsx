"use client";
// Who the viewer is: "Ben · Administration" and the environment, once, in the frame's header and its
// drawer (./layout.tsx; studio §3.1: "Present active role and environment in the header"); and, over
// the button that records a consequential action, who confirms it and when it takes effect ("Ben ·
// Administration · à la confirmation"). The name and the roles come from the layout as a promise
// (./viewer-context.tsx), so neither the page nor its skeleton waits for them; what the overview
// couldn't give says nothing. An operator whose account has no name yet is their roles alone.
import { Suspense, use } from "react";

import { OPERATION_ROLES, operatorWords, type StudioOperation, type StudioRole } from "../../src/roles.ts";
import { t } from "../../src/strings.ts";
import { ViewerContext } from "./viewer-context.tsx";

function Named() {
  const { name, roles } = use(use(ViewerContext));
  return roles === null || roles.length === 0 ? null : <p className="viewer">{operatorWords(name, roles)}</p>;
}

/** Who is signed in, with their roles. */
export function ViewerName() {
  return (
    <Suspense fallback={null}>
      <Named />
    </Suspense>
  );
}

function Where() {
  return use(use(ViewerContext)).environment === "dev" ? <p className="environment">{t("environment.dev")}</p> : null;
}

/** "Environnement dev", on `dev` alone. */
export function Environment() {
  return (
    <Suspense fallback={null}>
      <Where />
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
