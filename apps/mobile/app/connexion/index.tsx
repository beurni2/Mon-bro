// B02 · Connexion: the number, then the code (src/signin/useSignIn.ts). On the code step, Android's
// Back and the screen's chevron both go back to the number ("Modifier mon numéro"), and iOS's swipe
// is off, so the step isn't left by accident (ux §01, "Back, resume and account gates"). Once signed
// in, the profile is read with the step still busy, the stack is emptied, and the buyer lands at the
// destination they came from (`next`, T19), with no way back into sign-in; if the profile is
// incomplete, B03 opens over it at once (src/prefs/gate.tsx), and if it couldn't be read, once it
// answers. A complete profile's account keeps its own zones, so a guest's choices on the phone are
// deleted (src/prefs/guest.ts). A guest's Trouve-moi ça draft goes into the account only when this
// sign-in is the one B06 opened for it (`next` is B07's check page); any other sign-in deletes it
// (src/requests/draft.ts `settleGuestDraft`). Someone already signed in who reaches it (by a link,
// say) goes to the destination: a second sign-in would replace a session without ending it.
import { useQueryClient } from "@tanstack/react-query";
import { Redirect, Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { BackHandler } from "react-native";

import { useApi } from "../../src/api/ApiContext.tsx";
import { keys } from "../../src/api/keys.ts";
import { meQuery } from "../../src/api/profile.ts";
import { settleGuestDraft } from "../../src/requests/draft.ts";
import { destinationOf } from "../../src/nav/destination.ts";
import { clearGuestChoices } from "../../src/prefs/guest.ts";
import { SignInCode } from "../../src/screens/SignInCode.tsx";
import { SignInNumber } from "../../src/screens/SignInNumber.tsx";
import { useSession } from "../../src/session/SessionProvider.tsx";
import { openSite } from "../../src/session/site.ts";
import { readSession } from "../../src/session/storage.ts";
import { useSignIn } from "../../src/signin/useSignIn.ts";

export default function SignIn() {
  const router = useRouter();
  const { session } = useSession();
  const send = useApi();
  const client = useQueryClient();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const destination = destinationOf(next);
  const flow = useSignIn(async () => {
    const me = await client
      .query({ queryKey: keys.me(), queryFn: meQuery(send), staleTime: 0, retry: false })
      .catch(() => null);
    if (me?.data.profile_complete) await clearGuestChoices();
    const tag = (await readSession().catch(() => null))?.cache_tag;
    if (tag) await settleGuestDraft(client, tag, destination === "/trouve-moi-ca/apercu").catch(() => undefined);
    if (router.canDismiss()) router.dismissAll();
    router.replace(destination);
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
  if (session.status === "signedIn" && state.step === "number" && !state.busy) return <Redirect href={destination} />;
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
