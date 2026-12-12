// The page under each of S04's two requests (./recuperation, ./suppression; handoff 3's F05 and its
// D1: the case's own): the account read through the operator's own access (./account-read.tsx), then
// the request's form (./request-flow.tsx) with the fields it shows (T9). Its actions are the ones the
// case calls for and the API allows (src/support.ts requestsFor), so a request typed into the address
// for another kind of case offers none. Its keys are made at its first send, on Studio's server
// (./steps.ts UNSENT, requestStateOf).
import { requestsFor } from "../../../../../src/support.ts";
import { environmentBadge } from "../../../../../src/viewer.ts";
import { NotShown, readAccount } from "./account-read.tsx";
import { RequestFlow } from "./request-flow.tsx";
import { UNSENT } from "./steps.ts";

export async function RequestPage({
  access,
  request,
}: {
  readonly access: string;
  readonly request: "recovery" | "deletion";
}) {
  const href = `/litiges/comptes/${encodeURIComponent(access)}/${request === "recovery" ? "recuperation" : "suppression"}`;
  const read = await readAccount(access);
  if (read.kind !== "ok") return <NotShown read={read} retry={href} />;
  const { opened } = read;
  const callsFor = requestsFor(opened.access.case.kind, opened.allowed)[request];
  return (
    <RequestFlow
      request={request}
      account={{
        accessId: opened.access.id,
        accountReference: opened.account.reference,
        caseReference: opened.access.case.reference,
        state: opened.account.state,
        activeSessions: opened.account.activeSessions,
        allowed: callsFor ? opened.allowed : [],
      }}
      initial={UNSENT}
      badge={await environmentBadge()}
    />
  );
}
