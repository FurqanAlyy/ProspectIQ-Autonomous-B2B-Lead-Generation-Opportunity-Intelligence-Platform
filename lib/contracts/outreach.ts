import { z } from "zod";
export const outreachPlanSchema = z
  .object({
    sourceId: z.string().min(1).max(200),
    excerpt: z.string().min(10).max(120),
    subject: z.enum(["quick_question", "your_services", "company_update"]),
    invitation: z.enum(["discuss_relevance", "share_overview"]),
  })
  .strict();
export type OutreachPlan = z.infer<typeof outreachPlanSchema>;
export const outreachDraftSchema = z
  .object({
    version: z.literal(1),
    companyId: z.string(),
    runId: z.string(),
    generatedAt: z.string().datetime(),
    status: z.enum(["ready", "withheld"]),
    limitation: z.string(),
    email: z
      .object({ subject: z.string().max(200), body: z.string().max(2200) })
      .optional(),
    linkedin: z
      .object({
        connectionMessage: z.string().max(300),
        followUpMessage: z.string().max(1600),
      })
      .optional(),
    personalization: z
      .object({
        explanation: z.string().max(1000),
        observation: z.string().max(120),
        offering: z.string().max(800),
        matchedCriteria: z
          .array(z.object({ id: z.string(), label: z.string() }))
          .max(8),
        references: z
          .array(
            z.object({
              sourceId: z.string(),
              url: z.string().url(),
              excerpt: z.string().max(600),
              observedAt: z.string().datetime(),
              evidenceId: z.string().optional(),
              opportunityId: z.string().optional(),
            }),
          )
          .max(1),
      })
      .optional(),
  })
  .strict();
export type OutreachDraft = z.infer<typeof outreachDraftSchema>;
