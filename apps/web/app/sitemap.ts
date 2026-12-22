import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/check", "/linked"].map((path) => ({ url: `${SITE_URL}${path === "/" ? "" : path}` }));
}
