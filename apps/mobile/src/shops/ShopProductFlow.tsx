// A shop's own product (ADR-100; docs/plans/stage-6-app-mes-boutiques.md): from its page or from what changed there, at this
// shop alone, on the page Trouve-moi ça already has for one product at one shop (src/requests/OneAtShop.tsx), what the shop
// says of it and « Réserver » included. Le Prix du Jour's comparison is one line away.
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";

import { tb } from "../copy/index.ts";
import { useSeenPrice } from "../daily/seen.ts";
import { shopProduct, shopProductReview } from "../nav/destination.ts";
import { OneAtShop } from "../requests/OneAtShop.tsx";
import { atShop, toPrices, toShop } from "../requests/open.ts";

const text = (value: unknown) => (typeof value === "string" ? value : "");

export function ShopProductScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const params = useLocalSearchParams<{ id?: string; produit?: string; zone?: string }>();
  const publicId = text(params.id);
  const variantId = text(params.produit);
  const zoneId = text(params.zone);
  const was = useSeenPrice(atShop(publicId, variantId));
  /** The shop's page: the one under this one when it was opened from it. */
  const onShop = () => {
    const stack = navigation.getState();
    const under = stack?.routes[stack.index - 1];
    if (under?.name === "boutique/[id]" && (under.params as { id?: unknown } | undefined)?.id === publicId)
      router.back();
    else toShop(router, publicId)?.();
  };
  return (
    <OneAtShop
      variantId={variantId}
      zoneId={zoneId}
      pick={(price) => price.shop.publicId === publicId}
      was={was}
      quantity={1}
      here={shopProduct(publicId, variantId, zoneId)}
      reviewOf={(priceId) => shopProductReview(publicId, variantId, priceId, zoneId)}
      header={{ title: tb("shop.productTitle"), back: tb("daily.back") }}
      gone={{ label: tb("shop.backShop"), onPress: onShop }}
      onShop={onShop}
      visit={publicId}
      onCompare={(zone) => {
        toPrices(router, variantId, zone);
      }}
    />
  );
}
