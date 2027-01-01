// Produits, Espace Pro's second tab (ADR-108): « En boutique », what the branch sells (M07, src/pro/ProductsFlow.tsx), and
// « Plans d'offre », its campaigns (src/pro/OffersFlow.tsx `PlansHome`), for whoever may read those (T20). One page, the
// view its address names (`?vue=plans`), so a way back always finds it; whoever reads no plan has the products alone.
import { useLocalSearchParams, useRouter } from "expo-router";

import { tp } from "../copy/index.ts";
import { Segment } from "../ui/Segment.tsx";
import { PlansHome } from "./OffersFlow.tsx";
import { ProductsHome } from "./ProductsFlow.tsx";
import { usePlanRights } from "./ShopPlanFlow.tsx";

export function ShelfHome() {
  const { reads } = usePlanRights();
  const router = useRouter();
  const { vue } = useLocalSearchParams<{ vue?: string }>();
  const plans = reads && vue === "plans";
  const views = reads ? (
    <Segment
      options={[
        { of: "shop", label: tp("products.views.shop") },
        { of: "plans", label: tp("products.views.plans") },
      ]}
      chosen={plans ? "plans" : "shop"}
      onChoose={(of) => {
        router.setParams({ vue: of === "plans" ? of : undefined });
      }}
      testID="products-view"
    />
  ) : null;
  return plans ? <PlansHome views={views} /> : <ProductsHome views={views} />;
}
