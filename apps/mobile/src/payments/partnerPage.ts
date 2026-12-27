// The payment partner's page (Stage 6, slice 4; B18; spec §11, §15; T14, T33, T34; docs/plans/stage-6-app-pay.md), in
// the phone's own browser sheet, over the payment's page. It opens by itself once, for a payment just started here,
// as soon as the server has its address, and again when the buyer asks. Opening it, closing it or coming back from it
// confirms nothing: the payment's page asks the server.
import { skipToken, useQuery, type QueryClient } from "@tanstack/react-query";
import { dismissBrowser, openBrowserAsync } from "expo-web-browser";
import { Platform } from "react-native";

/** In the cache's memory alone, gone with the session. */
const awaitedKey = (paymentId: string) => ["partner-page", paymentId] as const;

/** This payment was just started: its partner's page is to open. */
export const awaitPartnerPage = (client: QueryClient, paymentId: string) =>
  client.setQueryData<boolean>(awaitedKey(paymentId), true);
/** It opened, or whoever started the payment went elsewhere: it won't open by itself any more. Nothing is written
 * once the session's memory was emptied. */
export const stopAwaiting = (client: QueryClient, paymentId: string) => {
  if (client.getQueryData(awaitedKey(paymentId))) client.setQueryData<boolean>(awaitedKey(paymentId), false);
};
export const useAwaited = (paymentId: string) =>
  useQuery<boolean>({ queryKey: awaitedKey(paymentId), queryFn: skipToken, staleTime: Infinity, gcTime: Infinity })
    .data ?? false;

/** On an iPhone, once it's closed; on Android, as soon as it's open. False when it didn't open. */
export async function openPartnerPage(url: string): Promise<boolean> {
  try {
    // On Android it stays among the phone's open pages: whoever leaves it to read their operator's code finds it again.
    await openBrowserAsync(url);
    return true;
  } catch {
    return false;
  }
}

/** The session is over: nothing of its payment stays over the app for the phone's next person (T13, T21). Only an
 * iPhone's sheet can be closed; on Android the page is the browser's own, and its address ends with the payment. */
export function closePartnerPage(): void {
  if (Platform.OS !== "ios") return;
  void dismissBrowser().catch(() => undefined);
}
