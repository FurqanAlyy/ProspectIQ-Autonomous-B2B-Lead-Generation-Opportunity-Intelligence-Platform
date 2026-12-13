import { createHash } from "node:crypto";
import type { IcpInput, OpportunitySignal, SourceRecord } from "../contracts";
import { signalCandidateSchema } from "../contracts";
import { includesExcerpt } from "../qualification";
import { candidateDomain } from "../pipeline/urls";
const cues: Record<OpportunitySignal["type"], RegExp> = {
  hiring:
    /\b(hiring|recruiting|vacanc(?:y|ies)|join our team|job opening|open position)\b/i,
  expansion:
    /\b(expand(?:ing|ed|s|ion)?|opened|opening|new office|new location)\b/i,
  new_product_service:
    /\b(launch(?:ed|ing)?|introduc(?:ed|ing)|new service|new product|now offer)\b/i,
  technology_adoption:
    /\b(adopt(?:ed|ing)?|implement(?:ed|ing)?|migrat(?:ed|ing)|deploy(?:ed|ing)?|now us(?:e|ing))\b/i,
  partnership: /\b(partner(?:ed|ship)?|collaborat(?:ion|ing|ed)|alliance)\b/i,
  announcement: /\b(announc(?:e|ed|ement|ing)|unveil(?:ed|ing)?)\b/i,
};
export function detectSignals(
  raw: unknown[],
  sources: SourceRecord[],
  runId: string,
  companyId: string,
  domain: string,
  icp: IcpInput,
): OpportunitySignal[] {
  const accepted = new Map<string, OpportunitySignal>();
  for (const item of raw.slice(0, 5)) {
    const parsed = signalCandidateSchema.safeParse(item);
    if (!parsed.success) continue;
    const signal = parsed.data;
    const source = sources.find((s) => s._id === signal.sourceId);
    if (
      !source ||
      source.runId !== runId ||
      source.leadId !== companyId ||
      source.provider !== "olostep" ||
      !source.providerRequestId ||
      !Number.isFinite(Date.parse(source.retrievedAt)) ||
      candidateDomain(source.requestedUrl) !== domain ||
      createHash("sha256").update(source.content).digest("hex") !==
        source.contentHash ||
      !includesExcerpt(source.content, signal.excerpt)
    )
      continue;
    if (
      !cues[signal.type].test(signal.excerpt) ||
      /\b(not|never|no longer|might|could|plan to|hope to)\b/i.test(
        signal.excerpt,
      )
    )
      continue;
    const id = createHash("sha256")
      .update(
        `${companyId}:${signal.type}:${signal.excerpt.replace(/\s+/g, " ").trim()}`,
      )
      .digest("hex")
      .slice(0, 32);
    accepted.set(id, {
      id,
      companyId,
      type: signal.type,
      description: signal.excerpt,
      evidence: {
        sourceId: source._id,
        excerpt: signal.excerpt,
        url: source.requestedUrl,
        observedAt: source.retrievedAt,
      },
      potentialOpportunity: `This ${signal.type.replaceAll("_", " ")} may provide a reason to discuss your offering: ${icp.offering} Relevance and business need are unconfirmed.`,
      suggestedApproach:
        "Reference the cited development, ask whether it is still current, and ask whether your offering is relevant before proposing a solution.",
      interpretation: "hypothesis_not_confirmed_need",
      verification: "excerpt_and_provenance_validated",
      limitation:
        "First-party statement interpreted by the model; excerpt presence and ownership are checked, not independently corroborated. Observation date is not event date; current status is unverified.",
    });
  }
  return [...accepted.values()];
}
