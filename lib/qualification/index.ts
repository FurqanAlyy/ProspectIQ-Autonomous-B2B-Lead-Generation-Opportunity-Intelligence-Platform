import { explicitGeography } from "./geography";
import { randomUUID } from "node:crypto";
import type {
  Assessment,
  Criterion,
  Evidence,
  Extraction,
  Qualification,
  SourceRecord,
} from "../contracts";
const normalized = (text: string) => text.replace(/\s+/g, " ").trim();
export function includesExcerpt(content: string, quote: string) {
  return (
    normalized(quote).length >= 10 &&
    normalized(content).includes(normalized(quote))
  );
}
export function validateEvidence(
  criteria: Criterion[],
  extraction: Extraction,
  source: SourceRecord | SourceRecord[],
  runId: string,
  leadId: string,
) {
  const sources = Array.isArray(source) ? source : [source];
  const evidence: Evidence[] = [];
  const warnings: string[] = [];
  const assessments: Assessment[] = criteria.map((criterion) => {
    const rows = extraction.assessments.filter(
      (row) => row.criterionId === criterion.id,
    );
    const unknown = (explanation: string): Assessment => ({
      criterionId: criterion.id,
      status: "unknown",
      explanation,
      evidenceIds: [],
    });
    if (rows.length !== 1) {
      warnings.push(`Missing or duplicate assessment for ${criterion.label}.`);
      return unknown(
        "This criterion could not be verified from the available source.",
      );
    }
    const row = rows[0];
    if (row.status === "unknown")
      return unknown(
        "The researched pages do not provide enough verified evidence for this criterion.",
      );
    const uniqueQuotes = [
      ...new Map(
        row.quotes.map((q) => [`${q.sourceId}:${normalized(q.excerpt)}`, q]),
      ).values(),
    ];
    const valid =
      new Set(sources.map((s) => s._id)).size === sources.length &&
      uniqueQuotes.length >= (row.status === "conflicting" ? 2 : 1) &&
      uniqueQuotes.every((q) => {
        const page = sources.find((s) => s._id === q.sourceId);
        return (
          page?.runId === runId &&
          page.leadId === leadId &&
          includesExcerpt(page.content, q.excerpt)
        );
      });
    if (!valid) {
      warnings.push(`Evidence rejected for ${criterion.label}.`);
      return unknown(
        "The proposed evidence failed validation; this criterion remains unverified.",
      );
    }
    if (
      row.status === "supported" &&
      !explicitGeography(
        criterion,
        uniqueQuotes.map((q) => q.excerpt),
      )
    ) {
      warnings.push(
        `Explicit location evidence missing for ${criterion.label}.`,
      );
      return unknown(
        "The cited text does not explicitly establish the requested service area or headquarters. A country label or office address alone is insufficient.",
      );
    }
    const ids = uniqueQuotes.map((quote) => {
      const item: Evidence = {
        id: randomUUID(),
        sourceId: quote.sourceId,
        excerpt: quote.excerpt,
        verificationStatus: "verified",
      };
      evidence.push(item);
      return item.id;
    });
    return {
      criterionId: criterion.id,
      status: row.status,
      // Never publish model-written embellishments beyond the validated citations.
      explanation:
        row.status === "conflicting"
          ? "The cited excerpts were assessed as conflicting. Review both sources."
          : `${row.status === "supported" ? "Evidence cited for this criterion" : "Evidence cited against this criterion"}: “${uniqueQuotes[0].excerpt}”`,
      evidenceIds: ids,
    };
  });
  return { assessments, evidence, warnings };
}
export function score(criteria: Criterion[], assessments: Assessment[]) {
  const total = criteria
    .filter((c) => c.kind !== "exclusion")
    .reduce((sum, c) => sum + c.weight, 0);
  let supported = 0;
  let resolved = 0;
  let missingRequired = false;
  let contradictedRequired = false;
  for (const criterion of criteria) {
    const rows = assessments.filter((a) => a.criterionId === criterion.id);
    const status = rows.length === 1 ? rows[0].status : "unknown";
    if (criterion.kind === "exclusion") {
      if (status === "supported") contradictedRequired = true;
      if (status === "unknown" || status === "conflicting")
        missingRequired = true;
      continue;
    }
    if (status === "supported") supported += criterion.weight;
    if (status === "supported" || status === "contradicted")
      resolved += criterion.weight;
    if (criterion.required && status === "contradicted")
      contradictedRequired = true;
    if (
      criterion.required &&
      (status === "unknown" || status === "conflicting")
    )
      missingRequired = true;
  }
  const fitScore = total ? Math.round((100 * supported) / total) : 0;
  const evidenceCoverage = total ? Math.round((100 * resolved) / total) : 0;
  const qualification: Qualification = contradictedRequired
    ? "excluded"
    : missingRequired || !total
      ? "needs_review"
      : fitScore >= 70
        ? "match"
        : "low_fit";
  return { fitScore, evidenceCoverage, qualification };
}

export function compareLeads(
  a: {
    qualification: Qualification;
    fitScore: number;
    evidenceCoverage: number;
    canonicalDomain: string;
  },
  b: {
    qualification: Qualification;
    fitScore: number;
    evidenceCoverage: number;
    canonicalDomain: string;
  },
) {
  const order: Record<Qualification, number> = {
    match: 0,
    needs_review: 1,
    low_fit: 2,
    excluded: 3,
  };
  return (
    order[a.qualification] - order[b.qualification] ||
    b.fitScore - a.fitScore ||
    b.evidenceCoverage - a.evidenceCoverage ||
    (a.canonicalDomain < b.canonicalDomain
      ? -1
      : a.canonicalDomain > b.canonicalDomain
        ? 1
        : 0)
  );
}

export function mergeValidated(
  previous: ReturnType<typeof validateEvidence>,
  next: ReturnType<typeof validateEvidence>,
) {
  const assessments = next.assessments.map((current) => {
    const old = previous.assessments.find(
      (a) => a.criterionId === current.criterionId,
    );
    if (!old || old.status === "unknown") return current;
    if (current.status === "unknown") return old;
    if (
      old.status === "conflicting" ||
      current.status === "conflicting" ||
      old.status !== current.status
    ) {
      return {
        criterionId: current.criterionId,
        status: "conflicting" as const,
        explanation:
          "Verified excerpts provide conflicting evidence for this criterion. Review the sources before treating it as a match.",
        evidenceIds: [...new Set([...old.evidenceIds, ...current.evidenceIds])],
      };
    }
    return current;
  });
  const used = new Set(assessments.flatMap((a) => a.evidenceIds));
  return {
    assessments,
    evidence: [...previous.evidence, ...next.evidence].filter((e) =>
      used.has(e.id),
    ),
    warnings: [...previous.warnings, ...next.warnings],
  };
}
