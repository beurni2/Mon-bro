import { useRouter } from "expo-router";

import { ProEmpty } from "../../src/screens/Pro.tsx";

export default function Pro() {
  const router = useRouter();
  return (
    <ProEmpty
      tab="offers"
      onBack={() => {
        router.dismissTo("/moi");
      }}
      onRequests={() => {
        router.navigate("/pro/demandes");
      }}
    />
  );
}
