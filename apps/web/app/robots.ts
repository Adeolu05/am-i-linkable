import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Search engines may index the three pages. The data files under /api/ are for
// the pages themselves and are of no use in search results.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: "/api/" }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
