import type { NextApiRequest, NextApiResponse } from "next";
import formidable, { type File } from "formidable";
import Papa from "papaparse";
import pdf from "pdf-parse";
import { readFile } from "fs/promises";
import {
  extractLeadEmail,
  preprocessLeads,
  type RawLeadRow,
} from "@/lib/preprocess_leads";
import {
  cleanCompanyName,
  cleanFirstName,
  normalizeDomain,
} from "@/lib/post_fit_checks";
import { generateQualificationPrompts } from "@/lib/ai/gemini";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";

export const config = {
  api: {
    bodyParser: false,
  },
};

interface UploadResponse {
  success: boolean;
  message: string;
  campaignId?: string;
  totalLeads?: number;
  validLeads?: number;
  promptsGenerated?: boolean;
  promptWarning?: string;
  preprocessingStats?: {
    blankEmailCount: number;
    invalidEmailCount: number;
    duplicateEmailCount: number;
    parseErrorCount: number;
    remainingLeads: number;
  };
  warnings?: string[];
}

function getFile(file: File | File[] | undefined): File | undefined {
  return Array.isArray(file) ? file[0] : file;
}

function getField(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") {
    return value[0];
  }
  return undefined;
}

function parseEmployeeCount(lead: RawLeadRow): number | null {
  const candidates = [
    lead["Company Size"],
    lead["Company Employee Count"],
    lead["Employee Count"],
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    const trimmed = raw.trim();
    if (/^\d+$/.test(trimmed)) {
      const val = Number(trimmed);
      if (Number.isFinite(val) && val > 0) return val;
    }
  }
  return null;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<UploadResponse>
) {
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed",
    });
  }

  try {
    const form = formidable({
      maxFileSize: 50 * 1024 * 1024,
      maxFiles: 2,
    });

    const [fields, files] = await form.parse(req);

    const campaignName = getField(fields.campaignName)?.trim();
    const csvFile = getFile(files.csv);
    const pdfFile = getFile(files.pdf);

    if (!campaignName || !csvFile || !pdfFile) {
      return res.status(400).json({
        success: false,
        message: "Campaign name, CSV, and ICP PDF are required.",
      });
    }

    if (!csvFile.originalFilename?.toLowerCase().endsWith(".csv")) {
      return res.status(400).json({
        success: false,
        message: "Invalid CSV file.",
      });
    }

    if (!pdfFile.originalFilename?.toLowerCase().endsWith(".pdf")) {
      return res.status(400).json({
        success: false,
        message: "Invalid ICP PDF file.",
      });
    }

    const [csvBuffer, pdfBuffer] = await Promise.all([
      readFile(csvFile.filepath),
      readFile(pdfFile.filepath),
    ]);

    const csvContent = csvBuffer.toString("utf-8").replace(/^\uFEFF/, "");

    const parsedCSV = Papa.parse<RawLeadRow>(csvContent, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (header) => header.trim(),
    });

    const parseErrorMessages = parsedCSV.errors.map((err) => ({
      row: err.row ?? null,
      code: err.code,
      message: err.message,
    }));

    const importedLeads = parsedCSV.data.filter((lead) =>
      Object.values(lead).some((value) => (value ?? "").trim() !== "")
    );

    const preprocessing = preprocessLeads(importedLeads);
    const leads = preprocessing.validLeads;

    const pdfData = await pdf(pdfBuffer);
    const icpText = pdfData.text.trim();

    if (leads.length === 0) {
      return res.status(400).json({
        success: false,
        message: "The CSV file does not contain any valid leads after preprocessing.",
      });
    }

    if (!icpText) {
      return res.status(400).json({
        success: false,
        message: "No readable text found in the ICP PDF.",
      });
    }

    const campaign = await prisma.campaign.create({
      data: {
        name: campaignName,
        icpText,
        status: "created",
        currentStage: "clean",
        importedCount: importedLeads.length,
        blankEmailCount: preprocessing.blankEmailCount,
        invalidEmailCount: preprocessing.invalidEmailCount,
        duplicateEmailCount: preprocessing.duplicateEmailCount,
        parseErrorCount: parseErrorMessages.length,
        parseErrors:
          parseErrorMessages.length > 0
            ? (parseErrorMessages.slice(0, 100) as Prisma.InputJsonValue)
            : undefined,
        remainingLeads: leads.length,
      },
      select: { id: true, name: true },
    });

    // Chunked batch insert for scalability (supports 10,000+ rows smoothly)
    const CHUNK_SIZE = 1000;
    for (let i = 0; i < leads.length; i += CHUNK_SIZE) {
      const chunk = leads.slice(i, i + CHUNK_SIZE);
      const rows: Prisma.LeadCreateManyInput[] = chunk.map((lead) => {
        const email = extractLeadEmail(lead);
        const firstName = lead["First Name"]?.trim() || null;
        const lastName = lead["Last Name"]?.trim() || null;
        const fullName = lead["Full Name"]?.trim() || null;
        const companyName =
          lead["Company Name"]?.trim() || lead.Organization?.trim() || null;
        const companyWebsite = lead["Company Website"]?.trim() || null;

        return {
          campaignId: campaign.id,
          email,
          firstName,
          lastName,
          fullName,
          cleanedFirstName: cleanFirstName(firstName) || null,
          cleanedLastName: lastName,
          cleanedFullName: fullName,
          jobTitle: lead.Title?.trim() || null,
          seniority: lead.Seniority?.trim() || null,
          department: lead.Department?.trim() || null,
          companyName,
          cleanedCompanyName: cleanCompanyName(companyName) || null,
          companyDomain: normalizeDomain(companyWebsite),
          employeeCount: parseEmployeeCount(lead),
          companySize:
            lead["Company Employee Count"]?.trim() ||
            lead["Company Size"]?.trim() ||
            null,
          industry: lead["Company Industry"]?.trim() || null,
          companyIndustryTags: lead["Company Industry Tags"]?.trim() || null,
          companyProducts: lead["Company Product and Services"]?.trim() || null,
          companyDescription:
            lead["Company Description"]?.trim() ||
            lead["Company SEO Description"]?.trim() ||
            lead["Company Product and Services"]?.trim() ||
            null,
          companyWebsite,
          country:
            lead["Company Country"]?.trim() || lead.Country?.trim() || null,
          state: lead["Company State"]?.trim() || lead.State?.trim() || null,
          city: lead["Company City"]?.trim() || lead.City?.trim() || null,
          rawData: lead as Prisma.InputJsonValue,
        };
      });

      await prisma.lead.createMany({
        data: rows,
        skipDuplicates: true,
      });
    }

    // Auto-generate Company-Fit and Title-Fit prompts from the ICP
    let promptsGenerated = false;
    let promptWarning: string | undefined;

    try {
      const prompts = await generateQualificationPrompts(icpText);
      await prisma.campaign.update({
        where: { id: campaign.id },
        data: {
          companyPrompt: prompts.companyPrompt,
          titlePrompt: prompts.titlePrompt,
          status: "prompts_ready",
        },
      });
      promptsGenerated = true;
    } catch (promptErr) {
      console.error("Auto prompt generation error:", promptErr);
      promptWarning =
        "Campaign created, but automatic prompt generation failed. You can generate prompts on the campaign page.";
    }

    return res.status(200).json({
      success: true,
      message: "Campaign created and leads preprocessed successfully.",
      campaignId: campaign.id,
      totalLeads: importedLeads.length,
      validLeads: leads.length,
      promptsGenerated,
      promptWarning,
      preprocessingStats: {
        blankEmailCount: preprocessing.blankEmailCount,
        invalidEmailCount: preprocessing.invalidEmailCount,
        duplicateEmailCount: preprocessing.duplicateEmailCount,
        parseErrorCount: parseErrorMessages.length,
        remainingLeads: leads.length,
      },
      warnings: parseErrorMessages.map((e) => e.message),
    });
  } catch (error) {
    console.error("Upload processing error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to process the uploaded files. Please try again.",
    });
  }
}
