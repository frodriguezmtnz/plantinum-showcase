import { NextResponse } from "next/server";
import { getSiteUrl } from "@/lib/site";
import { generateSitemaps } from "../sitemaps/sitemap";

export const revalidate = 3600;

// `generateSitemaps` serves the chunks at /sitemaps/[id].xml but does not
// create an index at /sitemap.xml, which is the URL robots.txt advertises.
export async function GET() {
  const base = getSiteUrl();
  const chunks = await generateSitemaps();
  const entries = chunks
    .map(
      (chunk) =>
        `<sitemap><loc>${base}/sitemaps/${chunk.id}.xml</loc></sitemap>`,
    )
    .join("");
  const xml = `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries}</sitemapindex>`;
  return new NextResponse(xml, {
    headers: { "Content-Type": "application/xml" },
  });
}
