// Who is looking at Studio: the overview's answer, asked once per page load (React's `cache`), so
// the frame and the page share one call (docs/plans/stage-1-web.md, "Shared pieces"). The roles in
// it decide which areas, pages and actions Studio shows (src/roles.ts, src/areas.ts); the API still
// decides what each call may do (T6). The overview also names the API's environment, which the header
// shows on `dev` (handoff 2's check, D2).
import { cache } from "react";

import { call, type ApiResult, type OverviewBody } from "./api.ts";
import { mockCookie, sessionState } from "./cookies.ts";
import { instant } from "./reading.ts";
import { allows, type StudioRole } from "./roles.ts";

/** The overview for this request's session, or null without one. */
export const overview = cache(async (): Promise<ApiResult<OverviewBody> | null> => {
  const session = await sessionState();
  if (session === null) return null;
  return call<OverviewBody>("getStudioOverview", {
    method: "get",
    path: "/v1/studio/overview",
    token: session.access_token,
    mock: await mockCookie(),
  });
});

/** The viewer's Studio roles, or null when the overview didn't give them. */
export async function viewerRoles(): Promise<readonly StudioRole[] | null> {
  const result = await overview();
  return result?.ok === true ? result.data.viewer_roles : null;
}

/** The viewer's own name, or null while their account has none or when the overview didn't answer. */
export async function viewerName(): Promise<string | null> {
  const result = await overview();
  return result?.ok === true ? (result.data.viewer_display_name ?? null) : null;
}

/** True when the API says the month's AI budget is reached, so no model is called until the next
 * month whatever the AI switches say (ai §15.3; FQ98); false when it says otherwise; null when the
 * overview didn't answer, so a page claims neither. */
export async function aiStoppedOf(): Promise<boolean | null> {
  const result = await overview();
  if (result?.ok !== true) return null;
  return result.data.ai_spending?.stopped === true;
}

/** Whether « Travail automatique » lists something late (spec §33) and the viewer may read it. The API sends the time
 * with the overview, by the same reading as that page's, so a link given on it never leads to « Tout avance ». */
export async function workIsLate(): Promise<boolean> {
  const result = await overview();
  return (
    result?.ok === true &&
    allows(result.data.viewer_roles, "getStudioServiceHealth") &&
    instant(result.data.late_since) !== null
  );
}

/** The API's environment, or null when the overview didn't answer: on `dev`, paid joins run only
 * against the simulated partner (T44), and S14 says so. */
export async function environmentOf(): Promise<OverviewBody["environment"] | null> {
  const result = await overview();
  return result?.ok === true ? result.data.environment : null;
}
