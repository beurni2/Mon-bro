// Moi in Stage 0: who is signed in (the number by its last two digits only, as F16 shows it), the
// way into Espace Pro (ux §01: "Switch modes from Moi"), and signing out; a guest gets the way to
// sign in. Reservations, payments, savings, favourites and preferences join as their stages build
// them (ux §01, §15). Built from the components; for the next handoff to draw.
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { Button } from "../ui/Button.tsx";
import { Card } from "../ui/Card.tsx";
import { Screen } from "../ui/Screen.tsx";
import { hairline } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";

export type MeProps =
  | { signedIn: false; onSignIn: () => void }
  | { signedIn: true; phoneSuffix: string; onPro: () => void; onSignOut: () => void };

export function Me(props: MeProps) {
  return (
    <Screen testID="me" tabbed>
      <Txt variant="title">{tb("me.title")}</Txt>
      {props.signedIn ? (
        <>
          <Card>
            <Txt variant="section">{tb("me.profileTitle")}</Txt>
            <View style={styles.row}>
              <Txt variant="sub">{tb("me.numberRow")}</Txt>
              <Txt variant="strong">{tb("me.numberValue", { suffix: props.phoneSuffix })}</Txt>
            </View>
          </Card>
          <Card>
            <Txt variant="section">{tb("me.proTitle")}</Txt>
            <Txt>{tb("me.proBody")}</Txt>
            <Button kind="secondary" label={tb("me.proOpen")} onPress={props.onPro} testID="me-pro" />
          </Card>
          <Button kind="text" label={tb("me.signOut")} onPress={props.onSignOut} testID="me-sign-out" />
        </>
      ) : (
        <Card>
          <Txt variant="section">{tb("me.guestTitle")}</Txt>
          <Txt>{tb("me.guestBody")}</Txt>
          <Button label={tb("welcome.signIn")} onPress={props.onSignIn} testID="me-sign-in" />
        </Card>
      )}
    </Screen>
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
    borderBottomWidth: 0,
    borderColor: hairline.row,
  },
});
