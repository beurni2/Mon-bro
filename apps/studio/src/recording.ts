// The address of a shop's recording, asked for when an operator presses it (getStudioDetailsRecording; ADR-092; T14,
// T15): signed for this reader, for ten minutes at most, and kept only by the page that asked, in memory. It's an
// address of the project's storage, the only sound Studio's CSP lets a page play (src/headers.ts); any other is none.
// src/recording.test.ts tests it.
import { call, type RecordingLinkBody } from "./api.ts";
import { secondsLeft } from "./command.ts";
import type { StudioRole } from "./roles.ts";
import { SIGNED_PATH, underStorage } from "./storage.ts";
import { viewerRoles } from "./viewer.ts";

export type Hearing =
  /** `seconds`: how long the address still worked when the API answered (T1). */
  | { readonly kind: "ready"; readonly url: string; readonly seconds: number }
  | { readonly kind: "gone" }
  /** No answer, or one Studio can't use; `reference`: a refusal's. */
  | { readonly kind: "failed"; readonly reference?: string }
  | { readonly kind: "forbidden"; readonly roles: readonly StudioRole[] | null; readonly reference: string }
  | { readonly kind: "ended" };

export async function hearRecording(
  report: string,
  token: string,
  mock: string | undefined,
  storage: string | null,
): Promise<Hearing> {
  const result = await call<RecordingLinkBody>("getStudioDetailsRecording", {
    method: "get",
    path: `/v1/studio/details-reports/${encodeURIComponent(report)}/recording`,
    token,
    mock,
  });
  if (result.ok) {
    const url = underStorage(result.data.url, storage, SIGNED_PATH);
    const seconds = secondsLeft({ expires_at: result.data.url_expires_at, server_time: result.data.server_time });
    return url === null || !(seconds > 0) ? { kind: "failed" } : { kind: "ready", url, seconds };
  }
  if (result.kind === "unreachable") return { kind: "failed" };
  switch (result.error.code) {
    case "UNAUTHENTICATED":
      return { kind: "ended" };
    case "FORBIDDEN":
      return { kind: "forbidden", roles: await viewerRoles(), reference: result.error.request_id };
    case "NOT_FOUND":
      return { kind: "gone" };
    default:
      return { kind: "failed", reference: result.error.request_id };
  }
}
