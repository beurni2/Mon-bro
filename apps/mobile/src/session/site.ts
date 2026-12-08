// The public site's pages the app opens in the phone's browser: the terms and the help page, at
// FQ28's default places (`/conditions`, `/aide`; apps/site). `dev`'s site by default.
import { Linking } from "react-native";

const fromBuild: unknown = process.env.EXPO_PUBLIC_MONBRO_SITE_URL;
export const SITE_URL: string =
  typeof fromBuild === "string" && fromBuild !== "" ? fromBuild : "https://monbro-site-dev.fly.dev";

export type SitePage = "conditions" | "aide";

export function openSite(page: SitePage) {
  Linking.openURL(`${SITE_URL}/${page}`).catch(() => undefined);
}
