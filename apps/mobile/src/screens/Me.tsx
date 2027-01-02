// B29 · Moi, from handoff 2's F09 (signed in) and F10 (a guest). Signed in: the first name heading
// the card ("Profil" until there is one) with the number by its last two digits only (T13);
// "Mes préférences" and its line; the Espace Pro card in handoff 2's words, in the same place for
// every signed-in account (its Q1); "Me déconnecter". F09's line names "notifications ·
// confidentialité", which Mes préférences doesn't hold yet, so the line names what it does (T53).
// A guest: the invitation to sign in, "Continuer avec mon numéro", and the zones kept on this
// phone with the way to change them; none yet, the way to choose them (built from the components).
// Slice 7b: « Mes réservations » (B22 / Mes réservations), first for a signed-in account, as Moi is
// the stable entry for reservations (ux §15); built from Mes préférences' card, as F09 draws none.
// Slice 10b: « Assistance » (B30 / Mes dossiers), last of the account's pages, on the same card.
// Stage 3, slice 9: « Favoris » (B26) and « Mes économies » (B27), each once it holds something, so a new
// account's page stays as short as it was. Stage 4, slice 2: « Mes paiements » (B28) likewise.
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { zonesLine } from "../prefs/words.ts";
import type { Said } from "../requests/matchWords.ts";
import { Button } from "../ui/Button.tsx";
import { Card, StatusCard } from "../ui/Card.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen, Spacer } from "../ui/Screen.tsx";
import { Txt } from "../ui/Txt.tsx";

export type GuestZones = { city: string; zones: readonly string[] } | null;

export type MeProps =
  | { signedIn: false; zones: GuestZones; onSignIn: () => void; onZones: () => void }
  | {
      signedIn: true;
      name?: string | undefined;
      phoneSuffix: string;
      onPreferences: () => void;
      /** Slice 7b: Mes réservations (B22). */
      onReservations: () => void;
      /** Stage 4: Mes paiements (B28), once there's one. */
      onPayments: (() => void) | null;
      /** Slice 9: Favoris (B26), once something is kept. */
      onFavourites: (() => void) | null;
      /** Mes économies (B27) once something was bought, with the total once some is proved. */
      savings: { total: Said | null; onOpen: () => void } | null;
      /** Slice 10b: the buyer's support cases (B30). */
      onSupport: () => void;
      onPro: () => void;
      onSignOut: () => void;
    };

export function Me(props: MeProps) {
  return (
    <Screen testID="me" tabbed>
      <Txt variant="title" accessibilityRole="header">
        {tb("me.title")}
      </Txt>
      {props.signedIn ? <SignedIn {...props} /> : <Guest {...props} />}
    </Screen>
  );
}

function SignedIn({
  name,
  phoneSuffix,
  onPreferences,
  onReservations,
  onPayments,
  onFavourites,
  savings,
  onSupport,
  onPro,
  onSignOut,
}: Extract<MeProps, { signedIn: true }>) {
  return (
    <>
      <Card>
        <Txt variant="section" accessibilityRole="header" testID="me-name">
          {name ?? tb("me.profileTitle")}
        </Txt>
        <View style={styles.row} accessible accessibilityLabel={tb("me.numberSpoken", { suffix: phoneSuffix })}>
          <Txt variant="sub">{tb("me.numberRow")}</Txt>
          <Txt variant="strong">{tb("me.numberValue", { suffix: phoneSuffix })}</Txt>
        </View>
      </Card>
      <Card>
        <Link label={tb("me.reservationsTitle")} chevron onPress={onReservations} testID="me-reservations" />
        <Txt variant="sub">{tb("me.reservationsLine")}</Txt>
      </Card>
      {onPayments ? (
        <Card>
          <Link label={tb("payments.title")} chevron onPress={onPayments} testID="me-payments" />
        </Card>
      ) : null}
      {onFavourites ? (
        <Card>
          <Link label={tb("favourites.title")} chevron onPress={onFavourites} testID="me-favourites" />
        </Card>
      ) : null}
      {savings ? (
        <Card>
          <Link label={tb("savings.title")} chevron onPress={savings.onOpen} testID="me-savings" />
          {savings.total ? (
            <Txt variant="sub" accessibilityLabel={savings.total.spoken} testID="me-savings-total">
              {savings.total.text}
            </Txt>
          ) : null}
        </Card>
      ) : null}
      <Card>
        <Link label={tb("me.prefsTitle")} chevron onPress={onPreferences} testID="me-preferences" />
        <Txt variant="sub">{tb("me.prefsLine")}</Txt>
      </Card>
      <Card>
        <Link label={tb("me.supportTitle")} chevron onPress={onSupport} testID="me-support" />
        <Txt variant="sub">{tb("me.supportLine")}</Txt>
      </Card>
      <Card>
        <Txt variant="section">{tb("me.proTitle")}</Txt>
        <Txt>{tb("me.proBody")}</Txt>
        <Button kind="secondary" label={tb("me.proOpen")} onPress={onPro} testID="me-pro" />
      </Card>
      <Spacer />
      <Button kind="text" label={tb("me.signOut")} onPress={onSignOut} testID="me-sign-out" />
    </>
  );
}

function Guest({ zones, onSignIn, onZones }: Extract<MeProps, { signedIn: false }>) {
  return (
    <>
      <StatusCard icon="person" title={tb("me.guestTitle")}>
        <Txt>{tb("me.guestBody")}</Txt>
      </StatusCard>
      <Button label={tb("welcome.signIn")} onPress={onSignIn} testID="me-sign-in" />
      <Card testID="me-guest-zones">
        <Txt variant="section">{tb("me.guestZonesTitle")}</Txt>
        {zones && zones.zones.length > 0 ? (
          <>
            <Txt variant="sub">{zones.city}</Txt>
            <Txt>{zonesLine(zones.zones)}</Txt>
            <Txt variant="sub">{tb("me.guestZonesNote")}</Txt>
            <Link label={tb("settings.editZones")} chevron onPress={onZones} testID="me-guest-zones-edit" />
          </>
        ) : (
          <>
            <Txt variant="sub">{tb("me.guestZonesNone")}</Txt>
            <Link label={tb("me.guestZonesPick")} chevron onPress={onZones} testID="me-guest-zones-edit" />
          </>
        )}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 12,
    paddingVertical: 6,
  },
});
