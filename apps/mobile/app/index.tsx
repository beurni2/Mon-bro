// Launch (ux §24, B01: "Launch → guest discovery or B02"): a signed-in buyer goes to Accueil; a
// guest sees Bienvenue. The returning guest's variant (F02, "Tes choix de visite ont été
// conservés") waits for B03's choices in Stage 1: until a guest has choices to keep, the app shows
// the new guest's, and the Lab alone shows F02.
import { Redirect, useRouter } from "expo-router";

import { Welcome } from "../src/screens/Welcome.tsx";
import { useSession } from "../src/session/SessionProvider.tsx";

export default function Launch() {
  const { session } = useSession();
  const router = useRouter();
  if (session.status === "loading") return null;
  if (session.status === "signedIn") return <Redirect href="/accueil" />;
  return (
    <Welcome
      variant="new"
      onSignIn={() => {
        router.push("/connexion");
      }}
      onBrowse={() => {
        router.replace("/accueil");
      }}
    />
  );
}
