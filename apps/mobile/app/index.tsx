// Launch (ux §24, B01: "Launch → guest discovery or B02"): a signed-in buyer goes to Accueil; a
// guest sees Bienvenue, as a returning guest once they've browsed on this phone.
import { Redirect, useRouter } from "expo-router";
import { useEffect, useState } from "react";

import { Welcome } from "../src/screens/Welcome.tsx";
import { useSession } from "../src/session/SessionProvider.tsx";
import { hasBrowsed, markBrowsed } from "../src/session/storage.ts";

export default function Launch() {
  const { session } = useSession();
  const router = useRouter();
  const [returning, setReturning] = useState<boolean | null>(null);

  useEffect(() => {
    hasBrowsed().then(setReturning, () => {
      setReturning(false);
    });
  }, []);

  if (session.status === "loading" || returning === null) return null;
  if (session.status === "signedIn") return <Redirect href="/accueil" />;
  return (
    <Welcome
      variant={returning ? "returning" : "new"}
      onSignIn={() => {
        router.push("/connexion");
      }}
      onBrowse={() => {
        void markBrowsed();
        router.replace("/accueil");
      }}
    />
  );
}
