// Where a step goes once its session is over: the sign-in, which says so and, when an earlier try of
// what was sent got no answer (./command.ts Press), that it may have been recorded all the same.
import { redirect } from "next/navigation";

import { pressOf } from "./command.ts";
import { sessionState } from "./cookies.ts";
import { endSession } from "./sign-out.ts";

export async function sessionOver(form: FormData): Promise<never> {
  if ((await sessionState()) !== null) await endSession();
  redirect(pressOf(form).again ? "/connexion?motif=envoi" : "/connexion?motif=session");
}
