// B02 · Connexion: the number, then the code (src/signin/useSignIn.ts). Once signed in, the buyer
// lands on Accueil; B03's preferences join here with Stage 1.
import { useRouter } from "expo-router";

import { SignInCode } from "../../src/screens/SignInCode.tsx";
import { SignInNumber } from "../../src/screens/SignInNumber.tsx";
import { openSite } from "../../src/session/site.ts";
import { useSignIn } from "../../src/signin/useSignIn.ts";

export default function SignIn() {
  const router = useRouter();
  const flow = useSignIn(() => {
    router.replace("/accueil");
  });
  const { state } = flow;
  if (state.step === "done") return null;
  if (state.step === "number") {
    return (
      <SignInNumber
        phone={state.phone}
        busy={state.busy}
        error={state.error}
        retryAfter={state.retryAfter}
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
      />
    );
  }
  return (
    <SignInCode
      suffix={state.challenge.phone_suffix}
      code={state.code}
      busy={state.busy}
      error={state.error}
      retryAfter={state.retryAfter}
      resendIn={flow.resendIn}
      resumed={state.resumed}
      onCode={flow.setCode}
      onSubmit={flow.submitCode}
      onResend={flow.resend}
      onChangeNumber={flow.changeNumber}
      onHelp={() => {
        openSite("aide");
      }}
    />
  );
}
