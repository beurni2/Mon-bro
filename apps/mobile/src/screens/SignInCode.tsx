// B02 / Code, Code invalide, Renvoi en attente and Vérification interrompue, from handoff 1's F05,
// F06, F07 and F09: the masked destination, the six-digit code, "Modifier mon numéro", the resend
// with the server's wait (T21), "Besoin d’aide ?" (the site's help page, FQ28), and "Vérifier mon
// code" in the dock. A wrong code is the field's error; offline, a rate limit or the service down
// shows apart, and a rate limit's wait holds both buttons until it ends. The panel's line says the
// link is kept only when one is (`linkKept`); until links open the app (Stage 5) none is.
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { countdown } from "../signin/clock.ts";
import type { Failure } from "../signin/machine.ts";
import { useAnnounce } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { FailureNotice, StatusCard } from "../ui/Card.tsx";
import { CodeField } from "../ui/CodeField.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Txt } from "../ui/Txt.tsx";
import { failureText, onField } from "./failures.ts";

export type SignInCodeProps = {
  suffix: string;
  code: string;
  busy: boolean;
  error: Failure | null;
  /** Seconds left on a rate limit's wait, from the server's `retry_after_seconds`; 0 when none. */
  waitLeft: number;
  /** Asking for a new code. */
  resending: boolean;
  /** Seconds before a new code can be asked for, from the server's times; 0 when it can. */
  resendIn: number;
  resumed: boolean;
  /** The interrupted verification also kept a link the buyer was reading. */
  linkKept?: boolean;
  onCode: (code: string) => void;
  onSubmit: () => void;
  onResend: () => void;
  onChangeNumber: () => void;
  onHelp: () => void;
  /** Opens the keyboard on arrival; the Lab turns it off so the screenshot shows the screen. */
  autoFocus?: boolean;
};

export function SignInCode(props: SignInCodeProps) {
  const { suffix, code, busy, error, waitLeft, resending, resendIn, resumed } = props;
  const message = error ? failureText(error, "code", waitLeft) : undefined;
  useAnnounce(error, message);
  const notice =
    message && !onField(error) ? (
      <FailureNotice icon={error === "offline" ? "offline" : "warning"} testID="signin-failure">
        {message}
      </FailureNotice>
    ) : null;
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
      <Button
        kind="secondary"
        label={tb("signin.resend")}
        onPress={props.onResend}
        busy={resending}
        busyLabel={tb("signin.busy")}
        disabled={waitLeft > 0 || busy}
        testID="signin-resend"
      />
    );
  const field = (
    <CodeField
      label={tb("signin.codeLabel")}
      value={code}
      onChange={props.onCode}
      error={onField(error) ? message : undefined}
      hint={tb("signin.codePaste")}
      progressLabel={(count) =>
        count < 2 ? tb("signin.codeDigitsOne", { count }) : tb("signin.codeDigits", { count })
      }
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
          disabled={waitLeft > 0 || resending}
          testID="signin-code-submit"
        />
      }
    >
      {resumed ? (
        <>
          <Txt variant="title">{tb("signin.interruptedTitle")}</Txt>
          <StatusCard icon="clock" title={tb("signin.interruptedPanel")}>
            <Txt>{props.linkKept ? tb("signin.interruptedBody") : tb("signin.interruptedBodyNumber")}</Txt>
            {sentTo}
          </StatusCard>
          {field}
          {notice}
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
          {notice}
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
