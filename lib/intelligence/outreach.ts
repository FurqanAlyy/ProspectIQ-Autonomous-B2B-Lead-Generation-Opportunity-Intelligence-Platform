import { createHash } from "node:crypto";
import {
  outreachPlanSchema,
  outreachDraftSchema,
  type OutreachDraft,
} from "../contracts/outreach";
export { outreachPlanSchema, outreachDraftSchema } from "../contracts/outreach";
export type { OutreachPlan, OutreachDraft } from "../contracts/outreach";
import type { LeadResult, RunRecord, SourceRecord } from "../contracts";
import { includesExcerpt, score } from "../qualification";
import { candidateDomain } from "../pipeline/urls";
export function outreachGrounding(
  plan: unknown,
  lead: LeadResult,
  sources: SourceRecord[],
) {
  const parsed = outreachPlanSchema.safeParse(plan);
  if (!parsed.success) return undefined;
  const p = parsed.data;
  const source = sources.find((s) => s._id === p.sourceId);
  if (
    !source ||
    source.runId !== lead.runId ||
    source.leadId !== lead._id ||
    source.provider !== "olostep" ||
    !source.providerRequestId ||
    candidateDomain(source.requestedUrl) !== lead.canonicalDomain ||
    !Number.isFinite(Date.parse(source.retrievedAt)) ||
    createHash("sha256").update(source.content).digest("hex") !==
      source.contentHash ||
    !includesExcerpt(source.content, p.excerpt)
  )
    return undefined;
  const supportedIds = new Set(
    lead.assessments
      .filter((a) => a.status === "supported")
      .flatMap((a) => a.evidenceIds),
  );
  const evidence = lead.evidence.find(
    (e) =>
      supportedIds.has(e.id) &&
      e.verificationStatus === "verified" &&
      e.sourceId === p.sourceId &&
      includesExcerpt(e.excerpt, p.excerpt),
  );
  const opportunity = lead.opportunities?.find(
    (o) =>
      o.companyId === lead._id &&
      o.verification === "excerpt_and_provenance_validated" &&
      o.evidence.sourceId === p.sourceId &&
      includesExcerpt(o.evidence.excerpt, p.excerpt),
  );
  if (!evidence && !opportunity) return undefined;
  return { plan: p, source, evidence, opportunity };
}
export function composeOutreach(
  run: RunRecord,
  lead: LeadResult,
  sources: SourceRecord[],
  now = new Date(),
): OutreachDraft {
  const base = {
    version: 1 as const,
    companyId: lead._id,
    runId: run._id,
    generatedAt: now.toISOString(),
  };
  const withheld = (limitation: string) =>
    outreachDraftSchema.parse({ ...base, status: "withheld", limitation });
  if (
    lead.runId !== run._id ||
    lead.qualification !== "match" ||
    score(run.criteria, lead.assessments).qualification !== "match"
  )
    return withheld(
      "This company is not a confirmed ICP match. Resolve qualification gaps before personalized outreach.",
    );
  const grounded = outreachGrounding(lead.outreachPlan, lead, sources);
  if (!grounded)
    return withheld(
      "No usable Gemini-selected personalization has verified supporting evidence. Older runs may not contain an outreach plan; new research prepares one within the existing assessment budget.",
    );
  const { plan, source, evidence, opportunity } = grounded;
  // Keep factual language extractive. Gemini selects the observation and message intent;
  // fixed phrasing prevents free-form generated claims, benefits or buying intent.
  const observation = `Your website mentions: “${plan.excerpt}”`;
  const offering = `Our offering: ${run.icp.offering}`;
  const invitation =
    plan.invitation === "share_overview"
      ? "Would a brief overview help you decide whether this is relevant to your team?"
      : "Would you be open to a short conversation about whether this could be useful to your team?";
  const subject = {
    quick_question: "A quick question for your team",
    your_services: "A question about your services",
    company_update: "Following your company update",
  }[plan.subject];
  return outreachDraftSchema.parse({
    ...base,
    status: "ready",
    limitation:
      "Draft only. Review before use. Source statements are not independently corroborated; event freshness, needs and buying intent remain unverified. No message has been sent.",
    email: {
      subject: `${subject} — ${lead.canonicalDomain.slice(0, 100)}`,
      body: `Hello,\n\n${observation}\n\n${offering}\n\n${invitation}\n\nBest,\n[Your name]`,
    },
    linkedin: {
      connectionMessage: `Hello — your website mentions “${plan.excerpt}”. Would you be open to connecting?`,
      followUpMessage: `${observation}\n\n${offering}\n\n${invitation}`,
    },
    personalization: {
      explanation: `The company meets the configured ICP criteria based on its saved assessment. Personalization uses ${opportunity ? "a cited company development" : "a supported criterion's citation"}; relevance to the seller offering is a proposal to discuss, not a confirmed need.`,
      observation: plan.excerpt,
      offering: run.icp.offering,
      matchedCriteria: run.criteria
        .filter(
          (c) =>
            c.kind !== "exclusion" &&
            lead.assessments.some(
              (a) => a.criterionId === c.id && a.status === "supported",
            ),
        )
        .map((c) => ({ id: c.id, label: c.label })),
      references: [
        {
          sourceId: source._id,
          url: source.requestedUrl,
          excerpt: opportunity?.evidence.excerpt ?? evidence!.excerpt,
          observedAt: source.retrievedAt,
          ...(evidence ? { evidenceId: evidence.id } : {}),
          ...(opportunity ? { opportunityId: opportunity.id } : {}),
        },
      ],
    },
  });
}
