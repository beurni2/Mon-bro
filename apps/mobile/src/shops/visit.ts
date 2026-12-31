// A shop's page opened, or one of its products there, counted once for its « Mon audience » (ADR-100): how many, never who.
import { useEffect, useRef } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { recordVisit } from "../api/shops.ts";

/** Once for this opening, as soon as `shown`: a page that isn't there, or read on the phone alone, isn't a visit. */
export function useVisit(publicId: string, shown: boolean, opened: "page" | "product") {
  const send = useApi();
  const counted = useRef(false);
  useEffect(() => {
    if (!shown || counted.current) return;
    counted.current = true;
    recordVisit(send, publicId, opened);
  }, [send, shown, publicId, opened]);
}
