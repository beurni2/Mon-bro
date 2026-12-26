// The refund or the payout the partner has to answer about before our accounts are corrected (S12, S07; ADR-077), and the
// way to it.
import Link from "next/link";

import type { WaitsFor } from "./job.ts";

export const Waited = ({ wait }: { readonly wait: WaitsFor }) => (
  <>
    <p>{wait.said}</p>
    <Link className="link-button" href={wait.href} prefetch={false}>
      {wait.open}
    </Link>
  </>
);
