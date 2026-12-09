// B02 · Connexion: the number, then the code (src/signin/useSignIn.ts). On the code step, Android's
// Back and the screen's chevron both go back to the number ("Modifier mon numéro"), and iOS's swipe
// is off, so the step isn't left by accident (ux §01, "Back, resume and account gates"). Once signed
// in, the stack is emptied and the buyer lands on Accueil, with no way back into sign-in; B03's
// preferences join here with Stage 1. Someone already signed in who reaches it (by a link, say) goes
// to Accueil: a second sign-in would replace a session without ending it.
import { Redirect, Stack, useRouter } from "expo-router";
import { useEffect } from "react";
import { BackHandler } from "react-native";

import { SignInCode } from "../../src/screens/SignInCode.tsx";
import { SignInNumber } from "../../src/screens/SignInNumber.tsx";
import { useSession } from "../../src/session/SessionProvider.tsx";
import { openSite } from "../../src/session/site.ts";
import { useSignIn } from "../../src/signin/useSignIn.ts";

export default function SignIn() {
  const router = useRouter();
  const { session } = useSession();
  const flow = useSignIn(() => {
    if (router.canDismiss()) router.dismissAll();
    router.replace("/accueil");
  });
  const { state, changeNumber } = flow;
  const onCode = state.step === "code";

  useEffect(() => {
    if (!onCode) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      changeNumber();
      return true;
    });
    return () => {
      sub.remove();
    };
  }, [onCode, changeNumber]);

  if (state.step === "done") return null;
  if (session.status === "signedIn" && state.step === "number" && !state.busy) return <Redirect href="/accueil" />;
  const options = <Stack.Screen options={{ gestureEnabled: !onCode }} />;
  if (state.step === "number") {
    return (
      <>
        {options}
        <SignInNumber
          phone={state.phone}
          busy={state.busy}
          error={state.error}
          waitLeft={flow.waitLeft}
          failedAt={state.failedAt}
          onPhone={flow.setPhone}
          onSubmit={flow.submitPhone}
          onBack={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/");
          }}
          onLost={() => {
            router.push("/connexion/numero-perdu");
          }}
          onTerms={() => {
            openSite("conditions");
          }}
          onPrivacy={() => {
            openSite("confidentialite");
          }}
        />
      </>
    );
  }
  return (
    <>
      {options}
      <SignInCode
        suffix={state.challenge.phone_suffix}
        code={state.code}
        busy={state.busy}
        error={state.error}
        waitLeft={flow.waitLeft}
        failedAt={state.failedAt}
        failedAction={state.failedAction}
        resending={state.resending}
        resendIn={flow.resendIn}
        resumed={state.resumed}
        onCode={flow.setCode}
        onSubmit={flow.submitCode}
        onResend={flow.resend}
        onChangeNumber={changeNumber}
        onHelp={() => {
          openSite("aide");
        }}
      />
    </>
  );
}
