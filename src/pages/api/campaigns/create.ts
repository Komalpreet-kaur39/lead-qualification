import type { NextApiRequest, NextApiResponse } from "next";
import formidable, { type File } from "formidable";
// Import the library entry directly: the package index runs a debug self-test
// that reads a fixture file, which crashes in serverless bundles (e.g. Vercel).
import pdf from "pdf-parse/lib/pdf-parse.js";
import { readFile } from "fs/promises";
import { prisma } from "@/lib/prisma";

export const config = {
  api: {
    bodyParser: false,
  },
};

// Stay below the ~4.5 MB request body limit of serverless hosts.
const MAX_PDF_BYTES = 4 * 1024 * 1024;

function getFile(file: File | File[] | undefined): File | undefined {
  return Array.isArray(file) ? file[0] : file;
}

function getField(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return undefined;
}

/**
 * Step 1 of campaign creation: creates the campaign and extracts the ICP text.
 * Leads are streamed afterwards in chunks via /api/campaigns/[id]/import-chunk
 * so that large CSVs never hit request size limits.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ success: false, message: "Method not allowed" });
  }

  try {
    const form = formidable({ maxFileSize: MAX_PDF_BYTES, maxFiles: 1 });
    const [fields, files] = await form.parse(req);

    const campaignName = getField(fields.campaignName)?.trim();
    const pdfFile = getFile(files.pdf);

    if (!campaignName || !pdfFile) {
      return res.status(400).json({
        success: false,
        message: "Campaign name and ICP PDF are required.",
      });
    }
    if (campaignName.length > 200) {
      return res.status(400).json({
        success: false,
        message: "Campaign name must be 200 characters or fewer.",
      });
    }
    if (!pdfFile.originalFilename?.toLowerCase().endsWith(".pdf")) {
      return res.status(400).json({ success: false, message: "Invalid ICP PDF file." });
    }

    const pdfBuffer = await readFile(pdfFile.filepath);
    let icpText = "";
    try {
      icpText = (await pdf(pdfBuffer)).text.trim();
    } catch (err) {
      console.error("ICP PDF parse error:", err);
      return res.status(400).json({
        success: false,
        message: "Could not read the ICP PDF. Please upload a valid, text-based PDF.",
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
        status: "importing",
        currentStage: "clean",
      },
      select: { id: true },
    });

    return res.status(201).json({ success: true, campaignId: campaign.id });
  } catch (error) {
    const message =
      error instanceof Error && /maxFileSize/i.test(error.message)
        ? "ICP PDF is too large (max 4 MB)."
        : "Unable to create the campaign. Please try again.";
    console.error("Campaign create error:", error);
    return res.status(400).json({ success: false, message });
  }
}
