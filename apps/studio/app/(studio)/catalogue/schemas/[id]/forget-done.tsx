"use client";
// What was just done is said once: the address loses `?publiee=`, `?enregistre=` or `?cree=`, so a
// reload or a link shared doesn't say it again (as the entry's page does with `?cree=1`).
import { useEffect } from "react";

export function ForgetDone({ href }: { readonly href: string }) {
  useEffect(() => {
    window.history.replaceState(null, "", href);
  }, [href]);
  return null;
}
