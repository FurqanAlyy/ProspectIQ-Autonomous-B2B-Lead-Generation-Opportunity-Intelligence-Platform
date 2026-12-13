import { createHash } from "node:crypto";
import type { RunRecord, LeadResult, SourceRecord } from "../contracts";
import { includesExcerpt, score } from "../qualification";
import { candidateDomain } from "../pipeline/urls";

export function auditRun(
  run: RunRecord,
  leads: LeadResult[],
  sources: SourceRecord[],
) {
  const issues: string[] = [];
  const domains = new Set<string>();
  for (const lead of leads) {
    if (lead.runId !== run._id) issues.push(`${lead._id}: wrong run ownership`);
    if (domains.has(lead.canonicalDomain))
      issues.push(`${lead._id}: duplicate domain`);
    domains.add(lead.canonicalDomain);
    const actual = score(run.criteria, lead.assessments);
    if (
      actual.qualification !== lead.qualification ||
      actual.fitScore !== lead.fitScore ||
      actual.evidenceCoverage !== lead.evidenceCoverage
    )
      issues.push(`${lead._id}: stored score differs from recomputed score`);
    if (new Set(lead.evidence.map((e) => e.id)).size !== lead.evidence.length)
      issues.push(`${lead._id}: duplicate evidence IDs`);
    for (const criterion of run.criteria) {
      const rows = lead.assessments.filter(
        (a) => a.criterionId === criterion.id,
      );
      if (rows.length !== 1) {
        issues.push(
          `${lead._id}/${criterion.id}: missing or duplicate assessment`,
        );
        continue;
      }
      const row = rows[0];
      const ids = new Set(row.evidenceIds);
      if (
        row.status !== "unknown" &&
        ids.size < (row.status === "conflicting" ? 2 : 1)
      )
        issues.push(`${lead._id}/${criterion.id}: insufficient citations`);
      if (row.status === "unknown" && ids.size)
        issues.push(
          `${lead._id}/${criterion.id}: unknown assessment has citations`,
        );
      for (const id of ids)
        if (!lead.evidence.some((e) => e.id === id))
          issues.push(
            `${lead._id}/${criterion.id}: missing evidence reference`,
          );
    }
    for (const evidence of lead.evidence) {
      const source = sources.find((s) => s._id === evidence.sourceId);
      if (!source || source.runId !== run._id || source.leadId !== lead._id) {
        issues.push(`${lead._id}: citation source ownership failed`);
        continue;
      }
      if (
        source.provider !== "olostep" ||
        !source.providerRequestId ||
        !Number.isFinite(Date.parse(source.retrievedAt))
      )
        issues.push(`${lead._id}: missing Olostep provenance`);
      if (candidateDomain(source.requestedUrl) !== lead.canonicalDomain)
        issues.push(`${lead._id}: citation domain mismatch`);
      if (
        createHash("sha256").update(source.content).digest("hex") !==
        source.contentHash
      )
        issues.push(`${lead._id}: source hash mismatch`);
      if (
        evidence.verificationStatus !== "verified" ||
        !includesExcerpt(source.content, evidence.excerpt)
      )
        issues.push(`${lead._id}: quote not verified in source`);
    }
  }
  return {
    runId: run._id,
    status: run.status,
    structuralCheck: issues.length ? "failed" : "passed",
    issues,
    semanticReview:
      "Required: inspect whether each excerpt actually supports its criterion and explanation.",
    leads: leads.map((lead) => ({
      company: lead.displayName,
      domain: lead.canonicalDomain,
      qualification: lead.qualification,
      fitScore: lead.fitScore,
      criteria: run.criteria.map((c) => {
        const row = lead.assessments.find((a) => a.criterionId === c.id);
        return {
          criterion: c.label,
          kind: c.kind ?? "positive",
          required: c.required,
          status: row?.status,
          explanation: row?.explanation,
          evidence: lead.evidence
            .filter((e) => row?.evidenceIds.includes(e.id))
            .map((e) => ({
              excerpt: e.excerpt,
              url: sources.find((s) => s._id === e.sourceId)?.requestedUrl,
            })),
        };
      }),
    })),
  };
}
