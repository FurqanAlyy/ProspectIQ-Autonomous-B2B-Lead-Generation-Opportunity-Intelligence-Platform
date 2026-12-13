import { z } from "zod";
import { env, AppError } from "../config";
import { postJson } from "./http";
import { publicUrl } from "../pipeline/urls";
const searchResponse = z.object({
  id: z.string().min(1),
  result: z.object({
    links: z.array(
      z.object({
        url: z.string(),
        title: z.string().optional().default(""),
        description: z.string().optional(),
      }),
    ),
  }),
});
const scrapeResponse = z.object({
  id: z.string().min(1),
  result: z.object({
    markdown_content: z.string().min(30),
    links_on_page: z.array(z.string()).optional(),
    page_metadata: z
      .object({
        status_code: z.number().optional(),
        title: z.string().optional(),
      })
      .optional(),
  }),
});
export type SearchLink = z.infer<
  typeof searchResponse
>["result"]["links"][number];
export interface WebProvider {
  search(
    query: string,
    signal: AbortSignal,
    options?: { includeDomains?: string[] },
  ): Promise<{ id: string; links: SearchLink[] }>;
  scrape(
    url: string,
    signal: AbortSignal,
  ): Promise<{ id: string; content: string; title: string; links?: string[] }>;
}
export const olostep: WebProvider = {
  async search(query, signal, options) {
    const raw = await postJson(
      "https://api.olostep.com/v1/searches",
      { Authorization: `Bearer ${env("OLOSTEP_API_KEY")}` },
      {
        query,
        limit: 10,
        ...(options?.includeDomains
          ? { include_domains: options.includeDomains }
          : {}),
      },
      25_000,
      signal,
    );
    const parsed = searchResponse.safeParse(raw);
    if (!parsed.success)
      throw new AppError(
        "OLOSTEP_SEARCH_SCHEMA",
        "Olostep returned an unexpected search response.",
        502,
      );
    return { id: parsed.data.id, links: parsed.data.result.links };
  },
  async scrape(url, signal) {
    if (!publicUrl(url))
      throw new AppError(
        "UNSAFE_URL",
        "The discovered website URL is not eligible for research.",
        400,
      );
    const raw = await postJson(
      "https://api.olostep.com/v1/scrapes",
      { Authorization: `Bearer ${env("OLOSTEP_API_KEY")}` },
      {
        url_to_scrape: url,
        formats: ["markdown"],
        remove_css_selectors: "none",
        links_on_page: {
          query_to_order_links_by:
            "about company services contact headquarters locations careers news announcements",
        },
      },
      60_000,
      signal,
    );
    const parsed = scrapeResponse.safeParse(raw);
    if (!parsed.success)
      throw new AppError(
        "OLOSTEP_SCRAPE_SCHEMA",
        "Olostep did not return usable page content.",
        502,
      );
    const { page_metadata: metadata, markdown_content: content } =
      parsed.data.result;
    if (
      metadata?.status_code &&
      (metadata.status_code < 200 || metadata.status_code >= 400)
    )
      throw new AppError(
        "SOURCE_UNAVAILABLE",
        "The company website returned an error page.",
        502,
      );
    return {
      id: parsed.data.id,
      content,
      title: metadata?.title || "",
      links: parsed.data.result.links_on_page || [],
    };
  },
};
