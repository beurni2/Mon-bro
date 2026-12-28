// A page of the account's own, opened by its address: a request and what's under it, a reservation, a receipt, a case.
// Nothing there is for a guest, whom the server refuses: they go to the tab it belongs to, which says to sign in, as from
// the account's other pages (ux §22). A session that ends closes every page by itself (src/nav/Pages.tsx).
import { Redirect } from "expo-router";
import type { ComponentType } from "react";

import { useSession } from "../session/SessionProvider.tsx";

/** `Page` for whoever is signed in; a guest goes to `tab`. */
export function ownPage(Page: ComponentType, tab: "/recherches" | "/moi"): ComponentType {
  return function OwnPage() {
    const { session } = useSession();
    return session.status === "guest" ? <Redirect href={tab} /> : <Page />;
  };
}
