// B29 · Moi (src/screens/Me.tsx): the account, Mes préférences, the switch into Espace Pro (ux §01;
// handoff 2's Q1) and signing out; a guest signs in from here and comes back here (T19), and sees
// the zones kept on this phone, with the way to change them. Slice 7b: « Mes réservations » opens
// B22 / Mes réservations (app/(acheteur)/moi/reservations.tsx); slice 10b: « Assistance » opens B30 /
// Mes dossiers (app/(acheteur)/moi/dossiers.tsx); Stage 3, slice 9: « Favoris » (app/favoris.tsx) and « Mes
// économies » (app/economies.tsx), once there's something in them; Stage 4: « Mes paiements » (app/paiements/index.tsx),
// once there's one.
import { useRouter } from "expo-router";

import { useBuyerScope } from "../../../src/prefs/scope.ts";
import { useAnyPayment } from "../../../src/payments/PaymentsFlow.tsx";
import { useSavedLines } from "../../../src/saved/SavedFlow.tsx";
import { Me } from "../../../src/screens/Me.tsx";
import { useSession } from "../../../src/session/SessionProvider.tsx";

export default function Moi() {
  const router = useRouter();
  const { session, signOut } = useSession();
  const scope = useBuyerScope();
  const saved = useSavedLines();
  const payments = useAnyPayment();
  if (session.status !== "signedIn")
    return (
      <Me
        signedIn={false}
        zones={scope.city ? { city: scope.city, zones: scope.zones } : null}
        onSignIn={() => {
          router.push({ pathname: "/connexion", params: { next: "/moi" } });
        }}
        onZones={() => {
          router.push("/moi/zones");
        }}
      />
    );
  return (
    <Me
      signedIn
      name={scope.name}
      phoneSuffix={session.phoneSuffix}
      onPreferences={() => {
        router.push("/moi/preferences");
      }}
      onReservations={() => {
        router.push("/moi/reservations");
      }}
      onPayments={
        payments
          ? () => {
              router.push("/paiements");
            }
          : null
      }
      onFavourites={
        saved.favourites
          ? () => {
              router.push("/favoris");
            }
          : null
      }
      savings={
        saved.savings && {
          ...saved.savings,
          onOpen: () => {
            router.push("/economies");
          },
        }
      }
      onSupport={() => {
        router.push("/moi/dossiers");
      }}
      onPro={() => {
        router.push("/pro/accueil");
      }}
      onSignOut={() => {
        void signOut();
      }}
    />
  );
}
