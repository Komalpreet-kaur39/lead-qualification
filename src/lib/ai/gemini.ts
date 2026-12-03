import { GoogleGenAI, Type } from "@google/genai";

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is missing from environment variables.");
  }
  return new GoogleGenAI({ apiKey });
}

function getModelName(): string {
  return process.env.GEMINI_MODEL || "gemini-2.5-flash";
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 4): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error: unknown) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      const isRetryable =
        msg.includes("429") ||
        msg.includes("503") ||
        msg.includes("500") ||
        msg.includes("RESOURCE_EXHAUSTED") ||
        msg.includes("UNAVAILABLE") ||
        msg.includes("fetch failed") ||
        msg.includes("ETIMEDOUT") ||
        msg.includes("ECONNRESET");

      if (!isRetryable || attempt === maxRetries) {
        throw error;
      }

      const delayMs = Math.min(1000 * 2 ** attempt + Math.random() * 400, 12000);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

function stripMarkdownFences(text: string): string {
  return text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
}

export async function testGemini() {
  const ai = getGeminiClient();
  const response = await ai.models.generateContent({
    model: getModelName(),
    contents: "Reply with exactly: Gemini connection successful",
  });

  return response.text;
}

export interface QualificationPrompts {
  companyPrompt: string;
  titlePrompt: string;
}

export async function generateQualificationPrompts(
  icpText: string
): Promise<QualificationPrompts> {
  const ai = getGeminiClient();

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: getModelName(),
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            companyPrompt: { type: Type.STRING },
            titlePrompt: { type: Type.STRING },
          },
          required: ["companyPrompt", "titlePrompt"],
        },
      },
      contents: `
You are an expert B2B lead qualification specialist.

Read the following Ideal Customer Profile (ICP):

${icpText}

Generate TWO detailed, actionable qualification prompts for an AI lead qualification system.

1. COMPANY FIT PROMPT:
- Evaluate whether a company matches the ICP.
- Consider industry, business model, company description, products/services, employee count/headcount, and location when relevant.
- Identify positive, negative, and disqualifying fit signals from the ICP.
- If the ICP contains a detailed "Segment" section (description, industry, niche, sub-niche, headcount, target location), this lead list is for THAT segment. The company must match that segment's description/niche, headcount AND target location. The organization-level "Best-Fit Segments" list is background context only; a company that fits a different best-fit segment but not the detailed segment is "no_fit".
- Headcount: compare against the company's employee range bucket (e.g. "51-200") first; adjacent ICP buckets that together cover the range (e.g. "51-100, 101-200") count as a match. Use the raw headcount number only when the range is missing.
- Location: evaluate the company's headquarters country/region against the target location (e.g. "North America" includes the United States, Canada and Mexico; "Europe" includes the UK).
- Generic IT services, software resellers, MSPs or manufacturers that merely list "consulting" among many tags are not consulting firms unless consulting/advisory is their core offering.
- Do not invent criteria that are not supported by the ICP.
- Instruct the evaluator to output a clear "fit" or "no_fit" decision with a concise reason.

2. TITLE FIT PROMPT:
- Evaluate whether a person's job title matches the target decision-makers (primary and secondary buyer titles) defined in the ICP.
- Consider equivalent job titles and seniority/department context.
- Do not qualify a title just because it sounds senior if the role/function is unrelated to the target buyers.
- List the exact primary and secondary buyer titles from the ICP, then give concrete equivalents (e.g. "CMO", "Fractional CMO", "Founder & CMO" for Chief Marketing Officer; "Regional/National/Inside Sales Manager" for Sales Manager; "Senior Director of Sales" for Director of Sales).
- Mark as no_fit: roles in a different function despite similar words (e.g. "Director of Sales Engineering", "Pre-Sales Manager", "Bench Sales/Recruitment Manager"), external advisors who are not employees (e.g. "CMO Advisor"), and retired or former roles.
- Instruct the evaluator to output a clear "fit" or "no_fit" decision with a concise reason.

Return valid JSON with keys "companyPrompt" and "titlePrompt".
`,
    })
  );

  const text = response.text;
  if (!text) {
    throw new Error("Gemini returned an empty response.");
  }

  const result = JSON.parse(stripMarkdownFences(text)) as QualificationPrompts;

  if (
    typeof result.companyPrompt !== "string" ||
    typeof result.titlePrompt !== "string" ||
    !result.companyPrompt.trim() ||
    !result.titlePrompt.trim()
  ) {
    throw new Error("Gemini returned an invalid prompt structure.");
  }

  return result;
}

export interface CompanyFitInput {
  key: string;
  companyName: string;
  industry?: string | null;
  industryTags?: string | null;
  employeeCount?: number | null;
  companySize?: string | null;
  productsAndServices?: string | null;
  description?: string | null;
  location?: string | null;
  website?: string | null;
}

export interface TitleFitInput {
  key: string;
  title: string;
  seniority?: string | null;
  department?: string | null;
}

export interface FitDecision {
  key: string;
  decision: "fit" | "no_fit";
  reason: string;
}

function normalizeDecision(raw: unknown): "fit" | "no_fit" {
  if (typeof raw === "string") {
    const cleaned = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
    if (cleaned === "fit" || cleaned === "yes" || cleaned === "true") {
      return "fit";
    }
  }
  return "no_fit";
}

