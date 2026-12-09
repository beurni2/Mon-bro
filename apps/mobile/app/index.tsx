// Launch (ux §24, B01: "Launch → guest discovery or B02"): a signed-in buyer goes to Accueil (B03
// opens over it if the profile is incomplete: src/prefs/gate.tsx); a guest sees Bienvenue, as a
// returning guest (handoff 2's F01, "Bon retour sur Mon Bro !") with their city and zones in one
// line when the phone holds a guest's choices (src/prefs/guest.ts), as a new guest otherwise.
// Slice 4's Moi, invité is where a guest picks them; until then no phone holds any.
import { Redirect, useRouter } from "expo-router";
import { useEffect, useState } from "react";

import { readGuestChoices, type GuestChoices } from "../src/prefs/guest.ts";
import { choicesLine } from "../src/prefs/words.ts";
import { Welcome } from "../src/screens/Welcome.tsx";
import { useSession } from "../src/session/SessionProvider.tsx";

export default function Launch() {
  const { session } = useSession();
  const router = useRouter();
  const guest = session.status === "guest";
  const [choices, setChoices] = useState<GuestChoices | null | undefined>(undefined);
  useEffect(() => {
    if (!guest) return;
    let live = true;
    void readGuestChoices().then((read) => {
      if (live) setChoices(read);
    });
    return () => {
      live = false;
    };
  }, [guest]);
  if (session.status === "loading") return null;
  if (session.status === "signedIn") return <Redirect href="/accueil" />;
  if (choices === undefined) return null;
  return (
    <Welcome
      variant={choices ? "returning" : "new"}
      choices={choices ? choicesLine(choices) : undefined}
      onSignIn={() => {
        router.push("/connexion");
      }}
      onBrowse={() => {
        router.replace("/accueil");
      }}
    />
  );
}
