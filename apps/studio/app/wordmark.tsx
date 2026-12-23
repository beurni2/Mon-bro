// The Mon Bro wordmark from the founder's brand files (design/reference/brand/logos/, copied into
// public/ unchanged): forest on the menu's cream, cream on the sign-in's forest (ux §02: the wordmark on
// Studio).
import { t } from "../src/strings.ts";

export function Wordmark({ tone = "forest" }: { readonly tone?: "forest" | "cream" }) {
  const file = tone === "cream" ? "/Mon_Bro_Wordmark_Cream.svg" : "/Mon_Bro_Wordmark_Forest.svg";
  // The founder's SVG as it is: next/image doesn't optimise SVGs, so it would add nothing here.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="wordmark" src={file} alt={t("app.brand")} width={126} height={25} />;
}
