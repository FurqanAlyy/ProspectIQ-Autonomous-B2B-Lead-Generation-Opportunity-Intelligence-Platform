import {
  outreachPlanSchema,
  type OutreachPlan,
  type OutreachDraft,
} from "./outreach";
import { z } from "zod";

const shortText = z.string().trim().min(2).max(160);
export const icpSchema = z
  .object({
    offering: z.string().trim().min(10).max(800),
    industry: shortText,
    geography: shortText,
    geographyMode: z.enum(["headquarters", "serves"]),
    service: z.string().trim().max(160).default(""),
    serviceRequired: z.boolean().default(false),
    industryRequired: z.boolean().optional(),
    geographyRequired: z.boolean().optional(),
    preferences: z.array(shortText).max(3).optional(),
    exclusions: z.array(shortText).max(2).optional(),
    resultLimit: z.number().int().min(1).max(5).optional(),
  })
  .strict();
export const createRunSchema = z
  .object({
    requestKey: z.string().uuid(),
    icp: icpSchema,
  })
  .strict();
export type IcpInput = z.infer<typeof icpSchema>;
export type RunStatus =
  "queued" | "running" | "completed" | "partial" | "failed";
export type Stage =
  "queued" | "discovering" | "researching" | "qualifying" | "finalizing";
export type AssessmentStatus =
  "supported" | "contradicted" | "unknown" | "conflicting";
export type Qualification = "match" | "needs_review" | "low_fit" | "excluded";
export interface Criterion {
  id: string;
  kind?: "positive" | "exclusion";
  label: string;
  required: boolean;
  weight: number;
}
export function normalizeCriteria(icp: IcpInput): Criterion[] {
  return [
    {
      id: "industry",
      label: `Business type: ${icp.industry}`,
      required: icp.industryRequired ?? true,
      weight: icp.industryRequired === false ? 1 : 2,
    },
    {
      id: "geography",
      label: `${icp.geographyMode === "headquarters" ? "Headquartered in" : "Serves customers in"} ${icp.geography}`,
      required: icp.geographyRequired ?? true,
      weight: icp.geographyRequired === false ? 1 : 2,
    },
    ...(icp.service
      ? [
          {
            id: "service",
            label: `Offers ${icp.service}`,
            required: icp.serviceRequired,
            weight: icp.serviceRequired ? 2 : 1,
          },
        ]
      : []),
    ...(icp.preferences ?? []).map((label, i) => ({
      id: `preference-${i + 1}`,
      label,
      kind: "positive" as const,
      required: false,
      weight: 1,
    })),
    ...(icp.exclusions ?? []).map((label, i) => ({
      id: `exclusion-${i + 1}`,
      label,
      kind: "exclusion" as const,
      required: true,
      weight: 0,
    })),
  ];
}
export const signalCandidateSchema = z
  .object({
    type: z.enum([
      "hiring",
      "expansion",
      "new_product_service",
      "technology_adoption",
      "partnership",
      "announcement",
    ]),
    sourceId: z.string().min(1),
    excerpt: z.string().min(10).max(600),
  })
  .strict();
export type SignalCandidate = z.infer<typeof signalCandidateSchema>;
export interface OpportunitySignal {
  id: string;
  companyId: string;
  type: SignalCandidate["type"];
  description: string;
  evidence: {
    sourceId: string;
    excerpt: string;
    url: string;
    observedAt: string;
  };
  potentialOpportunity: string;
  suggestedApproach: string;
  interpretation: "hypothesis_not_confirmed_need";
  verification: "excerpt_and_provenance_validated";
  limitation: string;
}
export interface ResearchDecision {
  action: "search" | "scrape" | "assess" | "stop";
  reason: string;
  target?: string;
  criterionIds: string[];
  at: string;
  status: "selected" | "completed" | "failed";
  errorCode?: string;
}
export const extractionSchema = z
  .object({
    signals: z.array(signalCandidateSchema).max(5).optional(),
    outreach: z.array(outreachPlanSchema).max(1).optional(),
    isCompanyWebsite: z.boolean(),
    companyName: z.string().max(200),
    companyNameExcerpt: z.string().max(600),
    assessments: z
      .array(
        z
          .object({
            criterionId: z.string(),
            status: z.enum([
              "supported",
              "contradicted",
              "unknown",
              "conflicting",
            ]),
            explanation: z.string().min(1).max(800),
            quotes: z
              .array(
                z.object({
                  sourceId: z.string(),
                  excerpt: z.string().min(10).max(600),
                }),
              )
              .max(4),
          })
          .strict(),
      )
      .max(8),
  })
  .strict();
export type Extraction = z.infer<typeof extractionSchema>;
export interface Evidence {
  id: string;
  sourceId: string;
  excerpt: string;
  verificationStatus: "verified";
}
export interface Assessment {
  criterionId: string;
  status: AssessmentStatus;
  explanation: string;
  evidenceIds: string[];
}
export interface SourceRecord {
  _id: string;
  runId: string;
  leadId: string;
  provider: "olostep";
  requestedUrl: string;
  content: string;
  title: string;
  contentHash: string;
  retrievedAt: string;
  providerRequestId: string;
  truncated: boolean;
}
export type PublicSource = Omit<SourceRecord, "content" | "contentHash">;
export interface LeadResult {
  outreachPlan?: OutreachPlan;
  outreachDraft?: OutreachDraft;
  opportunities?: OpportunitySignal[];
  researchDecisions?: ResearchDecision[];
  _id: string;
  runId: string;
  canonicalDomain: string;
  displayName: string;
  website: string;
  qualification: Qualification;
  fitScore: number;
  evidenceCoverage: number;
  assessments: Assessment[];
  evidence: Evidence[];
  warnings: string[];
}
export interface RunRecord {
  ownerId?: string;
  _id: string;
  requestKey: string;
  payloadHash: string;
  icp: IcpInput;
  criteria: Criterion[];
  status: RunStatus;
  stage: Stage;
  createdAt: string;
  startedAt?: string;
  heartbeatAt?: string;
  finishedAt?: string;
  workerId?: string;
  warnings: string[];
  error?: string;
  pipelineVersion?: 2;
  progress?: RunProgress;
}
export interface RunProgress {
  discovered: number;
  selected: number;
  processed: number;
  researched: number;
  failedCompanies: number;
  skippedCompanies: number;
  searchRequests: number;
  scrapeRequests: number;
  extractionRequests: number;
}
export interface Operation {
  _id: string;
  runId: string;
  provider: "olostep" | "gemini";
  type: "search" | "scrape" | "extract";
  startedAt: string;
  finishedAt?: string;
  status: "running" | "completed" | "failed";
  providerRequestId?: string;
  errorCode?: string;
  leadId?: string;
  companyDomain?: string;
  purpose?: "discovery" | "follow_up" | "research" | "assessment";
}
export interface RunView {
  run: Omit<RunRecord, "requestKey" | "payloadHash" | "workerId">;
  leads: LeadResult[];
  sources: PublicSource[];
  operations: Operation[];
}
export const terminal = (status: RunStatus) =>
  ["completed", "partial", "failed"].includes(status);