function truncateText(text: string | null | undefined, maxLen = 700): string {
  if (!text) return "";
  const cleaned = text.replace(/\s+/g, " ").trim();
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}...` : cleaned;
}

async function runCompanyBatchCall(
  companyPrompt: string,
  companies: CompanyFitInput[]
): Promise<FitDecision[]> {
  const ai = getGeminiClient();

  const payload = companies.map((c) => ({
    key: c.key,
    companyName: c.companyName,
    industry: c.industry || "Unknown",
    industryTags: truncateText(c.industryTags, 200),
    employeeHeadcount: c.employeeCount ?? "Unknown",
    companyEmployeeRange: c.companySize || "Unknown",
    productsAndServices: truncateText(c.productsAndServices, 250),
    description: truncateText(c.description, 600),
    location: c.location || "Unknown",
    website: c.website || "",
  }));

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: getModelName(),
      config: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              key: { type: Type.STRING },
              decision: { type: Type.STRING, enum: ["fit", "no_fit"] },
              reason: { type: Type.STRING },
            },
            required: ["key", "decision", "reason"],
          },
        },
      },
      contents: `You are evaluating companies against an Ideal Customer Profile (ICP).

COMPANY FIT INSTRUCTIONS:
${companyPrompt}

Evaluate EVERY company in the JSON array below.
For each company, return an object with:
- "key": exact key from input
- "decision": strictly "fit" or "no_fit"
- "reason": concise 1-sentence explanation grounded in the company data and ICP criteria.

COMPANIES TO EVALUATE:
${JSON.stringify(payload)}`,
    })
  );

  const text = response.text;
  if (!text) {
    throw new Error("Gemini returned empty response for company fit batch.");
  }

  const parsed = JSON.parse(stripMarkdownFences(text)) as Array<{
    key?: string;
    decision?: unknown;
    reason?: string;
  }>;

  if (!Array.isArray(parsed)) {
    throw new Error("Gemini did not return an array for company fit batch.");
  }

  return parsed
    .filter((item) => typeof item.key === "string")
    .map((item) => ({
      key: item.key as string,
      decision: normalizeDecision(item.decision),
      reason: (item.reason || "Evaluated against ICP criteria.").trim(),
    }));
}

export async function evaluateCompanyFitBatch(
  companyPrompt: string,
  companies: CompanyFitInput[]
): Promise<Map<string, FitDecision>> {
  const resultMap = new Map<string, FitDecision>();
  if (companies.length === 0) return resultMap;

  const initial = await runCompanyBatchCall(companyPrompt, companies);
  for (const item of initial) {
    resultMap.set(item.key, item);
  }

  const missing = companies.filter((c) => !resultMap.has(c.key));
  if (missing.length > 0) {
    const retryMissing = await runCompanyBatchCall(companyPrompt, missing);
    for (const item of retryMissing) {
      resultMap.set(item.key, item);
    }
  }

  for (const company of companies) {
    if (!resultMap.has(company.key)) {
      resultMap.set(company.key, {
        key: company.key,
        decision: "no_fit",
        reason: "Insufficient or unreturned evaluation result.",
      });
    }
  }

  return resultMap;
}

async function runTitleBatchCall(
  titlePrompt: string,
  titles: TitleFitInput[]
): Promise<FitDecision[]> {
  const ai = getGeminiClient();

  const payload = titles.map((t) => ({
    key: t.key,
    jobTitle: t.title || "Unknown",
    seniority: t.seniority || "",
    department: t.department || "",
  }));

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: getModelName(),
      config: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              key: { type: Type.STRING },
              decision: { type: Type.STRING, enum: ["fit", "no_fit"] },
              reason: { type: Type.STRING },
            },
            required: ["key", "decision", "reason"],
          },
        },
      },
      contents: `You are evaluating lead job titles against an Ideal Customer Profile (ICP).

TITLE FIT INSTRUCTIONS:
${titlePrompt}

Evaluate EVERY job title entry in the JSON array below.
For each entry, return an object with:
- "key": exact key from input
- "decision": strictly "fit" or "no_fit"
- "reason": concise 1-sentence explanation grounded in the job title and ICP decision-maker criteria.

JOB TITLES TO EVALUATE:
${JSON.stringify(payload)}`,
    })
  );

  const text = response.text;
  if (!text) {
    throw new Error("Gemini returned empty response for title fit batch.");
  }

  const parsed = JSON.parse(stripMarkdownFences(text)) as Array<{
    key?: string;
    decision?: unknown;
    reason?: string;
  }>;

  if (!Array.isArray(parsed)) {
    throw new Error("Gemini did not return an array for title fit batch.");
  }

  return parsed
    .filter((item) => typeof item.key === "string")
    .map((item) => ({
      key: item.key as string,
      decision: normalizeDecision(item.decision),
      reason: (item.reason || "Evaluated against ICP buyer titles.").trim(),
    }));
}

export async function evaluateTitleFitBatch(
  titlePrompt: string,
  titles: TitleFitInput[]
): Promise<Map<string, FitDecision>> {
  const resultMap = new Map<string, FitDecision>();
  if (titles.length === 0) return resultMap;

  const initial = await runTitleBatchCall(titlePrompt, titles);
  for (const item of initial) {
    resultMap.set(item.key, item);
  }

  const missing = titles.filter((t) => !resultMap.has(t.key));
  if (missing.length > 0) {
    const retryMissing = await runTitleBatchCall(titlePrompt, missing);
    for (const item of retryMissing) {
      resultMap.set(item.key, item);
    }
  }

  for (const title of titles) {
    if (!resultMap.has(title.key)) {
      resultMap.set(title.key, {
        key: title.key,
        decision: "no_fit",
        reason: "Insufficient or unreturned title evaluation result.",
      });
    }
  }

  return resultMap;
}
