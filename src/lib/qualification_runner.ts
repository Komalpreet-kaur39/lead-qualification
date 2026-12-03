import { prisma } from "@/lib/prisma";
import {
  evaluateCompanyFitBatch,
  evaluateTitleFitBatch,
  type CompanyFitInput,
  type FitDecision,
  type TitleFitInput,
} from "@/lib/ai/gemini";
import {
  cleanCompanyName,
  cleanFirstName,
  evaluatePostFitChecks,
} from "@/lib/post_fit_checks";
import type { Prisma } from "@/generated/prisma/client";

const COMPANY_FETCH_LIMIT = 300;
const MAX_UNIQUE_COMPANIES_PER_BATCH = 45;
const COMPANY_LLM_CHUNK_SIZE = 15;

const TITLE_FETCH_LIMIT = 400;
const MAX_UNIQUE_TITLES_PER_BATCH = 75;
const TITLE_LLM_CHUNK_SIZE = 25;

const POST_FIT_BATCH_SIZE = 300;
const CONCURRENCY = 3;

function buildCompanyKey(lead: {
  id?: string;
  companyName?: string | null;
  companyDomain?: string | null;
  industry?: string | null;
  employeeCount?: number | null;
  companySize?: string | null;
}): string {
  const name = (lead.companyName ?? "").trim().toLowerCase();
  const domain = (lead.companyDomain ?? "").trim().toLowerCase();
  if (!name && !domain) {
    return `lead:${lead.id ?? "unknown"}`;
  }
  const industry = (lead.industry ?? "").trim().toLowerCase();
  const count = lead.employeeCount ?? "";
  const size = (lead.companySize ?? "").trim().toLowerCase();
  return `${name}|${domain}|${industry}|${count}|${size}`;
}

function buildTitleKey(lead: {
  jobTitle?: string | null;
  seniority?: string | null;
  department?: string | null;
}): string {
  const title = (lead.jobTitle ?? "").trim().toLowerCase();
  const seniority = (lead.seniority ?? "").trim().toLowerCase();
  const department = (lead.department ?? "").trim().toLowerCase();
  return `${title}|${seniority}|${department}`;
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += limit) {
    const slice = items.slice(i, i + limit);
    const batchResults = await Promise.all(slice.map(fn));
    results.push(...batchResults);
  }
  return results;
}

export async function syncCampaignCounts(campaignId: string) {
  const [
    companyFitCount,
    companyNoFitCount,
    titleFitCount,
    titleNoFitCount,
    personalEmailDropCount,
    domainMismatchDropCount,
    postFitCheckedCount,
    finalQualifiedCount,
  ] = await Promise.all([
    prisma.qualificationResult.count({
      where: { lead: { campaignId }, companyFitStatus: "fit" },
    }),
    prisma.qualificationResult.count({
      where: { lead: { campaignId }, companyFitStatus: "no_fit" },
    }),
    prisma.qualificationResult.count({
      where: {
        lead: { campaignId },
        companyFitStatus: "fit",
        titleFitStatus: "fit",
      },
    }),
    prisma.qualificationResult.count({
      where: {
        lead: { campaignId },
        companyFitStatus: "fit",
        titleFitStatus: "no_fit",
      },
    }),
    prisma.qualificationResult.count({
      where: {
        lead: { campaignId },
        companyFitStatus: "fit",
        titleFitStatus: "fit",
        personalEmailCheck: false,
      },
    }),
    prisma.qualificationResult.count({
      where: {
        lead: { campaignId },
        companyFitStatus: "fit",
        titleFitStatus: "fit",
        personalEmailCheck: true,
        domainMatchCheck: false,
      },
    }),
    prisma.qualificationResult.count({
      where: {
        lead: { campaignId },
        companyFitStatus: "fit",
        titleFitStatus: "fit",
        personalEmailCheck: { not: null },
      },
    }),
    prisma.qualificationResult.count({
      where: { lead: { campaignId }, finalQualified: true },
    }),
  ]);

  const companiesScoredCount = companyFitCount + companyNoFitCount;
  const titlesScoredCount = titleFitCount + titleNoFitCount;

  const updated = await prisma.campaign.update({
    where: { id: campaignId },
    data: {
      companiesScoredCount,
      titlesScoredCount,
      postFitCheckedCount,
      companyFitCount,
      companyNoFitCount,
      titleFitCount,
      titleNoFitCount,
      personalEmailDropCount,
      domainMismatchDropCount,
      finalQualifiedCount,
    },
  });

  return updated;
}

