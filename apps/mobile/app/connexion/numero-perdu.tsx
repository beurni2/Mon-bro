// B02 / Numéro perdu (src/screens/LostNumber.tsx).
import { useRouter } from "expo-router";

import { LostNumber } from "../../src/screens/LostNumber.tsx";
import { openSite } from "../../src/session/site.ts";

export default function Lost() {
  const router = useRouter();
  return (
    <LostNumber
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace("/connexion");
      }}
      onSupport={() => {
        openSite("aide");
      }}
    />
  );
}
