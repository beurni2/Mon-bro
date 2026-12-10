// M05 · Demandes (src/screens/Pro.tsx): the requests addressed to the active branch arrive in
// Stage 2. A role at that branch without the right to answer them sees M03 / Accès refusé in its
// place (handoff 2's F11; spec §18: "the app shows only the tasks the current branch permits"); the
// server refuses the requests anyway (T20).
import { useRouter } from "expo-router";

import { useProContext } from "../../src/pro/context.tsx";
import { scopeOf, useProHeader } from "../../src/pro/header.tsx";
import { hasCapability, rolesLine } from "../../src/pro/words.ts";
import { AccessDenied } from "../../src/screens/Branches.tsx";
import { ProEmpty } from "../../src/screens/Pro.tsx";

export default function Pro() {
  const router = useRouter();
  const context = useProContext();
  const header = useProHeader(context);
  const active = context.active;
  if (active && !hasCapability(active.capabilities, "answer_requests"))
    return (
      <AccessDenied
        header={header}
        what="requests"
        role={rolesLine(active.roles)}
        onBack={() => {
          router.navigate("/pro/boutique");
        }}
      />
    );
  return (
    <ProEmpty
      tab="requests"
      header={header}
      scope={scopeOf(context)}
      onBack={() => {
        router.dismissTo("/moi");
      }}
    />
  );
}