export async function processNextBatch(campaignId: string) {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
  });

  if (!campaign) {
    throw new Error("Campaign not found.");
  }

  if (campaign.status === "paused") {
    return {
      done: false,
      paused: true,
      stage: campaign.currentStage,
      campaign,
    };
  }

  if (campaign.status === "completed") {
    return {
      done: true,
      paused: false,
      stage: "completed",
      campaign,
    };
  }

  if (!campaign.companyPrompt?.trim() || !campaign.titlePrompt?.trim()) {
    throw new Error(
      "Both Company Fit and Title Fit prompts must be generated and saved before processing."
    );
  }

  // Stage 1: Company Fit
  const unscoredCompanyLeads = await prisma.lead.findMany({
    where: {
      campaignId,
      qualification: { is: null },
    },
    orderBy: { id: "asc" },
    take: COMPANY_FETCH_LIMIT,
  });

  if (unscoredCompanyLeads.length > 0) {
    const companyNames = Array.from(
      new Set(
        unscoredCompanyLeads
          .map((l) => l.companyName)
          .filter((n): n is string => Boolean(n))
      )
    );

    // Reuse previously scored company decisions in the same campaign
    const cachedDecisions = new Map<string, FitDecision>();
    if (companyNames.length > 0) {
      const existingResults = await prisma.qualificationResult.findMany({
        where: {
          companyFitStatus: { not: null },
          lead: {
            campaignId,
            companyName: { in: companyNames },
          },
        },
        select: {
          companyFitStatus: true,
          companyFitReason: true,
          lead: {
            select: {
              id: true,
              companyName: true,
              companyDomain: true,
              industry: true,
              employeeCount: true,
              companySize: true,
            },
          },
        },
      });

      for (const row of existingResults) {
        const key = buildCompanyKey(row.lead);
        if (!cachedDecisions.has(key) && row.companyFitStatus) {
          cachedDecisions.set(key, {
            key,
            decision: row.companyFitStatus === "fit" ? "fit" : "no_fit",
            reason: row.companyFitReason || "Evaluated against ICP criteria.",
          });
        }
      }
    }

    const uncachedCompanies = new Map<string, CompanyFitInput>();
    const leadsToPersist: typeof unscoredCompanyLeads = [];

    for (const lead of unscoredCompanyLeads) {
      const key = buildCompanyKey(lead);
      if (cachedDecisions.has(key)) {
        leadsToPersist.push(lead);
        continue;
      }

      if (uncachedCompanies.has(key)) {
        leadsToPersist.push(lead);
        continue;
      }

      if (uncachedCompanies.size < MAX_UNIQUE_COMPANIES_PER_BATCH) {
        const locationParts = [lead.city, lead.state, lead.country].filter(
          Boolean
        );
        uncachedCompanies.set(key, {
          key,
          companyName: lead.companyName || "Unknown Company",
          industry: lead.industry,
          industryTags: lead.companyIndustryTags,
          employeeCount: lead.employeeCount,
          companySize: lead.companySize,
          productsAndServices: lead.companyProducts,
          description: lead.companyDescription,
          location: locationParts.join(", "),
          website: lead.companyWebsite,
        });
        leadsToPersist.push(lead);
      }
    }

    const companyChunks = chunkArray(
      Array.from(uncachedCompanies.values()),
      COMPANY_LLM_CHUNK_SIZE
    );

    const chunkMaps = await runWithConcurrency(
      companyChunks,
      CONCURRENCY,
      (chunk) => evaluateCompanyFitBatch(campaign.companyPrompt!, chunk)
    );

    for (const map of chunkMaps) {
      for (const [k, v] of map.entries()) {
        cachedDecisions.set(k, v);
      }
    }

    // Re-check pause status before saving if user paused mid-flight, still save completed batch!
    const recordsToCreate: Prisma.QualificationResultCreateManyInput[] =
      leadsToPersist.map((lead) => {
        const key = buildCompanyKey(lead);
        const result = cachedDecisions.get(key) ?? {
          key,
          decision: "no_fit" as const,
          reason: "Company could not be evaluated.",
        };

        return {
          leadId: lead.id,
          companyFitStatus: result.decision,
          companyFitReason: result.reason,
          finalQualified: false,
          rejectionReason:
            result.decision === "no_fit" ? "Company no fit" : null,
        };
      });

    await prisma.qualificationResult.createMany({
      data: recordsToCreate,
      skipDuplicates: true,
    });

    const latestCampaign = await prisma.campaign.findUnique({
      where: { id: campaignId },
      select: { status: true },
    });

    await prisma.campaign.update({
      where: { id: campaignId },
      data: {
        currentStage: "company_fit",
        status: latestCampaign?.status === "paused" ? "paused" : "processing",
        lastError: null,
      },
    });

    const updated = await syncCampaignCounts(campaignId);
    return {
      done: false,
      paused: updated.status === "paused",
      stage: "company_fit",
      processedInBatch: recordsToCreate.length,
      campaign: updated,
    };
  }

  // Stage 2: Title Fit (ONLY on leads that passed Company Fit)
  const unscoredTitleLeads = await prisma.lead.findMany({
    where: {
      campaignId,
      qualification: {
        is: {
          companyFitStatus: "fit",
          titleFitStatus: null,
        },
      },
    },
    orderBy: { id: "asc" },
    take: TITLE_FETCH_LIMIT,
  });

  if (unscoredTitleLeads.length > 0) {
    const jobTitles = Array.from(
      new Set(
        unscoredTitleLeads
          .map((l) => l.jobTitle)
          .filter((t): t is string => Boolean(t))
      )
    );

    const cachedDecisions = new Map<string, FitDecision>();
    if (jobTitles.length > 0) {
      const existingTitleResults = await prisma.qualificationResult.findMany({
        where: {
          titleFitStatus: { not: null },
          lead: {
            campaignId,
            jobTitle: { in: jobTitles },
          },
        },
        select: {
          titleFitStatus: true,
          titleFitReason: true,
          lead: {
            select: {
              jobTitle: true,
              seniority: true,
              department: true,
            },
          },
        },
      });

      for (const row of existingTitleResults) {
        const key = buildTitleKey(row.lead);
        if (!cachedDecisions.has(key) && row.titleFitStatus) {
          cachedDecisions.set(key, {
            key,
            decision: row.titleFitStatus === "fit" ? "fit" : "no_fit",
            reason: row.titleFitReason || "Evaluated against ICP buyer titles.",
          });
        }
      }
    }

    const uncachedTitles = new Map<string, TitleFitInput>();
    const leadsToPersist: typeof unscoredTitleLeads = [];

    for (const lead of unscoredTitleLeads) {
      const key = buildTitleKey(lead);
      if (cachedDecisions.has(key) || uncachedTitles.has(key)) {
        leadsToPersist.push(lead);
        continue;
      }

      if (uncachedTitles.size < MAX_UNIQUE_TITLES_PER_BATCH) {
        uncachedTitles.set(key, {
          key,
          title: lead.jobTitle || "Unknown",
          seniority: lead.seniority,
          department: lead.department,
        });
        leadsToPersist.push(lead);
      }
    }

    const titleChunks = chunkArray(
      Array.from(uncachedTitles.values()),
      TITLE_LLM_CHUNK_SIZE
    );

    const chunkMaps = await runWithConcurrency(
      titleChunks,
      CONCURRENCY,
      (chunk) => evaluateTitleFitBatch(campaign.titlePrompt!, chunk)
    );

    for (const map of chunkMaps) {
      for (const [k, v] of map.entries()) {
        cachedDecisions.set(k, v);
      }
    }

    // Group lead IDs by titleKey so we execute 1 SQL UPDATE per unique title
    const leadsByTitleKey = new Map<string, string[]>();
    for (const lead of leadsToPersist) {
      const key = buildTitleKey(lead);
      const list = leadsByTitleKey.get(key) ?? [];
      list.push(lead.id);
      leadsByTitleKey.set(key, list);
    }


const titleUpdateEntries = Array.from(leadsByTitleKey.entries());

// Process 10 unique title groups per transaction
const titleUpdateChunks = chunkArray(titleUpdateEntries, 10);

for (const chunk of titleUpdateChunks) {
  await prisma.$transaction(
    chunk.map(([key, leadIds]) => {
      const result = cachedDecisions.get(key) ?? {
        key,
        decision: "no_fit" as const,
        reason: "Job title could not be evaluated.",
      };

      return prisma.qualificationResult.updateMany({
        where: { leadId: { in: leadIds } },
        data: {
          titleFitStatus: result.decision,
          titleFitReason: result.reason,
          finalQualified: false,
          rejectionReason:
            result.decision === "no_fit" ? "Title no fit" : null,
        },
      });
    }),
    {
      maxWait: 10000,
      timeout: 20000,
    }
  );
}


    const latestCampaign = await prisma.campaign.findUnique({
      where: { id: campaignId },
      select: { status: true },
    });

    await prisma.campaign.update({
      where: { id: campaignId },
      data: {
        currentStage: "title_fit",
        status: latestCampaign?.status === "paused" ? "paused" : "processing",
        lastError: null,
      },
    });

    const updated = await syncCampaignCounts(campaignId);
    return {
      done: false,
      paused: updated.status === "paused",
      stage: "title_fit",
      processedInBatch: leadsToPersist.length,
      campaign: updated,
    };
  }

  // Stage 3: Post-Fit Data Checks (Personal Email, Domain Matching, Name Cleaning)
  const uncheckedPostFitLeads = await prisma.lead.findMany({
    where: {
      campaignId,
      qualification: {
        is: {
          companyFitStatus: "fit",
          titleFitStatus: "fit",
          personalEmailCheck: null,
        },
      },
    },
    orderBy: { id: "asc" },
    take: POST_FIT_BATCH_SIZE,
  });

  if (uncheckedPostFitLeads.length > 0) {
    const updates = uncheckedPostFitLeads.map((lead) => {
      const check = evaluatePostFitChecks({
        email: lead.email,
        firstName: lead.firstName,
        companyName: lead.companyName,
        companyDomain: lead.companyDomain,
        companyWebsite: lead.companyWebsite,
      });

      return {
        leadId: lead.id,
        cleanedFirstName:
          check.cleanedFirstName || cleanFirstName(lead.firstName),
        cleanedCompanyName:
          check.cleanedCompanyName || cleanCompanyName(lead.companyName),
        check,
      };
    });

    // Execute updates in bounded sub-transactions to avoid connection exhaustion
    const subChunks = chunkArray(updates, 5);
    for (const chunk of subChunks) {
      await prisma.$transaction(
        chunk.flatMap((item) => [
          prisma.lead.update({
            where: { id: item.leadId },
            data: {
              cleanedFirstName: item.cleanedFirstName || null,
              cleanedCompanyName: item.cleanedCompanyName || null,
            },
          }),
          prisma.qualificationResult.update({
            where: { leadId: item.leadId },
            data: {
              personalEmailCheck: item.check.personalEmailCheck,
              domainMatchCheck: item.check.domainMatchCheck,
              nameCheck: true,
              companyNameCheck: true,
              postFitDetails: item.check.details as Prisma.InputJsonValue,
              finalQualified: item.check.finalQualified,
              rejectionReason: item.check.rejectionReason,
            },
          }),
        ]),
         {
      maxWait: 10000,
      timeout: 20000,
    }
      );
    }

    // Check if any post-fit leads remain
    const remainingPostFit = await prisma.lead.count({
      where: {
        campaignId,
        qualification: {
          is: {
            companyFitStatus: "fit",
            titleFitStatus: "fit",
            personalEmailCheck: null,
          },
        },
      },
    });

    const latestCampaign = await prisma.campaign.findUnique({
      where: { id: campaignId },
      select: { status: true },
    });

    const isDone = remainingPostFit === 0;
    const nextStatus =
      latestCampaign?.status === "paused"
        ? "paused"
        : isDone
          ? "completed"
          : "processing";

    await prisma.campaign.update({
      where: { id: campaignId },
      data: {
        currentStage: isDone ? "completed" : "post_fit",
        status: nextStatus,
        lastError: null,
      },
    });

    const updated = await syncCampaignCounts(campaignId);
    return {
      done: isDone && nextStatus === "completed",
      paused: updated.status === "paused",
      stage: updated.currentStage,
      processedInBatch: updates.length,
      campaign: updated,
    };
  }

  // Nothing left to process -> mark completed
  await prisma.campaign.update({
    where: { id: campaignId },
    data: {
      currentStage: "completed",
      status: "completed",
      lastError: null,
    },
  });

  const updated = await syncCampaignCounts(campaignId);
  return {
    done: true,
    paused: false,
    stage: "completed",
    processedInBatch: 0,
    campaign: updated,
  };
}
