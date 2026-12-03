import { isValidEmail } from "./email_validator";

export interface RawLeadRow {
  [key: string]: string;
}

export interface PreprocessingResult {
  validLeads: RawLeadRow[];
  blankEmailCount: number;
  invalidEmailCount: number;
  duplicateEmailCount: number;
}

export function extractLeadEmail(lead: RawLeadRow): string {
  const raw =
    lead.Email ??
    lead.email ??
    lead["Email Address"] ??
    lead["email_address"] ??
    "";
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

export function preprocessLeads(leads: RawLeadRow[]): PreprocessingResult {
  const seenEmails = new Set<string>();

  let blankEmailCount = 0;
  let invalidEmailCount = 0;
  let duplicateEmailCount = 0;

  const validLeads = leads.filter((lead) => {
    const email = extractLeadEmail(lead);

    if (!email) {
      blankEmailCount++;
      return false;
    }

    if (!isValidEmail(email)) {
      invalidEmailCount++;
      return false;
    }

    if (seenEmails.has(email)) {
      duplicateEmailCount++;
      return false;
    }

    seenEmails.add(email);
    return true;
  });

  return {
    validLeads,
    blankEmailCount,
    invalidEmailCount,
    duplicateEmailCount,
  };
}
