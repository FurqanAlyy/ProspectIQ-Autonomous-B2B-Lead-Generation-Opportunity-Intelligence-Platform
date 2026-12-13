import type { IcpInput } from "../contracts";
import type { SearchLink } from "../providers/olostep";
import { candidateDomain, publicUrl } from "./urls";
export function discoveryQueries(icp: IcpInput) {
  const base = `${icp.industry} ${icp.geographyMode === "headquarters" ? "headquartered in" : "serving"} ${icp.geography}`;
  return [
    `${base} ${icp.service || ""} official company websites`,
    `${base} companies services about us`,
    `${base} businesses contact locations`,
  ];
}
export function pageUrls(
  urls: string[],
  domain: string,
  base?: string,
  includeEvents = false,
) {
  const unique = new Map<string, string>();
  for (const raw of urls) {
    let href: string;
    try {
      href = new URL(raw, base).href;
    } catch {
      continue;
    }
    const url = publicUrl(href);
    if (
      !url ||
      candidateDomain(url.href) !== domain ||
      /\.(pdf|jpg|png|zip)$/i.test(url.pathname) ||
      /\/(privacy|terms|login)(\/|$)/i.test(url.pathname) ||
      (!includeEvents && /\/(careers|blog|news)(\/|$)/i.test(url.pathname))
    )
      continue;
    const key = `${url.hostname.replace(/^www\./, "")}${url.pathname.replace(/\/$/, "")}${url.search}`;
    if (!unique.has(key)) unique.set(key, url.href);
  }
  const rank = (href: string) => {
    const path = new URL(href).pathname;
    return path === "/"
      ? 0
      : /about|service|contact|location|company/i.test(path)
        ? 1
        : 2;
  };
  return [...unique.values()].sort((a, b) => rank(a) - rank(b));
}
export function groupCandidates(links: SearchLink[]) {
  const groups = new Map<string, string[]>();
  for (const link of links) {
    const domain = candidateDomain(link.url);
    if (!domain || (!groups.has(domain) && groups.size >= 10)) continue;
    groups.set(domain, [...(groups.get(domain) || []), link.url]);
  }
  return [...groups]
    .map(([domain, urls]) => ({ domain, urls: pageUrls(urls, domain) }))
    .filter((c) => c.urls.length);
}
