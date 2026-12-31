// What a price cost when the buyer pressed « Réserver » on it (B11, B12), for the review to compare with what
// it costs now (F40; T27), whether they sign in between the two or not. In memory only, and never in the
// review's address: nobody's link can make up an « Ancien total ».
import { useEffect, useState } from "react";

let seen: { id: string; amount: number } | null = null;

export function sawPrice(id: string, amount: number) {
  seen = { id, amount };
}

/** That amount, once, for the page it opened: the review, or a shop's product (ADR-100; src/requests/open.ts `atShop`);
 * null when that page was opened any other way. */
export function useSeenPrice(id: string): number | null {
  const [amount] = useState(() => (seen?.id === id ? seen.amount : null));
  useEffect(() => {
    seen = null;
  }, []);
  return amount;
}
