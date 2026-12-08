// Moi: the account, the switch into Espace Pro (ux §01), signing out.
import { useRouter } from "expo-router";

import { Me } from "../../src/screens/Me.tsx";
import { useSession } from "../../src/session/SessionProvider.tsx";

export default function Moi() {
  const router = useRouter();
  const { session, signOut } = useSession();
  if (session.status !== "signedIn")
    return (
      <Me
        signedIn={false}
        onSignIn={() => {
          router.push("/connexion");
        }}
      />
    );
  return (
    <Me
      signedIn
      phoneSuffix={session.phoneSuffix}
      onPro={() => {
        router.push("/pro/accueil");
      }}
      onSignOut={() => {
        void signOut();
      }}
    />
  );
}
