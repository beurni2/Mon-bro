// B02 / Code, Code invalide, Renvoi en attente and Vérification interrompue, from handoff 1's F05,
// F06, F07 and F09: the masked destination, the six-digit code, "Modifier mon numéro", the resend
// with the server's wait (T21), "Besoin d’aide ?" (the site's help page, FQ28), and "Vérifier mon
// code" in the dock.
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { countdown } from "../signin/clock.ts";
import type { Failure } from "../signin/machine.ts";
import { Button } from "../ui/Button.tsx";
import { StatusCard } from "../ui/Card.tsx";
import { CodeField } from "../ui/CodeField.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Txt } from "../ui/Txt.tsx";
import { failureText } from "./failures.ts";

export type SignInCodeProps = {
  suffix: string;
  code: string;
  busy: boolean;
  error: Failure | null;
  retryAfter: number | null;
  /** Seconds before a new code can be asked for, from the server's times; 0 when it can. */
  resendIn: number;
  resumed: boolean;
  onCode: (code: string) => void;
  onSubmit: () => void;
  onResend: () => void;
  onChangeNumber: () => void;
  onHelp: () => void;
  /** Opens the keyboard on arrival; the Lab turns it off so the screenshot shows the screen. */
  autoFocus?: boolean;
};

export function SignInCode(props: SignInCodeProps) {
  const { suffix, code, busy, error, retryAfter, resendIn, resumed } = props;
  const sentTo = (
    <Txt variant="sub" accessibilityLabel={tb("signin.sentToLabel", { suffix })}>
      {tb("signin.sentTo", { suffix })}
    </Txt>
  );
  const resend =
    resendIn > 0 ? (
      <Button
        kind="secondary"
        icon="clock"
        disabled
        label={tb("signin.resendIn", { time: countdown(resendIn) })}
        testID="signin-resend"
      />
    ) : (
      <Button kind="secondary" label={tb("signin.resend")} onPress={props.onResend} testID="signin-resend" />
    );
  const field = (
    <CodeField
      label={tb("signin.codeLabel")}
      value={code}
      onChange={props.onCode}
      error={error ? failureText(error, "code", retryAfter) : undefined}
      hint={tb("signin.codePaste")}
      progressLabel={(count) => tb("signin.codeDigits", { count })}
      autoFocus={props.autoFocus ?? true}
      testID="signin-code"
    />
  );
  const change = <Link label={tb("signin.changeNumber")} onPress={props.onChangeNumber} testID="signin-change" />;
  return (
    <Screen
      testID="signin-code-screen"
      title={tb("signin.header")}
      onBack={props.onChangeNumber}
      backLabel={tb("signin.changeNumber")}
      dock={
        <Button
          label={tb("signin.codeSubmit")}
          onPress={props.onSubmit}
          busy={busy}
          busyLabel={tb("signin.busy")}
          testID="signin-code-submit"
        />
      }
    >
      {resumed ? (
        <>
          <Txt variant="title">{tb("signin.interruptedTitle")}</Txt>
          <StatusCard icon="clock" title={tb("signin.interruptedPanel")}>
            <Txt>{tb("signin.interruptedBody")}</Txt>
            {sentTo}
          </StatusCard>
          {field}
          {resend}
          {change}
          <Txt variant="sub">{tb("signin.interruptedExpired")}</Txt>
        </>
      ) : (
        <>
          <View style={styles.major}>
            <Txt variant="title">{tb("signin.codeTitle")}</Txt>
            {sentTo}
          </View>
          {field}
          {change}
          {resend}
          <Link label={tb("signin.help")} onPress={props.onHelp} testID="signin-help" />
          {resendIn > 0 ? <Txt variant="sub">{tb("signin.resendLater")}</Txt> : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ major: { gap: 6 } });
