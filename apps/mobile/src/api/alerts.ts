// A buyer's price alerts (Stage 3, slice 8; B25; spec §20; docs/plans/stage-3-app-alerts.md): one pack watched at
// a price in some zones. An alert is its buyer's alone: no shop ever reads its target (T8), so nothing here is
// kept on the phone (src/api/keys.ts). It holds no unit and asks no shop anything (A12). A field the server
// adds later stays out of the app (T9): what's kept is listed here.
import { commandHeaders } from "./commands.ts";
import { dayPrice, type DayPrice } from "./daily.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import { buyerVariant, type BuyerEntry } from "./requests.ts";
import type { Send } from "./session.ts";
import { isPriceAlertList, isPriceAlertResult, type PriceAlertListBody, type PriceAlertResultBody } from "./shapes.ts";

type AlertBody = PriceAlertListBody["items"][number];

export type PriceAlert = {
  id: string;
  version: number;
  entry: BuyerEntry;
  /** The price waited for, for one pack: reached at or under it. */
  target: number;
  zones: { id: string; name: string }[];
  /** As of the read: `expiresAt` says since when it's over (T1). */
  state: AlertBody["state"];
  expiresAt: string;
  /** The lowest price at or under the target when it was read, until its own last instant (T2). */
  reached: DayPrice | null;
};
/** `limit`: how many a buyer may keep, those paused and over included (FQ113). */
export type PriceAlerts = { items: PriceAlert[]; limit: number; serverTime: string };

const priceAlert = (body: AlertBody): PriceAlert => ({
  id: body.id,
  version: body.version,
  entry: buyerVariant(body.variant),
  target: body.target_xof,
  zones: body.zones.map((zone) => ({ id: zone.id, name: zone.name })),
  state: body.state,
  expiresAt: body.expires_at,
  reached: body.reached ? dayPrice(body.reached) : null,
});

/** `GET /v1/me/price-alerts`: all of them, those reached first, then the last made first. */
export const alertsQuery = (send: Send) => async (): Promise<Fetched<PriceAlerts>> => {
  const { data, at }: Fetched<PriceAlertListBody> = await fetched(
    send,
    { method: "GET", path: "/v1/me/price-alerts" },
    isPriceAlertList,
  );
  return { data: { items: data.items.map(priceAlert), limit: data.limit, serverTime: data.server_time }, at };
};

/** The alert as a command left it, with the server's time. */
export type AlertAnswer = { alert: PriceAlert; serverTime: string };
const answerOf = ({ data }: Fetched<PriceAlertResultBody>): AlertAnswer => ({
  alert: priceAlert(data.alert),
  serverTime: data.server_time,
});

/** `POST /v1/me/price-alerts`: watches a pack at a price in those zones (`zonesKey`), under one key for every
 * retry (T54). */
export async function createAlert(
  send: Send,
  key: string,
  { variantId, target, zones }: { variantId: string; target: number; zones: string },
): Promise<AlertAnswer> {
  const answer = answerOf(
    await fetched(
      send,
      {
        method: "POST",
        path: "/v1/me/price-alerts",
        headers: commandHeaders(key),
        body: { variant_id: variantId, target_xof: target, zone_ids: zones.split(",") },
      },
      isPriceAlertResult,
    ),
  );
  // Another pack's alert is never shown as this one's (T64).
  if (answer.alert.entry.id !== variantId) throw new FailureError({ kind: "unavailable" });
  return answer;
}

/** What a buyer changes: each one left out stays as it is. `renew`: 30 days from now, watching again. */
export type AlertChange = { target?: number; zones?: string; paused?: boolean; renew?: true };

/** `PATCH /v1/me/price-alerts/{alert_id}`, for the version read (T27). */
export async function updateAlert(
  send: Send,
  { id, version }: Pick<PriceAlert, "id" | "version">,
  change: AlertChange,
): Promise<AlertAnswer> {
  const answer = answerOf(
    await fetched(
      send,
      {
        method: "PATCH",
        path: "/v1/me/price-alerts/{alert_id}",
        params: { alert_id: id },
        headers: commandHeaders(null, version),
        body: {
          ...(change.target === undefined ? {} : { target_xof: change.target }),
          ...(change.zones === undefined ? {} : { zone_ids: change.zones.split(",") }),
          ...(change.paused === undefined ? {} : { paused: change.paused }),
          ...(change.renew ? { renew: true } : {}),
        },
      },
      isPriceAlertResult,
    ),
  );
  if (answer.alert.id !== id) throw new FailureError({ kind: "unavailable" });
  return answer;
}

/** `DELETE /v1/me/price-alerts/{alert_id}`: gone, whether this deleted it or it already was (T7). */
export async function deleteAlert(send: Send, id: string): Promise<void> {
  try {
    await fetched(
      send,
      { method: "DELETE", path: "/v1/me/price-alerts/{alert_id}", params: { alert_id: id } },
      (body): body is null => body === null,
    );
  } catch (error) {
    if (error instanceof FailureError && error.failure.kind === "missing") return;
    throw error;
  }
}
