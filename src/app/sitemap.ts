import type { MetadataRoute } from "next";
import { TOOL_IDS } from "@/lib/tools/catalog";

const SITE = "https://scanlantern.com";
const PAGES = ["/", "/tools", "/scanner", "/legal/terms", "/legal/acceptable-use", "/legal/privacy"] as const;

/** Public pages only. Tool results and the app stay out. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [...PAGES, ...TOOL_IDS.map((id) => `/tools/${id}`)].map((path) => ({ url: `${SITE}${path}` }));
}
