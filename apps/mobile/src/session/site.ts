// The public site's pages the app opens in the phone's browser: the terms, the privacy policy and
// the help page, at FQ28's default places (`/conditions`, `/confidentialite`, `/aide`; apps/site).
// `dev`'s site by default, over https only (`addressOf`).
import { Linking } from "react-native";

import { addressOf } from "./address.ts";

export const SITE_URL: string | null = addressOf(
  process.env.EXPO_PUBLIC_MONBRO_SITE_URL,
  "https://monbro-site-dev.fly.dev",
);

export type SitePage = "conditions" | "confidentialite" | "aide";

export function openSite(page: SitePage) {
  if (SITE_URL === null) return;
  Linking.openURL(`${SITE_URL}/${page}`).catch(() => undefined);
}
