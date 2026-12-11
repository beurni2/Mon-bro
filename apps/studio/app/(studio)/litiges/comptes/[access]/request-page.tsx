// The page under each of S04's two requests (./recuperation, ./suppression; handoff 3's F05 and its
// D1: the case's own): the account read through the operator's own access (./account-read.tsx), then
// the request's form (./request-flow.tsx) with the fields it shows (T9) and its keys made here, on
// Studio's server (./steps.ts requestStateOf).
import { environmentBadge } from "../../../../../src/viewer.ts";
import { NotShown, readAccount } from "./account-read.tsx";
import { RequestFlow } from "./request-flow.tsx";
import { requestStateOf } from "./steps.ts";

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
  return (
    <RequestFlow
      request={request}
      account={{
        accessId: opened.access.id,
        accountReference: opened.account.reference,
        caseReference: opened.access.case.reference,
        state: opened.account.state,
        activeSessions: opened.account.activeSessions,
        allowed: opened.allowed,
      }}
      initial={requestStateOf(undefined)}
      badge={await environmentBadge()}
    />
  );
}
