import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/app", "/api", "/r/", "/e/", "/invite"] },
    sitemap: "https://scanlantern.com/sitemap.xml",
  };
}
