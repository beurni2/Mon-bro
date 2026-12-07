// Nothing of the site is listed yet: it is a placeholder until the public pages of Stage 7.
import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
