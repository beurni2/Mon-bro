// M04 · Accueil (src/screens/Pro.tsx), under the active branch's header. Someone with no business
// yet lands on Boutique, where M20 starts the registration (handoff 2's D3).
import { Redirect, useRouter } from "expo-router";

import { useProContext } from "../../src/pro/context.tsx";
import { scopeOf, useProHeader } from "../../src/pro/header.tsx";
import { ProEmpty } from "../../src/screens/Pro.tsx";

export default function Pro() {
  const router = useRouter();
  const context = useProContext();
  const header = useProHeader(context);
  if (context.pro && !context.merchant) return <Redirect href="/pro/boutique" />;
  return (
    <ProEmpty
      tab="home"
      header={header}
      scope={scopeOf(context)}
      onBack={() => {
        router.dismissTo("/moi");
      }}
      onRequests={() => {
        router.navigate("/pro/demandes");
      }}
    />
  );
}
