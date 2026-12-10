import { useRouter } from "expo-router";

import { useProContext } from "../../src/pro/context.tsx";
import { scopeOf, useProHeader } from "../../src/pro/header.tsx";
import { ProEmpty } from "../../src/screens/Pro.tsx";

export default function Pro() {
  const router = useRouter();
  const context = useProContext();
  const header = useProHeader(context);
  return (
    <ProEmpty
      tab="offers"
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
