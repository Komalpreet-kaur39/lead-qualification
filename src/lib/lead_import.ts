import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { extractLeadEmail, type RawLeadRow } from "@/lib/preprocess_leads";
import { isValidEmail } from "@/lib/email_validator";
import {
  cleanCompanyName,
  cleanFirstName,
  normalizeDomain,
} from "@/lib/post_fit_checks";

/** Max rows accepted per import chunk request (client also caps by payload size). */
export const MAX_ROWS_PER_CHUNK = 2000;

export interface ChunkImportResult {
  received: number;
  blankEmailCount: number;
  invalidEmailCount: number;
  /** Rows that passed email checks within this chunk (before cross-chunk dedupe). */
  validCount: number;
  insertedCount: number;
}

function parseEmployeeCount(lead: RawLeadRow): number | null {
  const candidates = [
    lead["Company Size"],
    lead["Company Employee Count"],
    lead["Employee Count"],
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    const trimmed = String(raw).trim();
    if (/^\d+$/.test(trimmed)) {
      const val = Number(trimmed);
      if (Number.isFinite(val) && val > 0) return val;
    }
  }
  return null;
}

function str(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const s = String(value).trim();
  return s === "" ? null : s;
}

/** Coerce arbitrary JSON input into a flat string record (defensive against bad clients). */
export function sanitizeRow(input: unknown): RawLeadRow | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const row: RawLeadRow = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    const k = key.trim();
    if (!k) continue;
    row[k] = value === null || value === undefined ? "" : String(value);
  }
  return row;
}

export function buildLeadRow(
  lead: RawLeadRow,
  campaignId: string,
  email: string
): Prisma.LeadCreateManyInput {
  const firstName = str(lead["First Name"]);
  const lastName = str(lead["Last Name"]);
  const fullName = str(lead["Full Name"]);
  const companyName = str(lead["Company Name"]) ?? str(lead.Organization);
  const companyWebsite = str(lead["Company Website"]);

  return {
    campaignId,
    email,
    firstName,
    lastName,
    fullName,
    cleanedFirstName: cleanFirstName(firstName) || null,
    cleanedLastName: lastName,
    cleanedFullName: fullName,
    jobTitle: str(lead.Title),
    seniority: str(lead.Seniority),
    department: str(lead.Department),
    companyName,
    cleanedCompanyName: cleanCompanyName(companyName) || null,
    companyDomain: normalizeDomain(companyWebsite),
    employeeCount: parseEmployeeCount(lead),
    companySize: str(lead["Company Employee Count"]) ?? str(lead["Company Size"]),
    industry: str(lead["Company Industry"]),
    companyIndustryTags: str(lead["Company Industry Tags"]),
    companyProducts: str(lead["Company Product and Services"]),
    companyDescription:
      str(lead["Company Description"]) ??
      str(lead["Company SEO Description"]) ??
      str(lead["Company Product and Services"]),
    companyWebsite,
    country: str(lead["Company Country"]) ?? str(lead.Country),
    state: str(lead["Company State"]) ?? str(lead.State),
    city: str(lead["Company City"]) ?? str(lead.City),
    rawData: lead as Prisma.InputJsonValue,
  };
}

/**
 * Validates one chunk of CSV rows and inserts the valid ones.
 *
 * Idempotent: re-sending the same chunk returns the same blank/invalid counts
 * and inserts nothing new (duplicates are skipped by the unique
 * (campaignId, email) index). Cross-chunk duplicate counts are therefore derived
 * at completion time from the actual row count, not accumulated here.
 */
export async function importLeadChunk(
  campaignId: string,
  rows: RawLeadRow[]
): Promise<ChunkImportResult> {
  let blankEmailCount = 0;
  let invalidEmailCount = 0;
  const seen = new Set<string>();
  const toInsert: Prisma.LeadCreateManyInput[] = [];
  let validCount = 0;

  for (const lead of rows) {
    const email = extractLeadEmail(lead);
    if (!email) {
      blankEmailCount++;
      continue;
    }
    if (!isValidEmail(email)) {
      invalidEmailCount++;
      continue;
    }
    validCount++;
    if (seen.has(email)) continue; // first occurrence wins
    seen.add(email);
    toInsert.push(buildLeadRow(lead, campaignId, email));
  }

  let insertedCount = 0;
  if (toInsert.length > 0) {
    const result = await prisma.lead.createMany({
      data: toInsert,
      skipDuplicates: true,
    });
    insertedCount = result.count;
  }

  return {
    received: rows.length,
    blankEmailCount,
    invalidEmailCount,
    validCount,
    insertedCount,
  };
}
