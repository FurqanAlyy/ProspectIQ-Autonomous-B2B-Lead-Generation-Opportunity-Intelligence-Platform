import { getDomain } from "tldts";
import ipaddr from "ipaddr.js";
const directories = new Set([
  "linkedin.com",
  "facebook.com",
  "instagram.com",
  "yelp.com",
  "clutch.co",
  "yell.com",
  "wikipedia.org",
  "zoominfo.com",
  "crunchbase.com",
  "goodfirms.co",
]);
export function publicUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    if (
      !["https:", "http:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      (url.port && !["80", "443"].includes(url.port))
    )
      return null;
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (
      host === "localhost" ||
      /\.(localhost|local|internal|test|invalid)$/.test(host)
    )
      return null;
    if (ipaddr.isValid(host)) return null; // Company discovery needs a domain, never an IP literal.
    if (!getDomain(host, { allowPrivateDomains: true })) return null;
    url.hash = "";
    for (const key of [...url.searchParams.keys()])
      if (/^(utm_|fbclid|gclid)/i.test(key)) url.searchParams.delete(key);
    return url;
  } catch {
    return null;
  }
}
export function candidateDomain(value: string): string | null {
  const url = publicUrl(value);
  if (!url) return null;
  const domain = getDomain(url.hostname, { allowPrivateDomains: true });
  return domain && !directories.has(domain) ? domain : null;
}
