// B01 · Bienvenue, from handoff 1's F01 (new guest), F02 (returning guest) and F03 (preserved link):
// the wordmark, the line, the three ways to shop, and the dock with "Continuer avec mon numéro" and
// the way to browse without an account (ux §04). The "Retour Android" line under each frame is the
// handoff's annotation, not part of the screen.
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { Button } from "../ui/Button.tsx";
import { Card, StatusCard } from "../ui/Card.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Txt } from "../ui/Txt.tsx";
import { Wordmark } from "../ui/Wordmark.tsx";

export type WelcomeProps = {
  variant: "new" | "returning" | "link";
  /** The guest's choices kept on the phone, as one line ("Ouagadougou · Gounghin, Pissy et Patte d’Oie"). */
  choices?: string | undefined;
  link?: { product: string; branch: string } | undefined;
  onSignIn: () => void;
  onBrowse: () => void;
};

export function Welcome({ variant, choices, link, onSignIn, onBrowse }: WelcomeProps) {
  return (
    <Screen
      testID="welcome"
      dock={
        <>
          <Button label={tb("welcome.signIn")} onPress={onSignIn} testID="welcome-sign-in" />
          <Button
            kind="text"
            label={variant === "returning" ? tb("welcome.resume") : tb("welcome.browse")}
            onPress={onBrowse}
            testID="welcome-browse"
          />
        </>
      }
    >
      <View style={styles.welcome}>
        <View style={styles.stack}>
          <View style={styles.word}>
            <Wordmark width={144} />
          </View>
          <Txt variant="title">{tb("welcome.tagline")}</Txt>
          <Txt>{tb("welcome.lead")}</Txt>
        </View>
        {variant === "returning" ? (
          <StatusCard icon="check" title={tb("welcome.returningTitle")}>
            <Txt>{tb("welcome.returningBody")}</Txt>
            {choices ? <Txt variant="sub">{choices}</Txt> : null}
          </StatusCard>
        ) : null}
        {variant === "link" && link ? (
          <StatusCard icon="lock" title={tb("welcome.linkTitle")}>
            <Txt>{tb("welcome.linkBody")}</Txt>
            <Txt variant="sub">{tb("welcome.linkWhat", link)}</Txt>
          </StatusCard>
        ) : null}
        <Card>
          <Txt variant="strong">{tb("welcome.findTitle")}</Txt>
          <Txt variant="sub" style={styles.lead}>
            {tb("welcome.findLead")}
          </Txt>
          <Txt variant="strong">{tb("welcome.priceTitle")}</Txt>
          <Txt variant="sub" style={styles.lead}>
            {tb("welcome.priceLead")}
          </Txt>
          <Txt variant="strong">{tb("welcome.plansTitle")}</Txt>
          <Txt variant="sub">{tb("welcome.plansLead")}</Txt>
        </Card>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  welcome: { paddingTop: 24, gap: 24 },
  stack: { gap: 20 },
  word: { marginBottom: 8 },
  lead: { marginBottom: 8 },
});
