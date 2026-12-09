// B02 / Code, Code invalide, Renvoi en attente and Vérification interrompue, from handoff 1's F05,
// F06, F07 and F09, and handoff 2's F04 and F05: the masked destination, the six-digit code,
// "Modifier mon numéro", the resend with the server's wait (T21), "Besoin d’aide ?" (the site's
// help page, FQ28), and "Vérifier mon code" in the dock. A wrong code is the field's error. A
// failure no field is at fault for takes the dock's place, as handoff 2's F04 draws it: offline or
// the service down, the panel with what was kept (the code for a check, the number for a new code),
// the time of the last try and "Réessayer", which repeats what failed, then "Modifier mon numéro"
// and "Besoin d’aide ?" (after a new code that couldn't be asked for, a case no frame draws,
// "Vérifier mon code" stays in the dock, as the code typed may still be good); a rate limit, the
// wait's panel and "Vérifier mon code" under it, held with the resend until the server's wait ends.
// The interrupted panel says the link is kept only when one is (`linkKept`, F09); until links open
// the app (Stage 5) none is (F05).
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { countdown } from "../signin/clock.ts";
import type { Action, Failure } from "../signin/machine.ts";
import { useAnnounce } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { FailurePanel, StatusCard } from "../ui/Card.tsx";
import { CodeField } from "../ui/CodeField.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Txt } from "../ui/Txt.tsx";
import { fieldText, lastTry, panelText, spoken, stops } from "./failures.ts";

export type SignInCodeProps = {
  suffix: string;
  code: string;
  busy: boolean;
  error: Failure | null;
  /** Seconds left on a rate limit's wait, from the server's `retry_after_seconds`; 0 when none. */
  waitLeft: number;
  /** The phone's clock (ms) when the last refusal arrived, and what it answered; null when none. */
  failedAt?: number | null;
  failedAction?: Action | null;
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
  const failedAction = props.failedAction ?? "verify";
  const fieldError = error === "invalid" || error === "incomplete" ? fieldText(error, "code") : undefined;
  const panel = error === "offline" || error === "unavailable" || error === "rateLimited" ? error : null;
  const words = panel ? panelText(panel, failedAction, waitLeft) : undefined;
  useAnnounce(error, fieldError ?? (words ? spoken(words) : undefined));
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
  const submit = (
    <Button
      label={tb("signin.codeSubmit")}
      onPress={props.onSubmit}
      busy={busy}
      busyLabel={tb("signin.busy")}
      disabled={waitLeft > 0 || resending}
      testID="signin-code-submit"
    />
  );
  const field = (
    <CodeField
      label={tb("signin.codeLabel")}
      value={code}
      onChange={props.onCode}
      error={fieldError}
      hint={tb("signin.codePaste")}
      progressLabel={(count) =>
        count < 2 ? tb("signin.codeDigitsOne", { count }) : tb("signin.codeDigits", { count })
      }
      autoFocus={props.autoFocus ?? true}
      testID="signin-code"
    />
  );
  const change = <Link label={tb("signin.changeNumber")} onPress={props.onChangeNumber} testID="signin-change" />;
  const help = <Link label={tb("signin.help")} onPress={props.onHelp} testID="signin-help" />;
  const top = resumed ? (
    <>
      <Txt variant="title">{tb("signin.interruptedTitle")}</Txt>
      <StatusCard icon="clock" title={tb("signin.interruptedPanel")}>
        <Txt>{props.linkKept ? tb("signin.interruptedBody") : tb("signin.interruptedBodyNumber")}</Txt>
        {sentTo}
      </StatusCard>
    </>
  ) : (
    <View style={styles.major}>
      <Txt variant="title">{tb("signin.codeTitle")}</Txt>
      {sentTo}
    </View>
  );
  let rest;
  if (panel && words && stops(panel)) {
    rest = (
      <>
        <FailurePanel
          tone="stopped"
          icon={panel === "offline" ? "offline" : "warning"}
          title={words.title}
          when={props.failedAt == null ? undefined : lastTry(props.failedAt)}
          retry={{
            label: tb("signin.retry"),
            onPress: failedAction === "resend" ? props.onResend : props.onSubmit,
            testID: "signin-retry",
          }}
          testID="signin-failure"
        >
          {words.body}
        </FailurePanel>
        {change}
        {help}
      </>
    );
  } else if (panel === "rateLimited" && words) {
    rest = (
      <>
        <FailurePanel tone="wait" icon="clock" title={words.title} testID="signin-failure">
          {words.body}
        </FailurePanel>
        {submit}
        {change}
        {resend}
        {help}
      </>
    );
  } else if (resumed) {
    rest = (
      <>
        {resend}
        {change}
        <Txt variant="sub">{tb("signin.interruptedExpired")}</Txt>
      </>
    );
  } else {
    rest = (
      <>
        {change}
        {resend}
        {help}
        {resendIn > 0 ? <Txt variant="sub">{tb("signin.resendLater")}</Txt> : null}
      </>
    );
  }
  return (
    <Screen
      testID="signin-code-screen"
      title={tb("signin.header")}
      onBack={props.onChangeNumber}
      backLabel={tb("signin.changeNumber")}
      dock={panel === null || (stops(panel) && failedAction === "resend") ? submit : undefined}
    >
      {top}
      {field}
      {rest}
    </Screen>
  );
}

const styles = StyleSheet.create({ major: { gap: 6 } });
