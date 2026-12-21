// The destination's tabs in a page's skeleton (./destination-tabs.tsx): their place while the page
// loads, so its title doesn't move when it comes; nothing for a destination without tabs.
import { Suspense } from "react";

import { DestinationTabs } from "./destination-tabs.tsx";

export function TabsBone() {
  return (
    <Suspense fallback={null}>
      <DestinationTabs bone />
    </Suspense>
  );
}
