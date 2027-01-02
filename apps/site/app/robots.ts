// The site stays out of every search engine until its own domain exists (FQ15): nobody reads it, but for the
// messengers that show a link's title and image to the person it was sent to (spec §21), and those only the
// pages made to be sent. Every answer also says it isn't to be listed (src/headers.ts).
import type { MetadataRoute } from "next";

const MESSENGERS = ["WhatsApp", "facebookexternalhit", "TelegramBot"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: MESSENGERS, allow: ["/plan-offre/", "/plan-achat/", "/boutique/"], disallow: "/" },
      { userAgent: "*", disallow: "/" },
    ],
  };
}
