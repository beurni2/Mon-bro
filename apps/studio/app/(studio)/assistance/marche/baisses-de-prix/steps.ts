// Showing a price drop to a shop's followers, on Studio's server (S05; ADR-099; FQ121; T6, T54): one command,
// `showStudioPriceDrop`, at the version the page read, with an Idempotency-Key kept while the drop is the same, so a
// double press or another try after a lost answer shows it once. The page (./page.tsx) is read again after every answer
// that changes its list; the server action (./actions.ts) runs this for each line's button (./flow.tsx).
import { call } from "../../../../../src/api.ts";
import { type CommandKey, commandOf, digestOf, keyFor, type Press } from "../../../../../src/command.ts";
import type { StudioRole } from "../../../../../src/roles.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";

export type ShowState = {
  /** The key of the last send, and the drop it was for. */
  readonly command?: CommandKey;
} & (
  | { readonly ended?: undefined }
  /** Shown; its price changed since it was read; no longer to show; or no answer, so it may have been. */
  | { readonly ended: "shown" | "changed" | "gone" | "unknown" }
  | { readonly ended: "failed"; readonly reference: string }
  | { readonly ended: "refused"; readonly reference: string; readonly roles: readonly StudioRole[] | null }
);

/** How a send ended, and whether the list has changed; null when the session is over. */
export type ShowOutcome = { readonly state: ShowState; readonly reread: boolean } | null;

/** The last send's key, from the state the browser sent back: checked, never trusted. */
export function lastCommand(state: unknown): CommandKey | undefined {
  const command = typeof state === "object" && state !== null && "command" in state ? state.command : undefined;
  return commandOf(command) ?? undefined;
}

export async function show(
  drop: { readonly id: string; readonly version: number },
  last: CommandKey | undefined,
  press: Press,
  token: string,
  mock: string | undefined,
): Promise<ShowOutcome> {
  const command = await keyFor(last, await digestOf(drop), press);
  const result = await call("showStudioPriceDrop", {
    method: "post",
    path: `/v1/studio/price-drops/${encodeURIComponent(drop.id)}/publication`,
    token,
    idempotencyKey: command.key,
    ifMatch: drop.version,
    mock,
  });
  if (result.ok) return { state: { command, ended: "shown" }, reread: true };
  if (result.kind === "unreachable") return { state: { command, ended: "unknown" }, reread: false };
  const { code, request_id: reference } = result.error;
  switch (code) {
    case "UNAUTHENTICATED":
      return null;
    case "FORBIDDEN":
      return { state: { command, ended: "refused", reference, roles: await viewerRoles() }, reread: false };
    case "VERSION_CONFLICT":
      return { state: { command, ended: "changed" }, reread: true };
    case "STATE_CONFLICT":
    case "NOT_FOUND":
      return { state: { command, ended: "gone" }, reread: true };
    default:
      return { state: { command, ended: "failed", reference }, reread: false };
  }
}
