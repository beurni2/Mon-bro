// The public site's pages the app opens in the phone's browser: the terms, the privacy policy and
// the help page, at FQ28's default places (`/conditions`, `/confidentialite`, `/aide`; apps/site); and the page of a
// Plan d'offre, whose address « Partager » sends.
// `dev`'s site by default, over https only (`addressOf`).
import { Linking } from "react-native";

import { addressOf } from "./address.ts";

export const SITE_URL: string | null = addressOf(
  process.env.EXPO_PUBLIC_MONBRO_SITE_URL,
  "https://monbro-site-dev.fly.dev",
);

export type SitePage = "conditions" | "confidentialite" | "aide";

/** A Plan d'offre's public page (W01; apps/site), which anyone opens without an account; null without a site. */
export const planAddress = (planId: string): string | null =>
  SITE_URL === null ? null : `${SITE_URL}/plan-offre/${encodeURIComponent(planId)}`;

/** A Plan d'achat's public page (W04; apps/site); null without a site. */
export const buyingPlanAddress = (planId: string): string | null =>
  SITE_URL === null ? null : `${SITE_URL}/plan-achat/${encodeURIComponent(planId)}`;

/** A shop's public page (W03; apps/site), the address its QR code holds too (ADR-100); null without a site. */
export const shopAddress = (publicId: string): string | null =>
  SITE_URL === null ? null : `${SITE_URL}/boutique/${encodeURIComponent(publicId)}`;

/** The shop's QR code as the site draws it: a picture of that address alone. */
export const shopCode = (publicId: string): string | null => {
  const address = shopAddress(publicId);
  return address === null ? null : `${address}/qr`;
};

/** The sheet to print with it, in the phone's browser. */
export function openShopPoster(publicId: string) {
  const address = shopAddress(publicId);
  if (address !== null) Linking.openURL(`${address}/affiche`).catch(() => undefined);
}

export function openSite(page: SitePage) {
  if (SITE_URL === null) return;
  Linking.openURL(`${SITE_URL}/${page}`).catch(() => undefined);
}
