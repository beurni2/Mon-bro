// « Partager la boutique » (ADR-100; docs/plans/stage-6-app-mes-boutiques.md): the phone's own share sheet, with the shop's
// name and its public page's address (W03), nothing else (T9): not who shares it, nor whether they follow it. No price: a
// message keeps it long after it stopped being true, and the page has those of now.
import { Share } from "react-native";

import { tb } from "../copy/index.ts";
import { shopAddress, SITE_URL } from "../session/site.ts";

export const canShare = SITE_URL !== null;

export const sharedShopText = (shop: { publicId: string; name: string }): string | null => {
  const address = shopAddress(shop.publicId);
  return address === null ? null : `${tb("shop.shareText", { name: shop.name })}\n${address}`;
};

/** Opens the sheet. Put away, or refused by the phone, nothing was sent and there's nothing to say. */
export function shareShop(shop: { publicId: string; name: string }) {
  const message = sharedShopText(shop);
  if (message !== null) Share.share({ message }).catch(() => undefined);
}
