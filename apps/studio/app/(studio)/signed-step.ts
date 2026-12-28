// A step the page calls directly, outside a form (a file sent, a photo put on its product; T6): run for the signed-in
// operator, the session's end comes back as an answer the page acts on, not as Next's redirect thrown into its
// handler. A session the API no longer takes is forgotten, and the sign-in says so; with a send in doubt, that it may
// have been recorded too.
import { mockCookie, sessionState } from "../../src/cookies.ts";
import { endSession } from "../../src/sign-out.ts";

interface SignIn {
  readonly kind: "ended";
  readonly to: "/connexion?motif=session" | "/connexion?motif=envoi";
}
/** A step's outcome as the page gets it: the session's end says where to go. */
export type Shown<T extends { readonly kind: string }> = Exclude<T, { readonly kind: "ended" }> | SignIn;

/** Who asks, and the mock's choices. */
export interface Auth {
  readonly token: string;
  readonly mock: string | undefined;
}

/** Runs a step for the signed-in operator. `doubt`: an earlier send had no answer. */
export async function signedIn<T extends { readonly kind: string }>(
  step: (auth: Auth) => Promise<T>,
  doubt = false,
): Promise<Shown<T>> {
  const signIn: SignIn = { kind: "ended", to: doubt ? "/connexion?motif=envoi" : "/connexion?motif=session" };
  const session = await sessionState();
  if (session === null) return signIn;
  const outcome = await step({ token: session.access_token, mock: await mockCookie() });
  if (outcome.kind !== "ended") return outcome as Exclude<T, { readonly kind: "ended" }>;
  await endSession();
  return signIn;
}
