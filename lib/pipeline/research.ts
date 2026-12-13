import { outreachGrounding, type OutreachPlan } from "../intelligence/outreach";
import { planResearch } from "../intelligence/planner";
import { detectSignals } from "../intelligence/signals";
import type { OpportunitySignal, ResearchDecision } from "../contracts";
import { createHash, randomUUID } from "node:crypto";
import { safeError, AppError } from "../config";
import type {
  RunRecord,
  Operation,
  SourceRecord,
  RunProgress,
  Extraction,
} from "../contracts";
import type { ResearchStore } from "../db/repository";
import type { WebProvider, SearchLink } from "../providers/olostep";
import type { Extractor } from "../providers/gemini";
import {
  includesExcerpt,
  score,
  validateEvidence,
  mergeValidated,
} from "../qualification";
import { retryableExtraction, retryDelay } from "./retry";
import { GEMINI_TIMEOUT_MS } from "../providers/gemini";
import { discoveryQueries, groupCandidates, pageUrls } from "./discovery";

export async function executeResearch(
  run: RunRecord,
  deps: {
    store: ResearchStore;
    web: WebProvider;
    extract: Extractor;
    signal?: AbortSignal;
  },
) {
  const { store, web, extract } = deps;
  const expiresAt = Date.now() + 240_000;
  const deadline = AbortSignal.timeout(240_000);
  const signal = deps.signal
    ? AbortSignal.any([deadline, deps.signal])
    : deadline;
  const warnings: string[] = [];
  let modelQueue = Promise.resolve();
  let modelRateLimited = false;
  async function modelRequest<T>(fn: () => Promise<T>): Promise<T> {
    const previous = modelQueue;
    let release!: () => void;
    modelQueue = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      if (signal.aborted)
        throw new AppError("RUN_TIMEOUT", "Research time budget reached.");
      if (modelRateLimited)
        throw new AppError(
          "GEMINI_RATE_LIMIT_PAUSED",
          "Gemini assessments paused after a rate limit. Saved sources were retained; check your Gemini quota before starting another run.",
        );
      try {
        return await fn();
      } catch (error) {
        if (safeError(error).code === "PROVIDER_HTTP_429")
          modelRateLimited = true;
        throw error;
      }
    } finally {
      release();
    }
  }
  const progress: RunProgress = {
    discovered: 0,
    selected: 0,
    processed: 0,
    researched: 0,
    failedCompanies: 0,
    skippedCompanies: 0,
    searchRequests: 0,
    scrapeRequests: 0,
    extractionRequests: 0,
  };
  const publish = () =>
    store.setProgress?.(run._id, { ...progress }) ?? Promise.resolve();
  let active = 0,
    failures = 0;
  const queue: (() => void)[] = [];
  async function operation<T extends { id?: string }>(
    provider: Operation["provider"],
    type: Operation["type"],
    fn: () => Promise<T>,
    context: Partial<Operation> = {},
  ) {
    if (active >= 3) await new Promise<void>((resolve) => queue.push(resolve));
    else active++;
    try {
      if (signal.aborted)
        throw new AppError(
          "RUN_TIMEOUT",
          "The research run exceeded its time budget.",
        );
      const key =
        type === "search"
          ? "searchRequests"
          : type === "scrape"
            ? "scrapeRequests"
            : "extractionRequests";
      const cap = type === "search" ? 8 : type === "scrape" ? 15 : 10;
      if (progress[key] >= cap)
        throw new AppError(
          "RUN_BUDGET",
          "The research request budget was reached.",
        );
      progress[key]++;
      await publish();
      const record: Operation = {
        ...context,
        _id: randomUUID(),
        runId: run._id,
        provider,
        type,
        status: "running",
        startedAt: new Date().toISOString(),
      };
      await store.saveOperation(record);
      try {
        const result = await fn();
        await store.saveOperation({
          ...record,
          status: "completed",
          finishedAt: new Date().toISOString(),
          providerRequestId: result.id,
        });
        return result;
      } catch (error) {
        failures++;
        await store.saveOperation({
          ...record,
          status: "failed",
          finishedAt: new Date().toISOString(),
          errorCode: safeError(error).code,
        });
        throw error;
      }
    } finally {
      const next = queue.shift();
      if (next) next();
      else active--;
    }
  }
  try {
    await store.setStage(run._id, "discovering");
    const found = await Promise.allSettled(
      discoveryQueries(run.icp).map((query) =>
        operation("olostep", "search", () => web.search(query, signal), {
          purpose: "discovery",
        }),
      ),
    );
    const links: SearchLink[] = [];
    for (const result of found)
      if (result.status === "fulfilled") links.push(...result.value.links);
      else warnings.push(safeError(result.reason).message);
    const candidates = groupCandidates(links);
    progress.discovered = candidates.length;
    const selected = candidates.slice(0, run.icp.resultLimit ?? 5);
    progress.selected = selected.length;
    await publish();
    await store.setStage(run._id, "researching");
    const companyResults = await Promise.allSettled(
      selected.map(async (candidate) => {
        const leadId = randomUUID(),
          sources: SourceRecord[] = [],
          attempted = new Set<string>(),
          localWarnings: string[] = [];
        const context = { leadId, companyDomain: candidate.domain };
        let urls = candidate.urls,
          companyFailed = false;
        const noteFailure = (error: unknown) => {
          companyFailed = true;
          localWarnings.push(safeError(error).message);
        };
        async function scrape(url: string) {
          attempted.add(url);
          const page = await operation(
            "olostep",
            "scrape",
            () => web.scrape(url, signal),
            { ...context, purpose: "research" },
          );
          const content = page.content.slice(0, 15_000);
          const source: SourceRecord = {
            _id: randomUUID(),
            runId: run._id,
            leadId,
            provider: "olostep",
            requestedUrl: url,
            title: page.title,
            content,
            contentHash: createHash("sha256").update(content).digest("hex"),
            providerRequestId: page.id,
            retrievedAt: new Date().toISOString(),
            truncated: content.length < page.content.length,
          };
          await store.saveSource(source);
          sources.push(source);
          if (source.truncated)
            localWarnings.push(
              "A source was shortened to the 15,000-character page budget.",
            );
          urls = pageUrls(
            [...urls, ...(page.links || [])],
            candidate.domain,
            url,
            true,
          );
        }
        let checked: ReturnType<typeof validateEvidence> | undefined;
        let opportunities: OpportunitySignal[] = [];
        let outreachPlan: OutreachPlan | undefined;
        const researchDecisions: ResearchDecision[] = [];
        let assessedSources = 0;

        let displayName = candidate.domain;
        let extractionAttempts = 0;
        async function assess() {
          assessedSources = sources.length;
          if (
            sources.some((source) => source.content.length > 9000) &&
            !localWarnings.includes(
              "Assessment used bounded source excerpts; omitted text may contain additional evidence.",
            )
          )
            localWarnings.push(
              "Assessment used bounded source excerpts; omitted text may contain additional evidence.",
            );
          const attempt = () =>
            modelRequest(() =>
              operation(
                "gemini",
                "extract",
                () => {
                  // Recheck after waiting for the shared provider slot.
                  if (
                    extractionAttempts > 0 &&
                    Date.now() + GEMINI_TIMEOUT_MS > expiresAt
                  )
                    throw new AppError(
                      "RETRY_TIME_BUDGET",
                      "Not enough run time remains for another full assessment. Saved evidence was retained.",
                    );
                  extractionAttempts++;
                  return extract(run.icp, run.criteria, sources, signal);
                },
                { ...context, purpose: "assessment" },
              ),
            );
          let result;
          try {
            result = await attempt();
          } catch (error) {
            if (
              !retryableExtraction(error) ||
              extractionAttempts >= 2 ||
              progress.extractionRequests >= 10 ||
              signal.aborted ||
              Date.now() + GEMINI_TIMEOUT_MS + 2000 > expiresAt
            )
              throw error;
            await retryDelay(signal);
            result = await attempt();
            // The failed operation stays in history, but a recovered retry is not an incomplete run.
            failures--;
            localWarnings.push(
              "A temporary Gemini failure recovered on one bounded retry.",
            );
          }
          const extraction = result.extraction;
          if (!extraction.isCompanyWebsite) return false;
          const next = validateEvidence(
            run.criteria,
            extraction,
            sources,
            run._id,
            leadId,
          );
          checked = checked ? mergeValidated(checked, next) : next;
          opportunities = detectSignals(
            extraction.signals ?? [],
            sources,
            run._id,
            leadId,
            candidate.domain,
            run.icp,
          );
          outreachPlan = extraction.outreach?.[0];
          assessedSources = sources.length;
          if (
            extraction.companyName &&
            extraction.companyNameExcerpt.includes(extraction.companyName) &&
            sources.some((s) =>
              includesExcerpt(s.content, extraction.companyNameExcerpt),
            )
          )
            displayName = extraction.companyName;
          return true;
        }
        async function save() {
          if (!checked) {
            checked = {
              assessments: run.criteria.map((criterion) => ({
                criterionId: criterion.id,
                status: "unknown" as const,
                explanation: sources.length
                  ? "Research incomplete: the provider could not finish assessing the saved pages."
                  : "Research incomplete: no usable company pages were retrieved.",
                evidenceIds: [],
              })),
              evidence: [],
              warnings: [],
            };
          }
          const lead = {
            _id: leadId,
            runId: run._id,
            canonicalDomain: candidate.domain,
            displayName,
            website: candidate.urls[0],
            ...score(run.criteria, checked.assessments),
            assessments: checked.assessments,
            evidence: checked.evidence,
            opportunities,
            researchDecisions,
            warnings: [...new Set([...localWarnings, ...checked.warnings])],
          };
          const grounded = outreachGrounding(outreachPlan, lead, sources);
          await store.saveLead({
            ...lead,
            ...(grounded ? { outreachPlan: grounded.plan } : {}),
          });
        }
        try {
          for (let i = 0; i < 2; i++) {
            const url = urls.find((u) => !attempted.has(u));
            if (!url) break;
            try {
              await scrape(url);
            } catch (error) {
              noteFailure(error);
            }
          }
          if (!sources.length) {
            noteFailure(
              new AppError(
                "NO_SOURCES",
                "Research incomplete: no usable company pages could be retrieved. This company has not been qualified.",
              ),
            );
            await save();
            return;
          }
          let eligible = true;
          try {
            eligible = await assess();
          } catch (error) {
            noteFailure(error);
          }
          if (!eligible) {
            progress.skippedCompanies++;
            return;
          }
          await save();
          progress.researched++;
          await publish();
          if (modelRateLimited) {
            researchDecisions.push({
              action: "stop",
              reason:
                "Gemini rate limit: retained saved sources and assessments without spending further requests.",
              criterionIds: [],
              at: new Date().toISOString(),
              status: "completed",
            });
            await save();
            return;
          }
          let followSearches = 0;
          for (let step = 0; step <= 5; step++) {
            const decision = planResearch({
              domain: candidate.domain,
              criteria: run.criteria,
              assessments: checked!.assessments,
              urls,
              attemptedUrls: [...attempted],
              searches: followSearches,
              scrapes: attempted.size,
              extractions: extractionAttempts,
              newEvidence: sources.length > assessedSources,
              steps: step,
              budget: {
                search: 8 - progress.searchRequests,
                scrape: 15 - progress.scrapeRequests,
                extract: 10 - progress.extractionRequests,
                remainingMs: signal.aborted ? 0 : expiresAt - Date.now(),
              },
            });
            const record: ResearchDecision = {
              ...decision,
              at: new Date().toISOString(),
              status: decision.action === "stop" ? "completed" : "selected",
            };
            researchDecisions.push(record);
            await save();
            if (decision.action === "stop") break;
            try {
              if (decision.action === "search") {
                followSearches++;
                const follow = await operation(
                  "olostep",
                  "search",
                  () =>
                    web.search(decision.target!, signal, {
                      includeDomains: [candidate.domain],
                    }),
                  { ...context, purpose: "follow_up" },
                );
                urls = pageUrls(
                  [...follow.links.map((l) => l.url), ...urls],
                  candidate.domain,
                  undefined,
                  true,
                );
              } else if (decision.action === "scrape") {
                await scrape(decision.target!);
              } else {
                const eligible = await assess();
                if (!eligible)
                  throw new AppError(
                    "COMPANY_IDENTITY_UNCERTAIN",
                    "Follow-up could not confirm the company identity; prior evidence was retained for review.",
                  );
              }
              record.status = "completed";
            } catch (error) {
              record.status = "failed";
              record.errorCode = safeError(error).code;
              noteFailure(error);
              // assess() already owns the bounded retry policy. Do not retry it through the planner.
              if (decision.action === "assess") {
                researchDecisions.push({
                  action: "stop",
                  reason:
                    "Assessment failed; retained previously saved evidence.",
                  criterionIds: [],
                  at: new Date().toISOString(),
                  status: "completed",
                });
                await save();
                break;
              }
            }
            await save();
          }
        } catch (error) {
          noteFailure(error);
          warnings.push(`${candidate.domain}: ${safeError(error).message}`);
        } finally {
          progress.processed++;
          if (companyFailed) progress.failedCompanies++;
          await publish();
        }
      }),
    );
    for (const result of companyResults)
      if (result.status === "rejected") {
        failures++;
        warnings.push(safeError(result.reason).message);
      }
    if (!selected.length)
      warnings.push(
        "No eligible company websites were discovered. Try a broader profile.",
      );
    if (progress.skippedCompanies)
      warnings.push(
        `${progress.skippedCompanies} non-company websites were skipped.`,
      );
    const failed =
      failures > 0 || progress.failedCompanies > 0 || signal.aborted;
    await store.finish(
      run._id,
      failed ? (progress.researched ? "partial" : "failed") : "completed",
      warnings,
    );
  } catch (error) {
    await store.finish(
      run._id,
      progress.researched ? "partial" : "failed",
      warnings,
      safeError(error).message,
    );
  }
}
