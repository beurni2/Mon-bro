// Ending a Studio session: the API revokes it, then Studio forgets its cookies, whatever the API
// answered, so a failed call never leaves the browser signed in (ADR-008).
import { call } from "./api.ts";
import { forgetSignIn, mockCookie, sessionState } from "./cookies.ts";

/** Asks the API to revoke the session this access token belongs to. Its answer changes nothing:
 * the caller forgets the session either way. */
export async function revoke(accessToken: string): Promise<void> {
  await call("signOut", {
    method: "post",
    path: "/v1/auth/sign-out",
    token: accessToken,
    mock: await mockCookie(),
  });
}

/** Revokes this browser's session, when it has one, then forgets it with every sign-in step (the
 * installation id stays). Every way out of Studio, and every restart of the sign-in, goes through
 * here, so no session is dropped from the browser while it stays live at the API. */
export async function endSession(): Promise<void> {
  const session = await sessionState();
  if (session !== null) await revoke(session.access_token);
  await forgetSignIn();
}
