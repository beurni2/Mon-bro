// Studio is for staff only: no search engine lists it (docs/TECH-DESIGN.md section 5).
import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
